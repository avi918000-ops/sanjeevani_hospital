import { collection, getCountFromServer } from 'firebase/firestore';
import { auth, db } from '../firebase/config';
import type {
  AppointmentRecord,
  BedRecord,
  InventoryItemRecord,
  InvoiceRecord,
  LabOrderRecord,
  LanguageCode,
  MedicineRecord,
  PharmacySaleRecord,
} from '../types/hospital';
import {
  buildCompactOperationalContext,
  buildMinimalPatientMatches,
  extractPatientSearchIntent,
  getAiAssistantPermissions,
  type MinimalPatientProjection,
} from './aiAssistantHelpers';
import { fetchAppointments } from './appointmentsService';
import { logAuditEvent } from './auditLog';
import { fetchBeds } from './bedsAdmissionsService';
import { fetchInvoices } from './billingService';
import { fetchInventoryItems } from './inventoryService';
import { fetchLabOrders } from './labService';
import { fetchPatients, type ActorInfo } from './patientsService';
import { fetchMedicines, fetchPharmacySales } from './pharmacyService';

export interface YourSoulChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface SendYourSoulParams {
  message: string;
  history: YourSoulChatTurn[];
  actor: ActorInfo;
  userDisplayName: string;
  appLanguage: {
    code: LanguageCode;
    englishName: string;
    nativeName: string;
  };
  branding: {
    hospitalName: string;
    appName: string;
  };
  forcePatientSearch?: boolean;
}

export interface SendYourSoulResult {
  reply: string;
  model: string;
  patientSearchLogged: boolean;
  matchedPatientsCount: number;
}

export async function sendYourSoulMessage(
  params: SendYourSoulParams,
): Promise<SendYourSoulResult> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('You must be signed in to use YOUR SOUL.');
  }

  const idToken = await currentUser.getIdToken();
  const perms = getAiAssistantPermissions(params.actor.role);
  const rawMessage = params.message.trim();

  const intent = extractPatientSearchIntent(rawMessage);
  const patientSearchAttempted = Boolean(params.forcePatientSearch || intent.isPatientSearch);
  const searchQuery = intent.searchQuery || rawMessage;

  let totalPatientCount: number | null = null;
  let appointments: AppointmentRecord[] = [];
  let invoices: InvoiceRecord[] = [];
  let medicines: MedicineRecord[] = [];
  let pharmacySales: PharmacySaleRecord[] = [];
  let inventoryItems: InventoryItemRecord[] = [];
  let beds: BedRecord[] = [];
  let labOrders: LabOrderRecord[] = [];
  let patientMatches: MinimalPatientProjection[] = [];
  let patientSearchLogged = false;

  const tasks: Promise<void>[] = [];

  if (perms.canViewReportSummaries) {
    tasks.push(
      getCountFromServer(collection(db, 'patients'))
        .then((snap) => {
          totalPatientCount = snap.data().count;
        })
        .catch(() => {
          totalPatientCount = null;
        }),
    );
  }

  if (perms.appointmentsScope !== 'none') {
    tasks.push(
      fetchAppointments(params.actor, 250).then((list) => {
        appointments = list;
      }),
    );
  }

  if (perms.canViewRevenue) {
    tasks.push(
      fetchInvoices(250).then((list) => {
        invoices = list;
      }),
    );
  }

  if (perms.canViewPharmacyAlerts) {
    tasks.push(
      fetchMedicines(250).then((list) => {
        medicines = list;
      }),
    );
  }

  if (perms.canViewPharmacySales) {
    tasks.push(
      fetchPharmacySales(200).then((list) => {
        pharmacySales = list;
      }),
    );
  }

  if (perms.canViewInventory) {
    tasks.push(
      fetchInventoryItems(250).then((list) => {
        inventoryItems = list;
      }),
    );
  }

  if (perms.canViewBeds) {
    tasks.push(
      fetchBeds(250).then((list) => {
        beds = list;
      }),
    );
  }

  if (perms.canViewLabOrders) {
    tasks.push(
      fetchLabOrders(250).then((list) => {
        labOrders = list;
      }),
    );
  }

  if (patientSearchAttempted && perms.canSearchPatients) {
    tasks.push(
      fetchPatients(300).then(async (list) => {
        patientMatches = buildMinimalPatientMatches(list, searchQuery, 5);
        await logAuditEvent({
          userId: params.actor.uid,
          username: params.actor.username,
          action: 'AI_PATIENT_SEARCH',
          module: 'YOUR SOUL AI',
          details: `Role ${params.actor.role} searched "${searchQuery.slice(0, 80)}" · Matched ${patientMatches.length} patient(s)${
            patientMatches.length > 0
              ? ` (${patientMatches.map((m) => m.uhid).join(', ')})`
              : ''
          }`,
        });
        patientSearchLogged = true;
      }),
    );
  }

  await Promise.all(tasks);

  const scopedContext = buildCompactOperationalContext({
    role: params.actor.role,
    permissions: perms,
    totalPatientCount,
    appointments,
    invoices,
    medicines,
    pharmacySales,
    inventoryItems,
    beds,
    labOrders,
    patientSearchAttempted,
    patientSearchQuery: searchQuery,
    patientMatches,
  });

  const response = await fetch('/api/ai/your-soul', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      message: rawMessage,
      history: params.history.slice(-8),
      appLanguage: params.appLanguage,
      branding: params.branding,
      userRole: params.actor.role,
      userDisplayName: params.userDisplayName,
      scopedContext,
    }),
  });

  let payload: { reply?: string; model?: string; error?: string } = {};
  try {
    payload = (await response.json()) as { reply?: string; model?: string; error?: string };
  } catch {
    throw new Error(`Unexpected response from server (${response.status}).`);
  }

  if (!response.ok) {
    throw new Error(payload.error || `Request failed with status ${response.status}.`);
  }

  if (!payload.reply) {
    throw new Error('Empty reply received from YOUR SOUL.');
  }

  return {
    reply: payload.reply,
    model: payload.model || 'gemini-4-hydrogen',
    patientSearchLogged,
    matchedPatientsCount: patientMatches.length,
  };
}
