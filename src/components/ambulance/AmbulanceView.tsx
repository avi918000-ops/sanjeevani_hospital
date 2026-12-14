import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Ambulance,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Loader2,
  Navigation,
  Phone,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatReadableFirestoreError } from '../../firebase/errors';
import {
  ALL_AMBULANCE_STATUSES,
  ALL_AMBULANCE_TRIP_STATUSES,
  ALL_AMBULANCE_TYPES,
  type AmbulanceStatus,
  type AmbulanceTripRecord,
  type AmbulanceTripStatus,
  type AmbulanceVehicleRecord,
  type PatientRecord,
} from '../../types/hospital';
import {
  AmbulanceDispatchError,
  cancelAmbulanceTrip,
  completeAmbulanceTrip,
  createAmbulance,
  createAmbulanceTrip,
  deleteAmbulanceRecord,
  dispatchAmbulanceTrip,
  fetchAmbulances,
  fetchAmbulanceTrips,
  updateAmbulance,
} from '../../utils/ambulanceService';
import { formatINR, getTodayIsoDate } from '../../utils/formatters';
import { formatIsoDateToDDMMYYYY } from '../../utils/mediaHelpers';
import { fetchPatients } from '../../utils/patientsService';
import {
  validateAmbulancePayload,
  validateAmbulanceTripPayload,
} from '../../utils/phase4Helpers';
import { RibbonToolbar, type RibbonGroup } from '../layout/RibbonToolbar';

type AmbTab = 'trips' | 'fleet';
const PAGE_SIZE = 12;

export const AmbulanceView: React.FC = () => {
  const { profile } = useAuth();
  const actor = useMemo(
    () =>
      profile
        ? { uid: profile.uid, username: profile.username, role: profile.role }
        : null,
    [profile],
  );

  const [tab, setTab] = useState<AmbTab>('trips');
  const [vehicles, setVehicles] = useState<AmbulanceVehicleRecord[]>([]);
  const [trips, setTrips] = useState<AmbulanceTripRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AmbulanceTripStatus>('ALL');
  const [page, setPage] = useState(1);

  // Add / Edit Vehicle Modal
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<AmbulanceVehicleRecord | null>(null);
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [vehicleType, setVehicleType] = useState(ALL_AMBULANCE_TYPES[0]);
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [vehicleStatus, setVehicleStatus] = useState<AmbulanceStatus>('Available');
  const [savingVehicle, setSavingVehicle] = useState(false);
  const [vehicleError, setVehicleError] = useState<string | null>(null);

  // Request / Dispatch Trip Modal
  const [tripModalOpen, setTripModalOpen] = useState(false);
  const [tripVehicleId, setTripVehicleId] = useState('');
  const [tripPatientId, setTripPatientId] = useState('');
  const [tripPatientName, setTripPatientName] = useState('');
  const [tripCallerPhone, setTripCallerPhone] = useState('');
  const [tripPickup, setTripPickup] = useState('');
  const [tripDrop, setTripDrop] = useState('');
  const [tripDate, setTripDate] = useState(getTodayIsoDate());
  const [tripDistance, setTripDistance] = useState('0');
  const [tripFare, setTripFare] = useState('0');
  const [tripNotes, setTripNotes] = useState('');
  const [dispatchNow, setDispatchNow] = useState(true);
  const [savingTrip, setSavingTrip] = useState(false);
  const [tripError, setTripError] = useState<string | null>(null);

  // Complete Trip Modal
  const [completeTarget, setCompleteTarget] = useState<AmbulanceTripRecord | null>(null);
  const [finalDistance, setFinalDistance] = useState('0');
  const [finalFare, setFinalFare] = useState('0');
  const [finalNotes, setFinalNotes] = useState('');
  const [savingComplete, setSavingComplete] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [vehRows, tripRows, patRows] = await Promise.all([
        fetchAmbulances(),
        fetchAmbulanceTrips(),
        fetchPatients(),
      ]);
      setVehicles(vehRows);
      setTrips(tripRows);
      setPatients(patRows.filter((p) => p.active));
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to load ambulance fleet and trips.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const availableVehicles = useMemo(
    () => vehicles.filter((v) => v.active && v.status === 'Available'),
    [vehicles],
  );

  const filteredTrips = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return trips.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.tripNumber.toLowerCase().includes(q) ||
        t.vehicleNumber.toLowerCase().includes(q) ||
        t.driverName.toLowerCase().includes(q) ||
        t.patientName.toLowerCase().includes(q) ||
        t.pickupLocation.toLowerCase().includes(q) ||
        t.dropLocation.toLowerCase().includes(q)
      );
    });
  }, [trips, statusFilter, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredTrips.length / PAGE_SIZE));
  const pagedTrips = filteredTrips.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, searchTerm, tab]);

  const openAddVehicle = () => {
    setEditingVehicle(null);
    setVehicleNumber('');
    setVehicleType(ALL_AMBULANCE_TYPES[0]);
    setDriverName('');
    setDriverPhone('');
    setVehicleStatus('Available');
    setVehicleError(null);
    setVehicleModalOpen(true);
  };

  const openEditVehicle = (v: AmbulanceVehicleRecord) => {
    setEditingVehicle(v);
    setVehicleNumber(v.vehicleNumber);
    setVehicleType(v.vehicleType);
    setDriverName(v.driverName);
    setDriverPhone(v.driverPhone);
    setVehicleStatus(v.status);
    setVehicleError(null);
    setVehicleModalOpen(true);
  };

  const handleSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    const errText = validateAmbulancePayload({
      vehicleNumber,
      vehicleType,
      driverName,
      driverPhone,
    });
    if (errText) {
      setVehicleError(errText);
      return;
    }

    setSavingVehicle(true);
    setVehicleError(null);
    try {
      if (editingVehicle) {
        await updateAmbulance(
          editingVehicle,
          {
            vehicleNumber,
            vehicleType,
            driverName,
            driverPhone,
            status: vehicleStatus,
            active: editingVehicle.active,
          },
          actor,
        );
        setNoticeMsg(`Updated ambulance ${vehicleNumber.trim().toUpperCase()}.`);
      } else {
        await createAmbulance(
          {
            vehicleNumber,
            vehicleType,
            driverName,
            driverPhone,
            status: vehicleStatus === 'Maintenance' ? 'Maintenance' : 'Available',
          },
          actor,
        );
        setNoticeMsg(`Added ambulance ${vehicleNumber.trim().toUpperCase()} to fleet.`);
      }
      setVehicleModalOpen(false);
      await loadData();
    } catch (err) {
      setVehicleError(
        err instanceof AmbulanceDispatchError
          ? err.message
          : formatReadableFirestoreError(err, 'Unable to save ambulance vehicle.'),
      );
    } finally {
      setSavingVehicle(false);
    }
  };

  const openTripModal = (presetVehicleId?: string) => {
    const defaultVeh =
      vehicles.find((v) => v.id === presetVehicleId) ??
      availableVehicles[0] ??
      vehicles[0];
    setTripVehicleId(defaultVeh?.id ?? '');
    setTripPatientId('');
    setTripPatientName('');
    setTripCallerPhone('');
    setTripPickup('');
    setTripDrop('');
    setTripDate(getTodayIsoDate());
    setTripDistance('0');
    setTripFare('0');
    setTripNotes('');
    setDispatchNow(defaultVeh?.status === 'Available');
    setTripError(null);
    setTripModalOpen(true);
  };

  const handlePatientSelectForTrip = (patientId: string) => {
    setTripPatientId(patientId);
    const pat = patients.find((p) => p.id === patientId);
    if (pat) {
      setTripPatientName(pat.fullName);
      setTripCallerPhone(pat.phone);
    }
  };

  const handleCreateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    const errText = validateAmbulanceTripPayload({
      ambulanceId: tripVehicleId,
      patientName: tripPatientName,
      pickupLocation: tripPickup,
      dropLocation: tripDrop,
      tripIsoDate: tripDate,
      distanceKm: Number(tripDistance),
      fareInr: Number(tripFare),
    });
    if (errText) {
      setTripError(errText);
      return;
    }

    const ambulance = vehicles.find((v) => v.id === tripVehicleId);
    if (!ambulance) {
      setTripError('Select an ambulance vehicle.');
      return;
    }
    const pat = patients.find((p) => p.id === tripPatientId);

    setSavingTrip(true);
    setTripError(null);
    try {
      const created = await createAmbulanceTrip(
        {
          ambulance,
          patientId: pat?.id ?? '',
          patientUhid: pat?.uhid ?? '',
          patientName: tripPatientName,
          callerPhone: tripCallerPhone,
          pickupLocation: tripPickup,
          dropLocation: tripDrop,
          emergencyNotes: tripNotes,
          tripIsoDate: tripDate,
          distanceKm: Number(tripDistance),
          fareInr: Number(tripFare),
          dispatchImmediately: dispatchNow,
        },
        actor,
      );
      setTripModalOpen(false);
      setNoticeMsg(
        `${created.tripNumber} (${created.status}) logged for ${created.vehicleNumber}.`,
      );
      await loadData();
    } catch (err) {
      setTripError(
        err instanceof AmbulanceDispatchError
          ? err.message
          : formatReadableFirestoreError(err, 'Failed to create ambulance trip.'),
      );
    } finally {
      setSavingTrip(false);
    }
  };

  const handleDispatch = async (trip: AmbulanceTripRecord) => {
    if (!actor) return;
    try {
      await dispatchAmbulanceTrip(trip, actor);
      setNoticeMsg(`Dispatched ${trip.vehicleNumber} for trip ${trip.tripNumber}.`);
      await loadData();
    } catch (err) {
      setError(
        err instanceof AmbulanceDispatchError
          ? err.message
          : formatReadableFirestoreError(err, 'Unable to dispatch trip.'),
      );
    }
  };

  const openCompleteModal = (trip: AmbulanceTripRecord) => {
    setCompleteTarget(trip);
    setFinalDistance(String(trip.distanceKm || 0));
    setFinalFare(String(trip.fareInr || 0));
    setFinalNotes(trip.emergencyNotes);
  };

  const handleCompleteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !completeTarget) return;
    setSavingComplete(true);
    try {
      await completeAmbulanceTrip(
        completeTarget,
        {
          distanceKm: Math.max(0, Number(finalDistance) || 0),
          fareInr: Math.max(0, Number(finalFare) || 0),
          emergencyNotes: finalNotes,
        },
        actor,
      );
      setCompleteTarget(null);
      setNoticeMsg(
        `Completed ${completeTarget.tripNumber}. ${completeTarget.vehicleNumber} is now Available.`,
      );
      await loadData();
    } catch (err) {
      setError(
        err instanceof AmbulanceDispatchError
          ? err.message
          : formatReadableFirestoreError(err, 'Unable to complete trip.'),
      );
    } finally {
      setSavingComplete(false);
    }
  };

  const handleCancelTrip = async (trip: AmbulanceTripRecord) => {
    if (!actor) return;
    try {
      await cancelAmbulanceTrip(trip, actor);
      setNoticeMsg(`Cancelled ${trip.tripNumber}.`);
      await loadData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Unable to cancel trip.'));
    }
  };

  const handleDeleteVehicle = async (v: AmbulanceVehicleRecord) => {
    if (!actor || profile?.role !== 'Admin') return;
    try {
      await deleteAmbulanceRecord(v, actor);
      setNoticeMsg(`Deleted ambulance ${v.vehicleNumber}.`);
      await loadData();
    } catch (err) {
      setError(
        err instanceof AmbulanceDispatchError
          ? err.message
          : formatReadableFirestoreError(err, 'Unable to delete vehicle.'),
      );
    }
  };

  const handleExportCsv = () => {
    const header = [
      'Trip #',
      'Date',
      'Vehicle',
      'Driver',
      'Patient',
      'Pickup',
      'Drop',
      'Distance (km)',
      'Fare (INR)',
      'Status',
    ];
    const rows = filteredTrips.map((t) => [
      t.tripNumber,
      formatIsoDateToDDMMYYYY(t.tripIsoDate),
      t.vehicleNumber,
      t.driverName,
      t.patientName,
      t.pickupLocation,
      t.dropLocation,
      String(t.distanceKm),
      String(t.fareInr),
      t.status,
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ambulance-trips-${getTodayIsoDate()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const ribbonGroups: RibbonGroup[] = [
    {
      id: 'dispatch-fleet',
      title: 'Dispatch & Fleet',
      actions: [
        {
          id: 'new-trip',
          label: 'Request / Dispatch Trip',
          icon: Navigation,
          onClick: () => openTripModal(),
          disabled: vehicles.length === 0,
          tone: 'primary',
        },
        {
          id: 'add-vehicle',
          label: 'Add Ambulance',
          icon: Plus,
          onClick: openAddVehicle,
        },
      ],
    },
    {
      id: 'data-export',
      title: 'Data & Export',
      actions: [
        {
          id: 'refresh',
          label: 'Refresh',
          icon: RefreshCw,
          onClick: () => void loadData(),
        },
        {
          id: 'export',
          label: 'Export CSV',
          icon: Download,
          onClick: handleExportCsv,
          disabled: filteredTrips.length === 0,
        },
      ],
    },
  ];

  const onTripCount = vehicles.filter((v) => v.status === 'On Trip').length;
  const completedTripsCount = trips.filter((t) => t.status === 'Completed').length;

  return (
    <div className="space-y-5">
      <RibbonToolbar userRole={profile?.role} groups={ribbonGroups} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Ambulance className="w-6 h-6 text-[#0B4A8B]" />
            Ambulance Fleet &amp; Dispatch Log
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Manage emergency vehicles, assigned drivers, trip requests, live dispatches, and trip completions.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1">
          <button
            type="button"
            onClick={() => setTab('trips')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition ${
              tab === 'trips'
                ? 'bg-[#0B4A8B] text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Navigation className="w-3.5 h-3.5 shrink-0" />
            Trip Log ({trips.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('fleet')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition ${
              tab === 'fleet'
                ? 'bg-[#0B4A8B] text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Ambulance className="w-3.5 h-3.5 shrink-0" />
            Fleet Vehicles ({vehicles.length})
          </button>
        </div>
      </div>

      {noticeMsg && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 text-sm text-emerald-800 dark:text-emerald-200 flex items-center justify-between">
          <span>{noticeMsg}</span>
          <button type="button" onClick={() => setNoticeMsg(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={() => setError(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-slate-500">Total Ambulances</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{vehicles.length}</p>
        </div>
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
            Ready / Available
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
            {availableVehicles.length}
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
            Active On Trip
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-300">
            {onTripCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-slate-500">Completed Trips</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{completedTripsCount}</p>
        </div>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 flex items-center justify-center gap-3 text-sm text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-[#0B4A8B]" />
          <span>Loading ambulance fleet and dispatch logs...</span>
        </div>
      ) : tab === 'trips' ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search trip #, vehicle, driver, patient, or location..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 pl-9 pr-3 py-2 text-sm"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | AmbulanceTripStatus)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
            >
              <option value="ALL">All Trip Statuses</option>
              {ALL_AMBULANCE_TRIP_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          {pagedTrips.length === 0 ? (
            <div className="p-12 text-center">
              <Truck className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
                No ambulance trips logged yet.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-4">Trip # &amp; Date</th>
                    <th className="py-3 px-4">Vehicle &amp; Driver</th>
                    <th className="py-3 px-4">Patient / Caller</th>
                    <th className="py-3 px-4">Route (Pickup → Drop)</th>
                    <th className="py-3 px-4">Distance / Fare</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedTrips.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 text-xs tabular-nums">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {t.tripNumber}
                        </div>
                        <div className="text-slate-500">
                          {formatIsoDateToDDMMYYYY(t.tripIsoDate)} · Req {t.requestedTime}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {t.vehicleNumber}
                        </div>
                        <div className="text-xs text-slate-500">
                          {t.driverName} · {t.driverPhone}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {t.patientName}
                        </div>
                        <div className="text-xs text-slate-500">
                          {t.patientUhid ? `${t.patientUhid} · ` : ''}
                          {t.callerPhone}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <div>
                          <span className="font-semibold">From:</span> {t.pickupLocation}
                        </div>
                        <div>
                          <span className="font-semibold">To:</span> {t.dropLocation}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs tabular-nums">
                        <div>{t.distanceKm} km</div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {formatINR(t.fareInr)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold ${
                            t.status === 'Completed'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : t.status === 'Dispatched'
                                ? 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
                                : t.status === 'Cancelled'
                                  ? 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                                  : 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300'
                          }`}
                        >
                          {t.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {t.status === 'Requested' && (
                            <button
                              type="button"
                              onClick={() => void handleDispatch(t)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#0B4A8B] px-2.5 py-1.5 text-xs font-semibold text-white"
                            >
                              <Navigation className="w-3.5 h-3.5" /> Dispatch
                            </button>
                          )}
                          {(t.status === 'Requested' || t.status === 'Dispatched') && (
                            <>
                              <button
                                type="button"
                                onClick={() => openCompleteModal(t)}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> Complete
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleCancelTrip(t)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-1.5 text-xs font-semibold"
                              >
                                <X className="w-3.5 h-3.5 shrink-0" />
                                Cancel
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {totalPages > 1 && (
            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>
                Page {page} of {totalPages} ({filteredTrips.length} trips)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page === 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page === totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          {vehicles.length === 0 ? (
            <div className="p-12 text-center">
              <Ambulance className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
                No ambulances registered in fleet yet.
              </p>
              <button
                type="button"
                onClick={openAddVehicle}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] px-3.5 py-2 text-xs font-semibold text-white"
              >
                <Plus className="w-4 h-4" /> Add Ambulance Vehicle
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-4">Vehicle #</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Driver</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {vehicles.map((v) => (
                    <tr key={v.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-semibold tabular-nums">
                        {v.vehicleNumber}
                      </td>
                      <td className="py-3 px-4">{v.vehicleType}</td>
                      <td className="py-3 px-4">
                        <div className="font-medium">{v.driverName}</div>
                        <div className="text-xs text-slate-500 inline-flex items-center gap-1">
                          <Phone className="w-3 h-3" /> {v.driverPhone}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold ${
                            v.status === 'Available'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : v.status === 'On Trip'
                                ? 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
                                : 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {v.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {v.status === 'Available' && (
                            <button
                              type="button"
                              onClick={() => openTripModal(v.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#0B4A8B] px-2.5 py-1 text-xs font-semibold text-white"
                            >
                              <Navigation className="w-3.5 h-3.5 shrink-0" />
                              Dispatch
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditVehicle(v)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="w-3.5 h-3.5 shrink-0" />
                            Edit
                          </button>
                          {profile?.role === 'Admin' && v.status !== 'On Trip' && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteVehicle(v)}
                              className="rounded-lg border border-red-200 dark:border-red-900/50 p-1.5 text-red-600"
                              title="Delete vehicle"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ADD / EDIT VEHICLE MODAL */}
      {vehicleModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {editingVehicle ? 'Edit Ambulance Vehicle' : 'Add Ambulance Vehicle'}
              </h2>
              <button type="button" onClick={() => setVehicleModalOpen(false)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            {vehicleError && (
              <div className="mb-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-2.5 text-xs text-red-700 dark:text-red-300">
                {vehicleError}
              </div>
            )}
            <form onSubmit={(e) => void handleSaveVehicle(e)} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Vehicle Registration # *
                  </label>
                  <input
                    required
                    value={vehicleNumber}
                    onChange={(e) => setVehicleNumber(e.target.value)}
                    placeholder="e.g. DL-01-AMB-101"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Status</label>
                  <select
                    value={vehicleStatus}
                    onChange={(e) => setVehicleStatus(e.target.value as AmbulanceStatus)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  >
                    {ALL_AMBULANCE_STATUSES.filter(
                      (s) => editingVehicle?.status === 'On Trip' || s !== 'On Trip',
                    ).map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Ambulance Type *</label>
                <select
                  value={vehicleType}
                  onChange={(e) => setVehicleType(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                >
                  {ALL_AMBULANCE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Driver Name *</label>
                  <input
                    required
                    value={driverName}
                    onChange={(e) => setDriverName(e.target.value)}
                    placeholder="Driver full name"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Driver Phone *</label>
                  <input
                    required
                    value={driverPhone}
                    onChange={(e) => setDriverPhone(e.target.value)}
                    placeholder="+91 98..."
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setVehicleModalOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingVehicle}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] px-4 py-2 text-xs font-semibold text-white"
                >
                  {savingVehicle ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Save className="w-3.5 h-3.5 shrink-0" />}
                  Save Vehicle
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REQUEST / DISPATCH TRIP MODAL */}
      {tripModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl my-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Request / Dispatch Ambulance Trip
              </h2>
              <button type="button" onClick={() => setTripModalOpen(false)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            {tripError && (
              <div className="mb-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-2.5 text-xs text-red-700 dark:text-red-300">
                {tripError}
              </div>
            )}
            <form onSubmit={(e) => void handleCreateTrip(e)} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Ambulance *</label>
                  <select
                    required
                    value={tripVehicleId}
                    onChange={(e) => setTripVehicleId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  >
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id} disabled={v.status === 'Maintenance'}>
                        {v.vehicleNumber} ({v.driverName}) — {v.status}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Link Patient (Optional)
                  </label>
                  <select
                    value={tripPatientId}
                    onChange={(e) => handlePatientSelectForTrip(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  >
                    <option value="">Walk-in / Emergency Caller</option>
                    {patients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.fullName} ({p.uhid})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Patient / Caller Name *
                  </label>
                  <input
                    required
                    value={tripPatientName}
                    onChange={(e) => setTripPatientName(e.target.value)}
                    placeholder="Name"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Caller Phone</label>
                  <input
                    value={tripCallerPhone}
                    onChange={(e) => setTripCallerPhone(e.target.value)}
                    placeholder="Contact mobile"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Pickup Location *</label>
                  <input
                    required
                    value={tripPickup}
                    onChange={(e) => setTripPickup(e.target.value)}
                    placeholder="Address / Accident site"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Drop / Destination *
                  </label>
                  <input
                    required
                    value={tripDrop}
                    onChange={(e) => setTripDrop(e.target.value)}
                    placeholder="Emergency Bay / Referral Hospital"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Trip Date</label>
                  <input
                    required
                    type="date"
                    value={tripDate}
                    onChange={(e) => setTripDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Est. Km</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={tripDistance}
                    onChange={(e) => setTripDistance(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Fare (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={tripFare}
                    onChange={(e) => setTripFare(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  Emergency / Transfer Notes
                </label>
                <input
                  value={tripNotes}
                  onChange={(e) => setTripNotes(e.target.value)}
                  placeholder="Oxygen support needed, stretcher, EMT requested..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={dispatchNow}
                  onChange={(e) => setDispatchNow(e.target.checked)}
                />
                Dispatch immediately (marks vehicle as On Trip right away)
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTripModalOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTrip}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] px-4 py-2 text-xs font-semibold text-white"
                >
                  {savingTrip ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Navigation className="w-3.5 h-3.5 shrink-0" />}
                  {dispatchNow ? 'Dispatch Ambulance' : 'Log Trip Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* COMPLETE TRIP MODAL */}
      {completeTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Complete Trip {completeTarget.tripNumber}
              </h2>
              <button type="button" onClick={() => setCompleteTarget(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={(e) => void handleCompleteSubmit(e)} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Final Distance (km)
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    step="0.5"
                    value={finalDistance}
                    onChange={(e) => setFinalDistance(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Final Fare (₹)</label>
                  <input
                    required
                    type="number"
                    min="0"
                    step="1"
                    value={finalFare}
                    onChange={(e) => setFinalFare(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Handover Notes</label>
                <textarea
                  rows={2}
                  value={finalNotes}
                  onChange={(e) => setFinalNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCompleteTarget(null)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingComplete}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white"
                >
                  {savingComplete ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                  Complete &amp; Free Vehicle
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
