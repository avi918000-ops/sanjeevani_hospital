import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

interface VerifiedFirebaseUser {
  uid: string;
  email?: string;
}

interface ChatHistoryTurn {
  role: 'user' | 'assistant';
  text: string;
}

interface YourSoulRequestBody {
  message: string;
  history?: ChatHistoryTurn[];
  appLanguage?: {
    code?: string;
    englishName?: string;
    nativeName?: string;
  };
  branding?: {
    hospitalName?: string;
    appName?: string;
  };
  userRole?: string;
  userDisplayName?: string;
  scopedContext?: Record<string, unknown>;
}

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const SECURETOKEN_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

const ALLOWED_ROLES = new Set([
  'Admin',
  'Doctor',
  'Receptionist',
  'Accountant',
  'Pharmacist',
  'Lab Technician',
]);

function loadFirebaseProjectId(): string {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf8');
  const parsed = JSON.parse(raw) as FirebaseAppletConfig;
  if (!parsed.projectId || typeof parsed.projectId !== 'string') {
    throw new Error('Missing projectId in firebase-applet-config.json');
  }
  return parsed.projectId;
}

const FIREBASE_PROJECT_ID = loadFirebaseProjectId();

let cachedCerts: Record<string, string> = {};
let certsExpiresAtMs = 0;

function parseCacheMaxAgeMs(cacheControl: string | null): number {
  if (!cacheControl) return 3600 * 1000;
  const match = /max-age=(\d+)/i.exec(cacheControl);
  if (!match) return 3600 * 1000;
  return Math.max(60, Number(match[1])) * 1000;
}

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && Object.keys(cachedCerts).length > 0 && now < certsExpiresAtMs) {
    return cachedCerts;
  }

  const res = await fetch(SECURETOKEN_CERTS_URL);
  if (!res.ok) {
    throw new Error(`Unable to fetch Firebase verification certificates (${res.status}).`);
  }
  const json = (await res.json()) as Record<string, string>;
  cachedCerts = json;
  certsExpiresAtMs = now + parseCacheMaxAgeMs(res.headers.get('cache-control'));
  return json;
}

function decodeBase64UrlJson<T>(segment: string): T {
  try {
    const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
    const raw = Buffer.from(padded, 'base64').toString('utf8');
    return JSON.parse(raw) as T;
  } catch {
    throw new Error('Invalid Firebase ID token format.');
  }
}

function decodeBase64UrlBuffer(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
  return Buffer.from(padded, 'base64');
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase ID token.');
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
  }>(payloadB64);

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Invalid Firebase ID token signing algorithm.');
  }

  let certs = await fetchGooglePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    certs = await fetchGooglePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) {
    throw new Error('Unrecognized Firebase token signing key.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signature = decodeBase64UrlBuffer(sigB64);

  if (!verifier.verify(certPem, signature)) {
    throw new Error('Invalid Firebase ID token signature.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;

  if (payload.aud !== FIREBASE_PROJECT_ID) {
    throw new Error('Firebase token audience mismatch.');
  }
  if (payload.iss !== expectedIssuer) {
    throw new Error('Firebase token issuer mismatch.');
  }
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new Error('Invalid Firebase token subject.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Firebase session token has expired. Please sign in again.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Firebase token issued-at timestamp is invalid.');
  }
  if (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 300) {
    throw new Error('Firebase token auth_time timestamp is invalid.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
  };
}

function sanitizeText(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, maxLen);
}

function buildSystemInstruction(params: {
  hospitalName: string;
  appName: string;
  appLanguageCode: string;
  appLanguageEnglish: string;
  appLanguageNative: string;
  userRole: string;
  userDisplayName: string;
}): string {
  return [
    `You are YOUR SOUL, the official AI operational assistant for ${params.hospitalName} (${params.appName}).`,
    `Current signed-in staff user: ${params.userDisplayName} (Role: ${params.userRole}).`,
    '',
    'LANGUAGE RULES:',
    `- Detect the language the user writes their latest message in and reply naturally in that exact same language.`,
    `- If the user's message is language-neutral, ambiguous, very short (such as a UHID, code, or number), or doesn't specify a language, default your reply to the user's selected app language: ${params.appLanguageNative} (${params.appLanguageEnglish}, code: ${params.appLanguageCode}).`,
    '- Fluent across all 20 supported languages: English, Hindi, Bengali, Marathi, Telugu, Tamil, Gujarati, Urdu, Kannada, Odia, Malayalam, Punjabi, Assamese, Nepali, Sanskrit, Arabic, French, Spanish, German, and Chinese (Simplified).',
    '',
    'MEDICAL SAFETY & COMPLIANCE RULES (STRICT):',
    '- NEVER diagnose diseases or medical conditions.',
    '- NEVER suggest treatments, clinical therapies, procedures, or surgical plans.',
    '- NEVER prescribe medicines or recommend drug dosages.',
    '- If asked for a diagnosis, treatment advice, symptom interpretation, or medicine prescription, politely decline that clinical request in the reply language and advise the user to consult a qualified doctor.',
    '',
    'DATA ACCESS & PRIVACY RULES:',
    `- Answer hospital operational questions strictly from the ROLE-SCOPED HOSPITAL DATA JSON attached in the prompt for role "${params.userRole}".`,
    '- Never invent or guess patient records, stock counts, revenue totals, or lab results.',
    '- If a section is marked "permitted": false or absent from the user role context, clearly explain that their role does not have permission to access that data.',
    '- Format currency values in Indian Rupees (INR / ₹) and dates in DD/MM/YYYY.',
    '- Keep responses concise, structured with clear bullet points when listing metrics or alerts, and accurate.',
  ].join('\n');
}

function getHttpStatusFromGeminiError(err: unknown): number {
  if (typeof err === 'object' && err !== null) {
    const status = (err as { status?: unknown }).status;
    if (typeof status === 'number' && status >= 400 && status <= 599) {
      return status;
    }
  }
  return 502;
}

function getReadableGeminiError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
    return 'Gemini API key error. Please check GEMINI_API_KEY in Settings > Secrets.';
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return 'Gemini API rate limit reached. Please retry in a few moments.';
  }
  return msg || 'Failed to generate response from Gemini.';
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/ai/your-soul', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication token is required to use YOUR SOUL.' });
      return;
    }

    const idToken = authHeader.slice('Bearer '.length).trim();
    if (!idToken) {
      res.status(401).json({ error: 'Authentication token cannot be empty.' });
      return;
    }

    try {
      await verifyFirebaseIdToken(idToken);
    } catch (authErr) {
      res.status(401).json({
        error: authErr instanceof Error ? authErr.message : 'Invalid authentication session.',
      });
      return;
    }

    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error:
          'Gemini API key is not configured on the server. Add GEMINI_API_KEY in the Secrets panel.',
      });
      return;
    }

    const body = (req.body ?? {}) as YourSoulRequestBody;
    const message = sanitizeText(body.message, 1500);
    if (!message) {
      res.status(400).json({ error: 'Please enter a message for YOUR SOUL.' });
      return;
    }

    const userRole = sanitizeText(body.userRole, 40, 'Staff');
    if (!ALLOWED_ROLES.has(userRole)) {
      res.status(403).json({ error: 'Unrecognized hospital role.' });
      return;
    }

    const hospitalName = sanitizeText(body.branding?.hospitalName, 120, 'Hospital Portal');
    const appName = sanitizeText(body.branding?.appName, 120, hospitalName);
    const appLanguageCode = sanitizeText(body.appLanguage?.code, 10, 'en');
    const appLanguageEnglish = sanitizeText(body.appLanguage?.englishName, 40, 'English');
    const appLanguageNative = sanitizeText(body.appLanguage?.nativeName, 40, 'English');
    const userDisplayName = sanitizeText(body.userDisplayName, 100, 'Staff Member');

    const safeHistory: ChatHistoryTurn[] = Array.isArray(body.history)
      ? body.history
          .slice(-8)
          .filter(
            (turn): turn is ChatHistoryTurn =>
              Boolean(turn) &&
              (turn.role === 'user' || turn.role === 'assistant') &&
              typeof turn.text === 'string' &&
              turn.text.trim().length > 0,
          )
          .map((turn) => ({
            role: turn.role,
            text: turn.text.trim().slice(0, 1500),
          }))
      : [];

    const contextPayload =
      body.scopedContext && typeof body.scopedContext === 'object'
        ? JSON.stringify(body.scopedContext).slice(0, 28000)
        : '{}';

    const systemInstruction = buildSystemInstruction({
      hospitalName,
      appName,
      appLanguageCode,
      appLanguageEnglish,
      appLanguageNative,
      userRole,
      userDisplayName,
    });

    const contents = [
      ...safeHistory.map((turn) => ({
        role: turn.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: turn.text }],
      })),
      {
        role: 'user',
        parts: [
          {
            text: [
              `ROLE-SCOPED HOSPITAL DATA CONTEXT (${userRole}):`,
              contextPayload,
              '',
              `USER QUESTION:`,
              message,
            ].join('\n'),
          },
        ],
      },
    ];

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const invokeModel = async () =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      });

    try {
      let response;
      try {
        response = await invokeModel();
      } catch (firstErr) {
        const status = getHttpStatusFromGeminiError(firstErr);
        if (status === 429 || status >= 500) {
          await new Promise((resolve) => setTimeout(resolve, 650));
          response = await invokeModel();
        } else {
          throw firstErr;
        }
      }

      const replyText = (response.text ?? '').trim();
      if (!replyText) {
        res.status(502).json({
          error: 'YOUR SOUL received an empty response from Gemini. Please try rephrasing.',
        });
        return;
      }

      res.json({
        reply: replyText,
        model: 'gemini-4-hydrogen',
      });
    } catch (err) {
      const status = getHttpStatusFromGeminiError(err);
      res.status(status).json({
        error: getReadableGeminiError(err),
      });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.get('*', async (req: Request, res: Response, next) => {
      if (req.originalUrl.startsWith('/api/')) {
        next();
        return;
      }
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const template = fs.readFileSync(indexPath, 'utf8');
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Server listening on http://${HOST}:${PORT}`);
  });
}

void startServer();
