import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BrainCircuit,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useBranding } from '../../context/BrandingContext';
import { useI18n } from '../../context/I18nContext';
import {
  getAiAssistantPermissions,
  getSpeechRecognitionConfig,
} from '../../utils/aiAssistantHelpers';
import { sendYourSoulMessage } from '../../utils/aiAssistantService';

export interface YourSoulUiMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestampIso: string;
  patientSearchLogged?: boolean;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionConstructor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

interface YourSoulChatProps {
  mode: 'fullscreen' | 'floating';
  messages: YourSoulUiMessage[];
  onAddMessages: (newMessages: YourSoulUiMessage[]) => void;
  onClearChat: () => void;
  onExpandFullScreen?: () => void;
  onCloseFloating?: () => void;
}

export const YourSoulChat: React.FC<YourSoulChatProps> = ({
  mode,
  messages,
  onAddMessages,
  onClearChat,
  onExpandFullScreen,
  onCloseFloating,
}) => {
  const { profile } = useAuth();
  const { branding } = useBranding();
  const { dict, language, languageMeta } = useI18n();

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [runtimeVoiceUnsupported, setRuntimeVoiceUnsupported] = useState(false);
  const [forcePatientSearchNext, setForcePatientSearchNext] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const speechConfig = useMemo(
    () => getSpeechRecognitionConfig(language),
    [language],
  );
  const hasBrowserSpeechApi = useMemo(
    () => getSpeechRecognitionConstructor() !== null,
    [],
  );
  const voiceSupported =
    hasBrowserSpeechApi &&
    speechConfig.languageSupported &&
    !runtimeVoiceUnsupported;

  const permissions = useMemo(
    () => getAiAssistantPermissions(profile?.role),
    [profile?.role],
  );

  // Reset runtime unsupported flag and stop active recognition when language changes
  useEffect(() => {
    setRuntimeVoiceUnsupported(false);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort?.();
      } catch {
        // Ignore cleanup failure
      }
      recognitionRef.current = null;
      setListening(false);
      setInterimTranscript('');
    }
  }, [language]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort?.();
        } catch {
          // Ignore unmount cleanup failure
        }
      }
    };
  }, []);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending]);

  const stopVoiceInput = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop failure
      }
    }
    setListening(false);
    setInterimTranscript('');
  };

  const toggleVoiceInput = () => {
    if (!voiceSupported) return;
    if (listening) {
      stopVoiceInput();
      return;
    }

    const Ctor = getSpeechRecognitionConstructor();
    if (!Ctor) {
      setRuntimeVoiceUnsupported(true);
      return;
    }

    setError(null);
    try {
      const recognition = new Ctor();
      recognition.lang = speechConfig.bcp47;
      recognition.continuous = false;
      recognition.interimResults = true;

      recognition.onresult = (event) => {
        let finalChunk = '';
        let interimChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const phrase = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finalChunk += phrase;
          } else {
            interimChunk += phrase;
          }
        }
        setInterimTranscript(interimChunk);
        if (finalChunk.trim()) {
          setInput((prev) => {
            const base = prev.trim();
            return base ? `${base} ${finalChunk.trim()}` : finalChunk.trim();
          });
          setInterimTranscript('');
        }
      };

      recognition.onerror = (event) => {
        setListening(false);
        setInterimTranscript('');
        if (
          event.error === 'language-not-supported' ||
          event.error === 'service-not-allowed'
        ) {
          setRuntimeVoiceUnsupported(true);
        } else if (event.error === 'not-allowed') {
          setError('Microphone access was blocked by the browser.');
        } else if (event.error !== 'aborted' && event.error !== 'no-speech') {
          setError(`Voice input error: ${event.error}`);
        }
      };

      recognition.onend = () => {
        setListening(false);
        setInterimTranscript('');
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      recognition.start();
      setListening(true);
    } catch {
      setRuntimeVoiceUnsupported(true);
      setListening(false);
    }
  };

  const submitQuery = async (
    textToSend: string,
    options?: { forcePatientSearch?: boolean },
  ) => {
    const trimmed = textToSend.trim();
    if (!trimmed || sending || !profile) return;

    if (listening) {
      stopVoiceInput();
    }

    const userMsg: YourSoulUiMessage = {
      id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      role: 'user',
      text: trimmed,
      timestampIso: new Date().toISOString(),
    };

    const historyForRequest = messages.map((m) => ({
      role: m.role,
      text: m.text,
    }));

    onAddMessages([userMsg]);
    setInput('');
    setError(null);
    setSending(true);
    const shouldForcePatientSearch = Boolean(
      options?.forcePatientSearch || forcePatientSearchNext,
    );
    setForcePatientSearchNext(false);

    try {
      const result = await sendYourSoulMessage({
        message: trimmed,
        history: historyForRequest,
        actor: {
          uid: profile.uid,
          username: profile.username,
          role: profile.role,
        },
        userDisplayName: profile.fullName,
        appLanguage: {
          code: languageMeta.code,
          englishName: languageMeta.englishName,
          nativeName: languageMeta.nativeName,
        },
        branding: {
          hospitalName: branding.hospitalName,
          appName: branding.appName,
        },
        forcePatientSearch: shouldForcePatientSearch,
      });

      const assistantMsg: YourSoulUiMessage = {
        id: `ai-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        role: 'assistant',
        text: result.reply,
        timestampIso: new Date().toISOString(),
        patientSearchLogged: result.patientSearchLogged,
      };
      onAddMessages([assistantMsg]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to reach YOUR SOUL assistant.',
      );
    } finally {
      setSending(false);
    }
  };

  const quickPrompts = useMemo(() => {
    const items: { id: string; label: string; prompt: string; isPatient?: boolean }[] = [];
    if (permissions.appointmentsScope !== 'none') {
      items.push({
        id: 'appointments',
        label: dict.aiAssistant.quickAppointments,
        prompt: `${dict.aiAssistant.quickAppointments} (today & overall status breakdown)`,
      });
    }
    if (permissions.canViewRevenue) {
      items.push({
        id: 'revenue',
        label: dict.aiAssistant.quickRevenue,
        prompt: `${dict.aiAssistant.quickRevenue} (today, this month, and outstanding INR)`,
      });
    }
    if (permissions.canViewPharmacyAlerts) {
      items.push({
        id: 'pharmacy',
        label: dict.aiAssistant.quickPharmacy,
        prompt: `${dict.aiAssistant.quickPharmacy} alerts`,
      });
    }
    if (permissions.canViewInventory) {
      items.push({
        id: 'inventory',
        label: dict.aiAssistant.quickInventory,
        prompt: `${dict.aiAssistant.quickInventory} and reorder alerts`,
      });
    }
    if (permissions.canViewReportSummaries) {
      items.push({
        id: 'reports',
        label: dict.aiAssistant.quickReports,
        prompt: `${dict.aiAssistant.quickReports}`,
      });
    }
    if (permissions.canSearchPatients) {
      items.push({
        id: 'patient',
        label: dict.aiAssistant.quickPatientPrompt,
        prompt: 'Find patient ',
        isPatient: true,
      });
    }
    return items;
  }, [permissions, dict.aiAssistant]);

  const handleQuickPromptClick = (item: {
    prompt: string;
    isPatient?: boolean;
  }) => {
    if (item.isPatient) {
      const current = input.trim();
      if (current.length > 0) {
        void submitQuery(current, { forcePatientSearch: true });
      } else {
        setForcePatientSearchNext(true);
        setInput('Find patient ');
        inputRef.current?.focus();
      }
      return;
    }
    void submitQuery(item.prompt);
  };

  const formatTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  return (
    <div
      className={`flex flex-col ${
        mode === 'fullscreen'
          ? 'rounded-[20px] border glass-panel h-[calc(100vh-235px)] min-h-[460px] overflow-hidden'
          : 'h-full bg-transparent'
      }`}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/25 dark:border-slate-700/70 shrink-0 backdrop-blur-md"
        style={{ backgroundColor: 'var(--theme-primary)', color: 'var(--theme-primary-text)' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center icon-tile-3d shrink-0">
            <BrainCircuit className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold tracking-tight truncate">
                {dict.aiAssistant.assistantName}
              </h2>
              <span className="text-[10px] font-semibold bg-white/20 px-1.5 py-0.5 rounded uppercase shrink-0">
                {profile?.role}
              </span>
            </div>
            <p className="text-[11px] opacity-85 truncate">
              {branding.hospitalName} &middot; {languageMeta.nativeName}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClearChat}
              title={dict.aiAssistant.clearChat}
              aria-label={dict.aiAssistant.clearChat}
              className="p-1.5 rounded-lg hover:bg-white/15 transition"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
          {mode === 'floating' && onExpandFullScreen && (
            <button
              type="button"
              onClick={onExpandFullScreen}
              title={dict.aiAssistant.expandFull}
              aria-label={dict.aiAssistant.expandFull}
              className="p-1.5 rounded-lg hover:bg-white/15 transition"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          )}
          {mode === 'floating' && onCloseFloating && (
            <button
              type="button"
              onClick={onCloseFloating}
              title={dict.common.close}
              aria-label={dict.common.close}
              className="p-1.5 rounded-lg hover:bg-white/15 transition"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Role-scoped Quick Actions Strip */}
      {quickPrompts.length > 0 && (
        <div className="px-3 py-2 border-b border-white/50 dark:border-slate-800/80 bg-white/45 dark:bg-slate-900/45 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {quickPrompts.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={sending}
              onClick={() => handleQuickPromptClick(item)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-white/80 dark:border-slate-700 bg-white/85 dark:bg-slate-800/85 text-[11px] font-medium text-slate-800 dark:text-slate-100 hover:border-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition whitespace-nowrap disabled:opacity-50 soft-btn"
            >
              <Sparkles className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
              {item.label}
            </button>
          ))}
        </div>
      )}

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-transparent">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-6 max-w-lg mx-auto">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-400 via-blue-500 to-indigo-600 text-white flex items-center justify-center mb-3 icon-tile-3d">
              <BrainCircuit className="w-6 h-6" />
            </div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              {dict.aiAssistant.welcomeTitle}
            </h3>
            <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
              {dict.aiAssistant.welcomeBody}
            </p>
            <div className="mt-4 inline-flex items-start gap-2 rounded-2xl border border-blue-200/80 dark:border-blue-900/60 bg-white/75 dark:bg-slate-900/75 px-3 py-2 text-start text-[11px] text-slate-700 dark:text-slate-200">
              <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              <span>{dict.aiAssistant.medicalGuardrailNote}</span>
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed shadow-sm ${
                    isUser
                      ? 'bg-[#0B4A8B] text-white'
                      : 'border border-white/80 dark:border-slate-700 bg-white/85 dark:bg-slate-800/85 text-slate-900 dark:text-slate-100'
                  }`}
                >
                  <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                  <div
                    className={`mt-1.5 flex items-center gap-2 text-[10px] tabular-nums ${
                      isUser
                        ? 'text-blue-100 justify-end'
                        : 'text-slate-500 dark:text-slate-400 justify-between'
                    }`}
                  >
                    {!isUser && (
                      <span className="font-semibold text-blue-700 dark:text-blue-300">
                        {dict.aiAssistant.assistantName} &middot; {branding.hospitalName}
                      </span>
                    )}
                    <span>{formatTime(msg.timestampIso)}</span>
                  </div>
                </div>
              </div>
            );
          })
        )}

        {sending && (
          <div className="flex justify-start">
            <div className="inline-flex items-center gap-2 rounded-2xl border border-white/80 dark:border-slate-700 bg-white/85 dark:bg-slate-800/85 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-200">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
              <span>{dict.aiAssistant.sending}</span>
            </div>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Error / Voice Unsupported / Composer Footer */}
      <div className="border-t border-white/60 dark:border-slate-800 px-3.5 py-2.5 space-y-2 bg-white/55 dark:bg-slate-950/55 backdrop-blur-md shrink-0">
        {error && (
          <div
            role="alert"
            className="flex items-start justify-between gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label={dict.common.close}
              className="p-0.5 hover:opacity-75"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {!voiceSupported && (
          <div
            data-testid="voice-unsupported-notice"
            className="flex items-center gap-2 rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 px-2.5 py-1.5 text-[11px] text-amber-800 dark:text-amber-300"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              {dict.aiAssistant.voiceUnsupported} ({languageMeta.nativeName} /{' '}
              {speechConfig.bcp47})
            </span>
          </div>
        )}

        {listening && (
          <div className="flex items-center gap-2 text-[11px] font-semibold text-rose-600 dark:text-rose-400 px-1">
            <span className="w-2 h-2 rounded-full bg-rose-600 animate-pulse" />
            <span>
              {dict.aiAssistant.voiceListening} ({speechConfig.bcp47})
            </span>
            {interimTranscript && (
              <span className="font-normal text-slate-500 truncate">
                &ldquo;{interimTranscript}&rdquo;
              </span>
            )}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitQuery(input);
          }}
          className="flex items-center gap-2"
        >
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={dict.aiAssistant.inputPlaceholder}
            disabled={sending}
            aria-label={dict.aiAssistant.inputPlaceholder}
            data-testid="your-soul-input"
            className="flex-1 min-w-0 rounded-xl border border-slate-300/80 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3.5 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />

          {voiceSupported && (
            <button
              type="button"
              data-testid="your-soul-mic-button"
              onClick={toggleVoiceInput}
              disabled={sending}
              title={
                listening
                  ? dict.aiAssistant.voiceStop
                  : `${dict.aiAssistant.voiceStart} (${speechConfig.bcp47})`
              }
              aria-label={
                listening
                  ? dict.aiAssistant.voiceStop
                  : dict.aiAssistant.voiceStart
              }
              className={`inline-flex items-center justify-center rounded-xl border p-2 transition shrink-0 soft-btn ${
                listening
                  ? 'border-rose-500 bg-rose-600 text-white hover:bg-rose-700'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              {listening ? (
                <MicOff className="w-4 h-4" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
            </button>
          )}

          <button
            type="submit"
            disabled={sending || !input.trim()}
            data-testid="your-soul-send-button"
            aria-label={dict.aiAssistant.send}
            className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition disabled:opacity-50 shrink-0 soft-btn"
            style={{
              backgroundColor: 'var(--theme-primary)',
              color: 'var(--theme-primary-text)',
            }}
          >
            {sending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span className="hidden sm:inline">{dict.aiAssistant.send}</span>
          </button>
        </form>

        <p
          data-testid="your-soul-disclaimer"
          className="text-center text-[11px] text-slate-600 dark:text-slate-300"
        >
          {dict.aiAssistant.disclaimer}
        </p>
      </div>
    </div>
  );
};
