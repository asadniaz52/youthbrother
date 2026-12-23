import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { AGENCY_INFO, DEFAULT_URDU_INSTRUCTIONS, FIELD_LIMITS } from '../constants/agency';
import {
  AccommodationEntry,
  BookingFormState,
  BookingRecord,
  FlightData,
  PassengerGender,
  PilgrimEntry,
  PublicVerificationData,
  StaffRole,
  SyncErrorItem,
  SyncReport,
  TransportationEntry,
  VerificationAccessAction,
  VerificationAccessLog,
} from '../types/booking';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  calculateNights,
  clampString,
  countPilgrimsByAgeGroup,
  dedupePilgrims,
  formatVoucherNumber,
  generateSafeId,
  generateVerificationId,
} from './utils';

const COUNTERS_PATH = 'app_meta/counters';

function timestampToMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const t = Date.parse(val);
    return Number.isNaN(t) ? 0 : t;
  }
  if (typeof val === 'object' && val !== null) {
    if ('toMillis' in val && typeof (val as { toMillis: unknown }).toMillis === 'function') {
      return (val as { toMillis: () => number }).toMillis();
    }
    if ('seconds' in val && typeof (val as { seconds: unknown }).seconds === 'number') {
      return (val as { seconds: number }).seconds * 1000;
    }
  }
  return 0;
}

function normalizeGenderValue(raw: unknown): PassengerGender {
  if (raw === 'Male' || raw === 'Female' || raw === 'Other') return raw;
  return '';
}

function isValidFirestoreId(id: string | undefined | null): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

function isPermissionDeniedError(err: unknown): boolean {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    return String((err as { code: unknown }).code) === 'permission-denied';
  }
  const msg = err instanceof Error ? err.message : String(err);
  return msg.toLowerCase().includes('missing or insufficient permissions') || msg.toLowerCase().includes('permission-denied');
}

function sortByOrder<T extends { order?: number; id: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const oa = typeof a.order === 'number' && Number.isFinite(a.order) ? a.order : Number.MAX_SAFE_INTEGER;
    const ob = typeof b.order === 'number' && Number.isFinite(b.order) ? b.order : Number.MAX_SAFE_INTEGER;
    if (oa !== ob) return oa - ob;
    return a.id.localeCompare(b.id);
  });
}

function sanitizeFlight(flight: FlightData, direction: 'departure' | 'return') {
  return {
    direction,
    airlineName: clampString(flight.airlineName, FIELD_LIMITS.airlineName),
    airport: clampString(flight.airport, FIELD_LIMITS.airport),
    sector: clampString(flight.sector, FIELD_LIMITS.sector),
    flightNumber: clampString(flight.flightNumber, FIELD_LIMITS.flightNumber),
    departureDate: clampString(flight.departureDate, FIELD_LIMITS.date),
    departureTime: clampString(flight.departureTime, FIELD_LIMITS.time),
    arrivalDate: clampString(flight.arrivalDate, FIELD_LIMITS.date),
    arrivalTime: clampString(flight.arrivalTime, FIELD_LIMITS.time),
    pnr: clampString(flight.pnr, FIELD_LIMITS.pnr),
  };
}

function sanitizeFlightSummary(flight: FlightData | undefined | null) {
  const f = flight || ({} as Partial<FlightData>);
  return {
    airlineName: clampString(f.airlineName, FIELD_LIMITS.airlineName),
    airport: clampString(f.airport, FIELD_LIMITS.airport),
    sector: clampString(f.sector, FIELD_LIMITS.sector),
    flightNumber: clampString(f.flightNumber, FIELD_LIMITS.flightNumber),
    departureDate: clampString(f.departureDate, FIELD_LIMITS.date),
    departureTime: clampString(f.departureTime, FIELD_LIMITS.time),
    arrivalDate: clampString(f.arrivalDate, FIELD_LIMITS.date),
    arrivalTime: clampString(f.arrivalTime, FIELD_LIMITS.time),
    pnr: clampString(f.pnr, FIELD_LIMITS.pnr),
  };
}

function sanitizePilgrim(p: PilgrimEntry, idx: number, fallbackGroupCode: string) {
  return {
    order: idx,
    pilgrimName: clampString(p.pilgrimName, FIELD_LIMITS.pilgrimName),
    fatherName: clampString(p.fatherName, FIELD_LIMITS.fatherName),
    gender: normalizeGenderValue(p.gender),
    passportNumber: clampString(p.passportNumber, FIELD_LIMITS.passportNumber),
    passportExpiryDate: clampString(p.passportExpiryDate, FIELD_LIMITS.passportExpiryDate),
    nationality: clampString(p.nationality, FIELD_LIMITS.nationality),
    dateOfBirth: clampString(p.dateOfBirth, FIELD_LIMITS.date),
    ageGroup: p.ageGroup === 'Child' || p.ageGroup === 'Infant' ? p.ageGroup : ('Adult' as const),
    childWithoutBed: Boolean(p.childWithoutBed),
    visaNumber: clampString(p.visaNumber, FIELD_LIMITS.visaNumber),
    visaStatus: clampString(p.visaStatus, FIELD_LIMITS.visaStatus),
    visaIssueDate: clampString(p.visaIssueDate, FIELD_LIMITS.date),
    groupCode: clampString(p.groupCode || fallbackGroupCode, FIELD_LIMITS.groupCode),
    mofaDate: clampString(p.mofaDate, FIELD_LIMITS.date),
  };
}

function toClampedInt(val: unknown, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n)));
}

/**
 * Builds the full original voucher snapshot stored under `booking_verification/{verificationId}`
 * so anyone scanning the exact unpredictable QR code can view the original A4 PDF voucher
 * directly without login. Listing/enumeration remains blocked in Firestore rules.
 */
function buildPublicVerificationPayload(
  form: BookingFormState,
  counts: { adults: number; children: number; infants: number; total: number },
  bookingId: string
) {
  const nights =
    calculateNights(form.arrivalDate, form.departureDate) ||
    toClampedInt(form.totalNights, 0, 365);

  const safePilgrims = Array.isArray(form.pilgrims) ? form.pilgrims : [];
  const safeAccommodations = Array.isArray(form.accommodations) ? form.accommodations : [];
  const safeTransportation = Array.isArray(form.transportation) ? form.transportation : [];

  const cleanPilgrims = safePilgrims.slice(0, 500).map((p, idx) => ({
    id: isValidFirestoreId(p.id) ? p.id : `pil_${idx + 1}`,
    ...sanitizePilgrim(p, idx, form.groupCode),
  }));

  return {
    bookingId,
    voucherNumber: clampString(form.voucherNumber, FIELD_LIMITS.voucherNumber),
    agencyName: clampString(form.agencyName, FIELD_LIMITS.agencyName) || AGENCY_INFO.name,
    creationDate: clampString(form.creationDate, FIELD_LIMITS.creationDate),
    groupHeadName: clampString(form.groupHeadName, FIELD_LIMITS.groupHeadName) || 'Group Head',
    groupHeadPhone: clampString(form.groupHeadPhone, FIELD_LIMITS.groupHeadPhone),
    groupHeadWhatsapp: clampString(form.groupHeadWhatsapp, FIELD_LIMITS.groupHeadWhatsapp),
    groupCode: clampString(form.groupCode, FIELD_LIMITS.groupCode),
    bookingReference: clampString(form.bookingReference, FIELD_LIMITS.bookingReference),
    adults: toClampedInt(counts.adults, 0, 500),
    children: toClampedInt(counts.children, 0, 500),
    infants: toClampedInt(counts.infants, 0, 500),
    totalPilgrims: toClampedInt(counts.total, 0, 1500),
    arrivalDate: clampString(form.arrivalDate, FIELD_LIMITS.arrivalDate),
    departureDate: clampString(form.departureDate, FIELD_LIMITS.departureDate),
    totalNights: toClampedInt(nights, 0, 365),
    ziyarat: clampString(form.ziyarat, FIELD_LIMITS.ziyarat),
    remarks: clampString(form.remarks, FIELD_LIMITS.remarks),
    urduInstructions: clampString(
      form.urduInstructions !== undefined && form.urduInstructions !== null
        ? form.urduInstructions
        : DEFAULT_URDU_INSTRUCTIONS,
      FIELD_LIMITS.urduInstructions
    ),
    language: (form.language === 'ur' ? 'ur' : 'en') as 'en' | 'ur',
    status:
      form.status === 'Pending' || form.status === 'Cancelled'
        ? form.status
        : ('Confirmed' as const),
    departureFlight: sanitizeFlightSummary(form.departureFlight),
    returnFlight: sanitizeFlightSummary(form.returnFlight),
    accommodations: safeAccommodations.slice(0, 25).map((acc) => ({
      packageName: clampString(acc.packageName, FIELD_LIMITS.packageName),
      city: (acc.city === 'Madinah' ? 'Madinah' : 'Makkah') as 'Makkah' | 'Madinah',
      hotelName: clampString(acc.hotelName, FIELD_LIMITS.hotelName),
      checkInDate: clampString(acc.checkInDate, FIELD_LIMITS.date),
      checkOutDate: clampString(acc.checkOutDate, FIELD_LIMITS.date),
      nights:
        calculateNights(acc.checkInDate, acc.checkOutDate) ||
        toClampedInt(acc.nights, 0, 365),
      roomType: clampString(acc.roomType, FIELD_LIMITS.roomType),
    })),
    transportation: safeTransportation.slice(0, 25).map((trn) => ({
      transporter: clampString(trn.transporter, FIELD_LIMITS.transporter),
      route: clampString(trn.route, FIELD_LIMITS.route),
      transportType: clampString(trn.transportType, FIELD_LIMITS.transportType),
    })),
    pilgrims: cleanPilgrims,
    updatedAt: serverTimestamp(),
  };
}

function diagnoseVerificationPayload(
  verificationId: string,
  payload: Record<string, unknown>,
  emailVerified?: unknown
): string {
  const issues: string[] = [];
  if (!/^[a-zA-Z0-9_-]{16,128}$/.test(verificationId)) {
    issues.push(`verificationId(${verificationId.length})`);
  }
  const required = [
    'voucherNumber', 'agencyName', 'creationDate', 'groupHeadName',
    'adults', 'children', 'infants', 'totalPilgrims',
    'arrivalDate', 'departureDate', 'totalNights', 'ziyarat',
    'status', 'departureFlight', 'returnFlight',
    'accommodations', 'transportation', 'updatedAt',
  ];
  const allowed = [
    'bookingId', 'voucherNumber', 'agencyName', 'creationDate', 'groupHeadName',
    'groupHeadPhone', 'groupHeadWhatsapp', 'groupCode', 'bookingReference',
    'adults', 'children', 'infants', 'totalPilgrims',
    'arrivalDate', 'departureDate', 'totalNights', 'ziyarat',
    'remarks', 'urduInstructions', 'language',
    'status', 'departureFlight', 'returnFlight',
    'accommodations', 'transportation', 'pilgrims', 'updatedAt',
  ];
  const keys = Object.keys(payload);
  const missing = required.filter((k) => !keys.includes(k));
  const extra = keys.filter((k) => !allowed.includes(k));
  if (missing.length) issues.push(`missing:${missing.join(',')}`);
  if (extra.length) issues.push(`extra:${extra.join(',')}`);
  if ('bookingId' in payload && !isValidFirestoreId(String(payload.bookingId))) {
    issues.push(`bookingId:${String(payload.bookingId)}`);
  }
  const vn = String(payload.voucherNumber ?? '');
  if (vn.length < 10 || vn.length > 32 || !/^YB-[0-9]{4}-[0-9]{4,6}$/.test(vn)) {
    issues.push(`voucherNumber:${vn}`);
  }
  const strChecks: Array<[string, number, number]> = [
    ['agencyName', 0, 120],
    ['creationDate', 0, 20],
    ['groupHeadName', 0, 160],
    ['groupHeadPhone', 0, 60],
    ['groupHeadWhatsapp', 0, 60],
    ['groupCode', 0, 64],
    ['bookingReference', 0, 80],
    ['arrivalDate', 0, 20],
    ['departureDate', 0, 20],
    ['ziyarat', 0, 120],
    ['remarks', 0, 3000],
    ['urduInstructions', 0, 4000],
  ];
  for (const [k, min, max] of strChecks) {
    if (k in payload) {
      const v = payload[k];
      if (typeof v !== 'string' || v.length < min || v.length > max) {
        issues.push(`${k}(${typeof v}:${typeof v === 'string' ? v.length : 'x'})`);
      }
    }
  }
  const numChecks: Array<[string, number, number]> = [
    ['adults', 0, 500],
    ['children', 0, 500],
    ['infants', 0, 500],
    ['totalPilgrims', 0, 1500],
    ['totalNights', 0, 365],
  ];
  for (const [k, min, max] of numChecks) {
    const v = payload[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) {
      issues.push(`${k}(${typeof v}:${String(v)})`);
    }
  }
  if (!['en', 'ur'].includes(String(payload.language))) issues.push(`lang:${String(payload.language)}`);
  if (!['Confirmed', 'Pending', 'Cancelled'].includes(String(payload.status))) {
    issues.push(`status:${String(payload.status)}`);
  }
  const flightAllowed = [
    'airlineName', 'airport', 'sector', 'flightNumber', 'departureDate',
    'departureTime', 'arrivalDate', 'arrivalTime', 'pnr',
  ];
  for (const fk of ['departureFlight', 'returnFlight'] as const) {
    const fv = payload[fk];
    if (!fv || typeof fv !== 'object' || Array.isArray(fv)) {
      issues.push(`${fk}:notMap`);
    } else {
      const fMap = fv as Record<string, unknown>;
      const fExtra = Object.keys(fMap).filter((k) => !flightAllowed.includes(k));
      if (fExtra.length) issues.push(`${fk}:extra:${fExtra.join(',')}`);
      for (const [sk, sv] of Object.entries(fMap)) {
        if (typeof sv !== 'string') issues.push(`${fk}.${sk}:${typeof sv}`);
      }
    }
  }
  const accLen = Array.isArray(payload.accommodations) ? payload.accommodations.length : -1;
  const trnLen = Array.isArray(payload.transportation) ? payload.transportation.length : -1;
  const pilLen = Array.isArray(payload.pilgrims) ? payload.pilgrims.length : -1;
  if (accLen < 0 || accLen > 25) issues.push(`acc:${accLen}`);
  if (trnLen < 0 || trnLen > 25) issues.push(`trn:${trnLen}`);
  if (pilLen < 0 || pilLen > 500) issues.push(`pil:${pilLen}`);
  let approxBytes = 0;
  try {
    approxBytes = JSON.stringify({ ...payload, updatedAt: 'ts' }).length;
  } catch {
    approxBytes = -1;
  }
  const summary = `keys=${keys.length},idLen=${verificationId.length},acc=${accLen},trn=${trnLen},pil=${pilLen},bytes~${approxBytes},ev=${String(emailVerified)}`;
  return issues.length > 0 ? `fails=[${issues.join('; ')}] ${summary}` : `payloadChecks=PASS ${summary}`;
}

export async function resolveUserRole(user: User | null): Promise<StaffRole | null> {
  if (!user || !user.emailVerified) return null;
  const emailNorm = (user.email || '').toLowerCase();
  if ((AGENCY_INFO.adminEmails as readonly string[]).includes(emailNorm)) {
    return 'admin';
  }
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    if (adminSnap.exists()) return 'admin';
  } catch {
    // Continue to staff allowlist check
  }
  try {
    const staffSnap = await getDoc(doc(db, 'staff', user.uid));
    if (staffSnap.exists()) return 'staff';
  } catch {
    // Not authorized
  }
  return null;
}

export async function getNextVoucherNumberPreview(): Promise<string> {
  const year = new Date().getFullYear();
  try {
    const snap = await getDoc(doc(db, COUNTERS_PATH));
    if (!snap.exists()) {
      return formatVoucherNumber(year, 1);
    }
    const data = snap.data();
    const seq = data.year === year ? Number(data.lastSequence || 0) + 1 : 1;
    return formatVoucherNumber(year, seq);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, COUNTERS_PATH);
  }
}

/**
 * Fetches bookings without orderBy('updatedAt') so legacy documents lacking `updatedAt`
 * are never silently excluded by Firestore. Sorts newest-first in memory.
 */
export async function fetchAllBookings(): Promise<BookingRecord[]> {
  const path = 'bookings';
  try {
    const snap = await getDocs(collection(db, path));
    const list = snap.docs.map((d) => {
      const raw = d.data() as Partial<BookingRecord>;
      return {
        id: d.id,
        agencyName: typeof raw.agencyName === 'string' && raw.agencyName.trim() ? raw.agencyName.trim() : AGENCY_INFO.name,
        voucherNumber: raw.voucherNumber || '',
        creationDate: raw.creationDate || '',
        groupCode: raw.groupCode || '',
        bookingReference: raw.bookingReference || '',
        verificationId: raw.verificationId || '',
        adults: Number(raw.adults) || 0,
        children: Number(raw.children) || 0,
        infants: Number(raw.infants) || 0,
        totalPilgrims: Number(raw.totalPilgrims) || 0,
        arrivalDate: raw.arrivalDate || '',
        departureDate: raw.departureDate || '',
        totalNights: Number(raw.totalNights) || 0,
        ziyarat: raw.ziyarat || '',
        groupHeadName: raw.groupHeadName || '',
        groupHeadPhone: raw.groupHeadPhone || '',
        groupHeadWhatsapp: raw.groupHeadWhatsapp || '',
        remarks: raw.remarks || '',
        urduInstructions: raw.urduInstructions,
        status: raw.status || 'Confirmed',
        language: raw.language || 'en',
        pilgrimCount: Number(raw.pilgrimCount) || 0,
        accommodationCount: Number(raw.accommodationCount) || 0,
        transportCount: Number(raw.transportCount) || 0,
        ownerUid: raw.ownerUid || '',
        createdAt: raw.createdAt,
        updatedAt: raw.updatedAt,
      } satisfies BookingRecord;
    });

    list.sort((a, b) => {
      const ta = timestampToMs(a.updatedAt) || timestampToMs(a.createdAt) || timestampToMs(a.creationDate);
      const tb = timestampToMs(b.updatedAt) || timestampToMs(b.createdAt) || timestampToMs(b.creationDate);
      if (tb !== ta) return tb - ta;
      return b.voucherNumber.localeCompare(a.voucherNumber);
    });
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Fetches full booking detail including all subcollections WITHOUT orderBy('order')
 * so legacy subcollection documents missing the `order` field are never dropped.
 * Deduplicates duplicate passenger records safely in memory.
 */
export async function fetchBookingDetailWithMeta(bookingId: string): Promise<{
  booking: BookingFormState;
  duplicatesRemoved: number;
}> {
  const basePath = `bookings/${bookingId}`;
  try {
    const [bookingSnap, flightsSnap, accSnap, trnSnap, pilSnap] = await Promise.all([
      getDoc(doc(db, 'bookings', bookingId)),
      getDocs(query(collection(db, basePath, 'flights'), limit(10))),
      getDocs(query(collection(db, basePath, 'accommodations'), limit(50))),
      getDocs(query(collection(db, basePath, 'transportation'), limit(50))),
      getDocs(query(collection(db, basePath, 'pilgrims'), limit(500))),
    ]);

    if (!bookingSnap.exists()) {
      throw new Error('Booking not found.');
    }

    const b = bookingSnap.data() as Partial<BookingRecord>;
    const flights = flightsSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<FlightData, 'id'>),
    }));

    const dep = flights.find((f) => f.direction === 'departure' || f.id === 'departure') ?? {
      id: 'departure',
      direction: 'departure' as const,
      airlineName: '',
      airport: '',
      sector: '',
      flightNumber: '',
      departureDate: '',
      departureTime: '',
      arrivalDate: '',
      arrivalTime: '',
      pnr: '',
    };
    const ret = flights.find((f) => f.direction === 'return' || f.id === 'return') ?? {
      id: 'return',
      direction: 'return' as const,
      airlineName: '',
      airport: '',
      sector: '',
      flightNumber: '',
      departureDate: '',
      departureTime: '',
      arrivalDate: '',
      arrivalTime: '',
      pnr: '',
    };

    const accommodations: AccommodationEntry[] = sortByOrder(
      accSnap.docs.map((d) => {
        const raw = d.data() as Partial<AccommodationEntry>;
        return {
          id: d.id,
          order: typeof raw.order === 'number' ? raw.order : Number.MAX_SAFE_INTEGER,
          packageName: raw.packageName || '',
          city: (raw.city === 'Madinah' ? 'Madinah' : 'Makkah') as 'Makkah' | 'Madinah',
          hotelName: raw.hotelName || '',
          checkInDate: raw.checkInDate || '',
          checkOutDate: raw.checkOutDate || '',
          nights: Number(raw.nights) || 0,
          roomType: raw.roomType || '',
        };
      })
    ).map((a, idx) => ({ ...a, order: idx }));

    const transportation: TransportationEntry[] = sortByOrder(
      trnSnap.docs.map((d) => {
        const raw = d.data() as Partial<TransportationEntry>;
        return {
          id: d.id,
          order: typeof raw.order === 'number' ? raw.order : Number.MAX_SAFE_INTEGER,
          transporter: raw.transporter || '',
          route: raw.route || '',
          transportType: raw.transportType || '',
        };
      })
    ).map((tr, idx) => ({ ...tr, order: idx }));

    const rawPilgrims: PilgrimEntry[] = sortByOrder(
      pilSnap.docs.map((d) => {
        const raw = d.data() as Partial<PilgrimEntry>;
        return {
          id: d.id,
          order: typeof raw.order === 'number' ? raw.order : Number.MAX_SAFE_INTEGER,
          pilgrimName: raw.pilgrimName || '',
          fatherName: raw.fatherName || '',
          gender: normalizeGenderValue(raw.gender),
          passportNumber: raw.passportNumber || '',
          passportExpiryDate: raw.passportExpiryDate || '',
          nationality: raw.nationality || '',
          dateOfBirth: raw.dateOfBirth || '',
          ageGroup: raw.ageGroup === 'Child' || raw.ageGroup === 'Infant' ? raw.ageGroup : 'Adult',
          childWithoutBed: Boolean(raw.childWithoutBed),
          visaNumber: raw.visaNumber || '',
          visaStatus: raw.visaStatus || '',
          visaIssueDate: raw.visaIssueDate || '',
          groupCode: raw.groupCode || b.groupCode || '',
          mofaDate: raw.mofaDate || '',
        };
      })
    );

    const { list: pilgrims, duplicatesRemoved } = dedupePilgrims(rawPilgrims);

    const computedCounts =
      pilgrims.length > 0
        ? countPilgrimsByAgeGroup(pilgrims)
        : {
            adults: Number(b.adults) || 0,
            children: Number(b.children) || 0,
            infants: Number(b.infants) || 0,
            total: Number(b.totalPilgrims) || 0,
          };

    return {
      duplicatesRemoved,
      booking: {
        id: bookingSnap.id,
        agencyName: typeof b.agencyName === 'string' && b.agencyName.trim() ? b.agencyName.trim() : AGENCY_INFO.name,
        voucherNumber: b.voucherNumber || '',
        creationDate: b.creationDate || '',
        groupCode: b.groupCode || '',
        bookingReference: b.bookingReference || '',
        verificationId: b.verificationId || '',
        adults: computedCounts.adults,
        children: computedCounts.children,
        infants: computedCounts.infants,
        totalPilgrims: computedCounts.total,
        arrivalDate: b.arrivalDate || '',
        departureDate: b.departureDate || '',
        totalNights: Number(b.totalNights) || 0,
        ziyarat: b.ziyarat || '',
        groupHeadName: b.groupHeadName || '',
        groupHeadPhone: b.groupHeadPhone || '',
        groupHeadWhatsapp: b.groupHeadWhatsapp || '',
        remarks: b.remarks || '',
        urduInstructions:
          typeof b.urduInstructions === 'string' && b.urduInstructions.trim().length > 0
            ? b.urduInstructions
            : DEFAULT_URDU_INSTRUCTIONS,
        status: b.status || 'Confirmed',
        language: b.language || 'en',
        departureFlight: { ...dep, airlineName: dep.airlineName || '' },
        returnFlight: { ...ret, airlineName: ret.airlineName || '' },
        accommodations,
        transportation,
        pilgrims,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, basePath);
  }
}

export async function fetchBookingDetail(bookingId: string): Promise<BookingFormState> {
  const { booking } = await fetchBookingDetailWithMeta(bookingId);
  return booking;
}

export async function saveBooking(form: BookingFormState, ownerUid: string): Promise<BookingFormState> {
  const isNew = !form.id;
  const bookingId = isValidFirestoreId(form.id) ? form.id : generateSafeId('bk');
  const verificationId =
    form.verificationId && /^[a-zA-Z0-9_-]{16,128}$/.test(form.verificationId)
      ? form.verificationId
      : generateVerificationId();
  const basePath = `bookings/${bookingId}`;
  const effectiveUid = auth.currentUser?.uid || ownerUid;

  const { list: rawDedupedPilgrims } = dedupePilgrims(form.pilgrims);
  const dedupedPilgrims = rawDedupedPilgrims.slice(0, 500);
  const clampedAccommodations = form.accommodations.slice(0, 50);
  const clampedTransportation = form.transportation.slice(0, 50);

  const computedCounts =
    dedupedPilgrims.length > 0
      ? countPilgrimsByAgeGroup(dedupedPilgrims)
      : {
          adults: Math.max(0, Math.min(500, Math.round(Number(form.adults) || 0))),
          children: Math.max(0, Math.min(500, Math.round(Number(form.children) || 0))),
          infants: Math.max(0, Math.min(500, Math.round(Number(form.infants) || 0))),
          total: Math.min(
            1500,
            Math.max(0, Math.min(500, Math.round(Number(form.adults) || 0))) +
              Math.max(0, Math.min(500, Math.round(Number(form.children) || 0))) +
              Math.max(0, Math.min(500, Math.round(Number(form.infants) || 0)))
          ),
        };

  const totalNights =
    calculateNights(form.arrivalDate, form.departureDate) ||
    Math.max(0, Math.min(365, Math.round(Number(form.totalNights) || 0)));

  let voucherNumber = clampString(form.voucherNumber, FIELD_LIMITS.voucherNumber);
  const currentYear = Math.max(2024, Math.min(2100, new Date().getFullYear()));

  let existingOwnerUid = effectiveUid;
  let existingCreatedAt: unknown = serverTimestamp();
  let oldAccIds: string[] = [];
  let oldTrnIds: string[] = [];
  let oldPilIds: string[] = [];
  let nextCounterSeq = 1;
  let seededSample = true;

  // Step 1: Read sequence counter (new booking) or existing document & subcollection IDs (edit)
  if (isNew) {
    try {
      const counterSnap = await getDoc(doc(db, COUNTERS_PATH));
      if (counterSnap.exists()) {
        const cData = counterSnap.data();
        nextCounterSeq = cData.year === currentYear ? Number(cData.lastSequence || 0) + 1 : 1;
        seededSample = Boolean(cData.seededSample);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, COUNTERS_PATH);
    }
    if (!/^YB-[0-9]{4}-[0-9]{4,6}$/.test(voucherNumber)) {
      voucherNumber = formatVoucherNumber(currentYear, Math.max(1, Math.min(999999, nextCounterSeq)));
    } else {
      const match = voucherNumber.match(/^YB-([0-9]{4})-([0-9]{4,6})$/);
      if (match && Number(match[1]) === currentYear) {
        nextCounterSeq = Math.max(nextCounterSeq, Number(match[2]));
      }
    }
    nextCounterSeq = Math.max(0, Math.min(999999, Math.round(nextCounterSeq)));
  } else {
    try {
      const [existingDoc, existingAcc, existingTrn, existingPil] = await Promise.all([
        getDoc(doc(db, 'bookings', bookingId)),
        getDocs(query(collection(db, basePath, 'accommodations'), limit(50))),
        getDocs(query(collection(db, basePath, 'transportation'), limit(50))),
        getDocs(query(collection(db, basePath, 'pilgrims'), limit(500))),
      ]);
      if (existingDoc.exists()) {
        const data = existingDoc.data();
        existingOwnerUid =
          typeof data.ownerUid === 'string' && data.ownerUid.trim().length > 0
            ? data.ownerUid
            : effectiveUid;
        existingCreatedAt =
          data.createdAt &&
          typeof data.createdAt === 'object' &&
          'seconds' in (data.createdAt as Record<string, unknown>)
            ? data.createdAt
            : serverTimestamp();
      }
      oldAccIds = existingAcc.docs.map((d) => d.id);
      oldTrnIds = existingTrn.docs.map((d) => d.id);
      oldPilIds = existingPil.docs.map((d) => d.id);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, basePath);
    }
  }

  const resolvedAgencyName =
    clampString(form.agencyName, FIELD_LIMITS.agencyName) || AGENCY_INFO.name;

  const bookingPayload = {
    agencyName: resolvedAgencyName,
    voucherNumber,
    creationDate: clampString(form.creationDate, FIELD_LIMITS.creationDate),
    groupCode: clampString(form.groupCode, FIELD_LIMITS.groupCode),
    bookingReference: clampString(form.bookingReference, FIELD_LIMITS.bookingReference),
    verificationId,
    adults: computedCounts.adults,
    children: computedCounts.children,
    infants: computedCounts.infants,
    totalPilgrims: computedCounts.total,
    arrivalDate: clampString(form.arrivalDate, FIELD_LIMITS.arrivalDate),
    departureDate: clampString(form.departureDate, FIELD_LIMITS.departureDate),
    totalNights,
    ziyarat: clampString(form.ziyarat, FIELD_LIMITS.ziyarat),
    groupHeadName: clampString(form.groupHeadName, FIELD_LIMITS.groupHeadName),
    groupHeadPhone: clampString(form.groupHeadPhone, FIELD_LIMITS.groupHeadPhone),
    groupHeadWhatsapp: clampString(form.groupHeadWhatsapp, FIELD_LIMITS.groupHeadWhatsapp),
    remarks: clampString(form.remarks, FIELD_LIMITS.remarks),
    urduInstructions: clampString(
      form.urduInstructions !== undefined ? form.urduInstructions : DEFAULT_URDU_INSTRUCTIONS,
      FIELD_LIMITS.urduInstructions
    ),
    status: form.status === 'Pending' || form.status === 'Cancelled' ? form.status : ('Confirmed' as const),
    language: form.language === 'ur' ? ('ur' as const) : ('en' as const),
    pilgrimCount: dedupedPilgrims.length,
    accommodationCount: clampedAccommodations.length,
    transportCount: clampedTransportation.length,
    ownerUid: existingOwnerUid,
    createdAt: existingCreatedAt,
    updatedAt: serverTimestamp(),
  };

  const updatedForm: BookingFormState = {
    ...form,
    id: bookingId,
    agencyName: resolvedAgencyName,
    voucherNumber,
    verificationId,
    adults: computedCounts.adults,
    children: computedCounts.children,
    infants: computedCounts.infants,
    totalPilgrims: computedCounts.total,
    totalNights,
    accommodations: clampedAccommodations.map((acc, idx) => ({
      ...acc,
      id: isValidFirestoreId(acc.id) ? acc.id : generateSafeId('acc'),
      order: Math.max(0, Math.min(50, idx)),
      nights:
        calculateNights(acc.checkInDate, acc.checkOutDate) ||
        Math.max(0, Math.min(365, Math.round(Number(acc.nights) || 0))),
    })),
    transportation: clampedTransportation.map((trn, idx) => ({
      ...trn,
      id: isValidFirestoreId(trn.id) ? trn.id : generateSafeId('trn'),
      order: Math.max(0, Math.min(50, idx)),
    })),
    pilgrims: dedupedPilgrims.map((p, idx) => ({
      ...p,
      id: isValidFirestoreId(p.id) ? p.id : generateSafeId('pil'),
      order: Math.max(0, Math.min(500, idx)),
    })),
  };

  // Step 2: Persist parent booking FIRST so subcollection parent existence checks always pass
  const writeParent = () => setDoc(doc(db, 'bookings', bookingId), bookingPayload);
  try {
    await writeParent();
  } catch (error) {
    if (isPermissionDeniedError(error) && auth.currentUser) {
      // Refresh ID token once in case email_verified or claims changed after login
      try {
        const tokenRes = await auth.currentUser.getIdTokenResult(true);
        console.warn('Retrying booking write after ID token refresh:', {
          uid: auth.currentUser.uid,
          email: tokenRes.claims.email,
          email_verified: tokenRes.claims.email_verified,
        });
        await writeParent();
      } catch (retryError) {
        console.error('saveBooking parent write failed:', { isNew, bookingId, verificationId, voucherNumber });
        handleFirestoreError(retryError, isNew ? OperationType.CREATE : OperationType.UPDATE, basePath);
      }
    } else {
      console.error('saveBooking parent write failed:', { isNew, bookingId, verificationId, voucherNumber });
      handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, basePath);
    }
  }

  // Step 3: Update sequence counter (new booking)
  if (isNew) {
    try {
      await setDoc(doc(db, COUNTERS_PATH), {
        year: currentYear,
        lastSequence: nextCounterSeq,
        seededSample,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, COUNTERS_PATH);
    }
  }

  // Step 4: Write flights subcollection
  try {
    const flightsBatch = writeBatch(db);
    flightsBatch.set(
      doc(db, basePath, 'flights', 'departure'),
      sanitizeFlight(updatedForm.departureFlight, 'departure')
    );
    flightsBatch.set(
      doc(db, basePath, 'flights', 'return'),
      sanitizeFlight(updatedForm.returnFlight, 'return')
    );
    await flightsBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${basePath}/flights`);
  }

  // Step 5: Write accommodations subcollection (parent booking already exists)
  try {
    const accBatch = writeBatch(db);
    const newAccSet = new Set(updatedForm.accommodations.map((a) => a.id));
    oldAccIds
      .filter((id) => !newAccSet.has(id))
      .forEach((id) => accBatch.delete(doc(db, basePath, 'accommodations', id)));
    updatedForm.accommodations.forEach((acc, idx) => {
      accBatch.set(doc(db, basePath, 'accommodations', acc.id), {
        order: Math.max(0, Math.min(50, idx)),
        packageName: clampString(acc.packageName, FIELD_LIMITS.packageName),
        city: acc.city === 'Madinah' ? 'Madinah' : 'Makkah',
        hotelName: clampString(acc.hotelName, FIELD_LIMITS.hotelName),
        checkInDate: clampString(acc.checkInDate, FIELD_LIMITS.date),
        checkOutDate: clampString(acc.checkOutDate, FIELD_LIMITS.date),
        nights: Math.max(0, Math.min(365, Math.round(Number(acc.nights) || 0))),
        roomType: clampString(acc.roomType, FIELD_LIMITS.roomType),
      });
    });
    await accBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${basePath}/accommodations`);
  }

  // Step 6: Write transportation subcollection
  try {
    const trnBatch = writeBatch(db);
    const newTrnSet = new Set(updatedForm.transportation.map((t) => t.id));
    oldTrnIds
      .filter((id) => !newTrnSet.has(id))
      .forEach((id) => trnBatch.delete(doc(db, basePath, 'transportation', id)));
    updatedForm.transportation.forEach((trn, idx) => {
      trnBatch.set(doc(db, basePath, 'transportation', trn.id), {
        order: Math.max(0, Math.min(50, idx)),
        transporter: clampString(trn.transporter, FIELD_LIMITS.transporter),
        route: clampString(trn.route, FIELD_LIMITS.route),
        transportType: clampString(trn.transportType, FIELD_LIMITS.transportType),
      });
    });
    await trnBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${basePath}/transportation`);
  }

  // Step 7: Write pilgrims subcollection (chunked <= 400 ops)
  try {
    type BatchOp = (batch: ReturnType<typeof writeBatch>) => void;
    const pilOps: BatchOp[] = [];
    const newPilSet = new Set(updatedForm.pilgrims.map((p) => p.id));
    oldPilIds
      .filter((id) => !newPilSet.has(id))
      .forEach((id) => pilOps.push((b) => b.delete(doc(db, basePath, 'pilgrims', id))));
    updatedForm.pilgrims.forEach((p, idx) => {
      pilOps.push((b) =>
        b.set(doc(db, basePath, 'pilgrims', p.id), sanitizePilgrim(p, idx, updatedForm.groupCode))
      );
    });
    const CHUNK_SIZE = 400;
    for (let i = 0; i < pilOps.length; i += CHUNK_SIZE) {
      const pilBatch = writeBatch(db);
      pilOps.slice(i, i + CHUNK_SIZE).forEach((fn) => fn(pilBatch));
      await pilBatch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${basePath}/pilgrims`);
  }

  // Step 8: Write full QR verification snapshot
  const verifyPath = `booking_verification/${verificationId}`;
  const verificationPayload = buildPublicVerificationPayload(updatedForm, computedCounts, bookingId);
  const writeVerification = () =>
    setDoc(doc(db, 'booking_verification', verificationId), verificationPayload);
  try {
    await writeVerification();
  } catch (error) {
    let finalError: unknown = error;
    let emailVerifiedClaim: unknown = auth.currentUser?.emailVerified;
    if (isPermissionDeniedError(error) && auth.currentUser) {
      try {
        const tokenRes = await auth.currentUser.getIdTokenResult(true);
        emailVerifiedClaim = tokenRes.claims.email_verified;
        await writeVerification();
        return updatedForm;
      } catch (retryError) {
        finalError = retryError;
      }
    }
    const diag = diagnoseVerificationPayload(
      verificationId,
      verificationPayload as Record<string, unknown>,
      emailVerifiedClaim
    );
    console.error('booking_verification write failed diagnostic:', {
      diag,
      verificationId,
      bookingId,
      keys: Object.keys(verificationPayload),
      departureFlightKeys: Object.keys(verificationPayload.departureFlight),
      returnFlightKeys: Object.keys(verificationPayload.returnFlight),
    });
    const baseMsg = finalError instanceof Error ? finalError.message : String(finalError);
    handleFirestoreError(new Error(`${baseMsg} | ${diag}`), OperationType.WRITE, verifyPath);
  }

  return updatedForm;
}

export async function deleteBooking(bookingId: string, verificationId: string): Promise<void> {
  const basePath = `bookings/${bookingId}`;
  try {
    const [flightsSnap, accSnap, trnSnap, pilSnap] = await Promise.all([
      getDocs(query(collection(db, basePath, 'flights'), limit(10))),
      getDocs(query(collection(db, basePath, 'accommodations'), limit(50))),
      getDocs(query(collection(db, basePath, 'transportation'), limit(50))),
      getDocs(query(collection(db, basePath, 'pilgrims'), limit(500))),
    ]);

    const delOps: Array<(b: ReturnType<typeof writeBatch>) => void> = [];
    flightsSnap.docs.forEach((d) => delOps.push((b) => b.delete(d.ref)));
    accSnap.docs.forEach((d) => delOps.push((b) => b.delete(d.ref)));
    trnSnap.docs.forEach((d) => delOps.push((b) => b.delete(d.ref)));
    pilSnap.docs.forEach((d) => delOps.push((b) => b.delete(d.ref)));
    if (verificationId) {
      delOps.push((b) => b.delete(doc(db, 'booking_verification', verificationId)));
    }
    delOps.push((b) => b.delete(doc(db, 'bookings', bookingId)));

    const CHUNK_SIZE = 400;
    for (let i = 0; i < delOps.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      delOps.slice(i, i + CHUNK_SIZE).forEach((fn) => fn(batch));
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, basePath);
  }
}

export async function fetchPublicVerification(verificationId: string): Promise<PublicVerificationData | null> {
  const path = `booking_verification/${verificationId}`;
  try {
    const snap = await getDoc(doc(db, 'booking_verification', verificationId));
    if (!snap.exists()) return null;
    const raw = snap.data() as Record<string, unknown>;
    const rawPilgrims = Array.isArray(raw.pilgrims) ? (raw.pilgrims as Array<Record<string, unknown>>) : [];
    const pilgrims: PilgrimEntry[] = rawPilgrims.map((p, idx) => ({
      id: typeof p.id === 'string' && p.id ? p.id : `pil_${idx + 1}`,
      order: typeof p.order === 'number' ? p.order : idx,
      pilgrimName: String(p.pilgrimName || ''),
      fatherName: typeof p.fatherName === 'string' ? p.fatherName : '',
      gender: normalizeGenderValue(p.gender),
      passportNumber: String(p.passportNumber || ''),
      passportExpiryDate: typeof p.passportExpiryDate === 'string' ? p.passportExpiryDate : '',
      nationality: typeof p.nationality === 'string' ? p.nationality : '',
      dateOfBirth: String(p.dateOfBirth || ''),
      ageGroup: p.ageGroup === 'Child' || p.ageGroup === 'Infant' ? p.ageGroup : 'Adult',
      childWithoutBed: Boolean(p.childWithoutBed),
      visaNumber: String(p.visaNumber || ''),
      visaStatus: typeof p.visaStatus === 'string' ? p.visaStatus : '',
      visaIssueDate: String(p.visaIssueDate || ''),
      groupCode: String(p.groupCode || raw.groupCode || ''),
      mofaDate: String(p.mofaDate || ''),
    }));

    return {
      bookingId: typeof raw.bookingId === 'string' ? raw.bookingId : undefined,
      voucherNumber: String(raw.voucherNumber || ''),
      agencyName: String(raw.agencyName || AGENCY_INFO.name),
      creationDate: String(raw.creationDate || ''),
      groupHeadName: String(raw.groupHeadName || ''),
      groupHeadPhone: typeof raw.groupHeadPhone === 'string' ? raw.groupHeadPhone : '',
      groupHeadWhatsapp: typeof raw.groupHeadWhatsapp === 'string' ? raw.groupHeadWhatsapp : '',
      groupCode: typeof raw.groupCode === 'string' ? raw.groupCode : '',
      bookingReference: typeof raw.bookingReference === 'string' ? raw.bookingReference : '',
      adults: Number(raw.adults) || 0,
      children: Number(raw.children) || 0,
      infants: Number(raw.infants) || 0,
      totalPilgrims: Number(raw.totalPilgrims) || 0,
      arrivalDate: String(raw.arrivalDate || ''),
      departureDate: String(raw.departureDate || ''),
      totalNights: Number(raw.totalNights) || 0,
      ziyarat: String(raw.ziyarat || ''),
      remarks: typeof raw.remarks === 'string' ? raw.remarks : '',
      urduInstructions:
        typeof raw.urduInstructions === 'string' ? raw.urduInstructions : DEFAULT_URDU_INSTRUCTIONS,
      language: raw.language === 'ur' ? 'ur' : 'en',
      status: (raw.status as PublicVerificationData['status']) || 'Confirmed',
      departureFlight: (raw.departureFlight as PublicVerificationData['departureFlight']) || {
        airlineName: '',
        airport: '',
        sector: '',
        flightNumber: '',
        departureDate: '',
        departureTime: '',
        arrivalDate: '',
        arrivalTime: '',
        pnr: '',
      },
      returnFlight: (raw.returnFlight as PublicVerificationData['returnFlight']) || {
        airlineName: '',
        airport: '',
        sector: '',
        flightNumber: '',
        departureDate: '',
        departureTime: '',
        arrivalDate: '',
        arrivalTime: '',
        pnr: '',
      },
      accommodations: Array.isArray(raw.accommodations)
        ? (raw.accommodations as PublicVerificationData['accommodations'])
        : [],
      transportation: Array.isArray(raw.transportation)
        ? (raw.transportation as PublicVerificationData['transportation'])
        : [],
      pilgrims,
      updatedAt: raw.updatedAt,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Backward-compatible migration & sync for ALL vouchers in Firestore.
 * - Reads every booking without excluding documents missing `updatedAt` or `order`.
 * - Safely backfills missing `verificationId` without altering original booking data.
 * - Deduplicates pilgrims in memory and reports counts.
 * - Skips verification records that are already up-to-date and free of legacy PII.
 * - Returns a complete SyncReport with processed, succeeded, skipped, failed, and error details.
 */
export async function syncAllVouchers(
  onProgress?: (done: number, total: number) => void
): Promise<SyncReport> {
  const bookings = await fetchAllBookings();
  const total = bookings.length;
  let succeeded = 0;
  let skipped = 0;
  let failed = 0;
  let backfilledVerificationIds = 0;
  let duplicatesRemoved = 0;
  const errors: SyncErrorItem[] = [];

  for (let i = 0; i < total; i += 1) {
    const rec = bookings[i];
    try {
      const { booking: detail, duplicatesRemoved: dupes } = await fetchBookingDetailWithMeta(rec.id);
      duplicatesRemoved += dupes;

      let verificationId = detail.verificationId;
      let backfilledThisOne = false;
      if (!verificationId || verificationId.length < 16 || !/^[a-zA-Z0-9_-]{16,128}$/.test(verificationId)) {
        verificationId = generateVerificationId();
        // Safe targeted backfill: ONLY updates verificationId without altering any original field
        await updateDoc(doc(db, 'bookings', rec.id), { verificationId });
        backfilledVerificationIds += 1;
        backfilledThisOne = true;
      }

      const counts =
        detail.pilgrims.length > 0
          ? countPilgrimsByAgeGroup(detail.pilgrims)
          : {
              adults: Math.max(0, Math.min(500, Math.round(Number(detail.adults) || 0))),
              children: Math.max(0, Math.min(500, Math.round(Number(detail.children) || 0))),
              infants: Math.max(0, Math.min(500, Math.round(Number(detail.infants) || 0))),
              total: Math.max(
                0,
                Math.min(
                  1500,
                  Math.round(Number(detail.adults) || 0) +
                    Math.round(Number(detail.children) || 0) +
                    Math.round(Number(detail.infants) || 0)
                )
              ),
            };

      const verifyRef = doc(db, 'booking_verification', verificationId);
      const existingVerifySnap = await getDoc(verifyRef);

      if (!backfilledThisOne && existingVerifySnap.exists()) {
        const cur = existingVerifySnap.data() as Record<string, unknown>;
        const curPilgrims = Array.isArray(cur.pilgrims) ? cur.pilgrims : null;
        const expectedPilgrims = detail.pilgrims.slice(0, 500);
        const firstCurPilgrim =
          curPilgrims && curPilgrims.length > 0 && typeof curPilgrims[0] === 'object' && curPilgrims[0] !== null
            ? (curPilgrims[0] as Record<string, unknown>)
            : null;
        const pilgrimsHaveAllFields =
          curPilgrims !== null &&
          (curPilgrims.length === 0 ||
            (firstCurPilgrim !== null &&
              typeof firstCurPilgrim.fatherName === 'string' &&
              typeof firstCurPilgrim.gender === 'string' &&
              typeof firstCurPilgrim.passportExpiryDate === 'string' &&
              typeof firstCurPilgrim.nationality === 'string' &&
              typeof firstCurPilgrim.visaStatus === 'string' &&
              typeof firstCurPilgrim.visaIssueDate === 'string' &&
              typeof firstCurPilgrim.mofaDate === 'string'));
        const expectedAgencyName =
          clampString(detail.agencyName, FIELD_LIMITS.agencyName) || AGENCY_INFO.name;
        const alreadySynced =
          pilgrimsHaveAllFields &&
          curPilgrims !== null &&
          curPilgrims.length === expectedPilgrims.length &&
          cur.bookingId === rec.id &&
          cur.agencyName === expectedAgencyName &&
          cur.voucherNumber === detail.voucherNumber &&
          cur.groupCode === detail.groupCode &&
          cur.bookingReference === detail.bookingReference &&
          cur.groupHeadPhone === (detail.groupHeadPhone || '') &&
          cur.groupHeadWhatsapp === (detail.groupHeadWhatsapp || '') &&
          cur.remarks === (detail.remarks || '') &&
          cur.language === (detail.language || 'en') &&
          typeof cur.urduInstructions === 'string' &&
          Number(cur.totalPilgrims) === counts.total &&
          Number(cur.adults) === counts.adults &&
          Number(cur.children) === counts.children &&
          Number(cur.infants) === counts.infants &&
          cur.status === detail.status &&
          cur.groupHeadName === (detail.groupHeadName || 'Group Head') &&
          Array.isArray(cur.accommodations) &&
          cur.accommodations.length === detail.accommodations.slice(0, 25).length;

        if (alreadySynced) {
          skipped += 1;
          onProgress?.(i + 1, total);
          continue;
        }
      }

      const payload = buildPublicVerificationPayload(
        { ...detail, verificationId },
        counts,
        rec.id
      );
      await setDoc(verifyRef, payload);
      succeeded += 1;
    } catch (error) {
      failed += 1;
      errors.push({
        bookingId: rec.id,
        voucherNumber: rec.voucherNumber || '—',
        reason: error instanceof Error ? error.message : String(error),
      });
    } finally {
      onProgress?.(i + 1, total);
    }
  }

  return {
    processed: total,
    succeeded,
    skipped,
    failed,
    backfilledVerificationIds,
    duplicatesRemoved,
    errors,
    completedAt: new Date().toISOString(),
  };
}

export async function logVerificationAccess(params: {
  verificationId: string;
  bookingId: string;
  voucherNumber: string;
  groupHeadName: string;
  action: VerificationAccessAction;
  user: User;
  role: StaffRole;
  passengerCount: number;
}): Promise<void> {
  const logId = generateSafeId('log');
  try {
    await setDoc(doc(db, 'verification_access_logs', logId), {
      verificationId: clampString(params.verificationId, 128),
      bookingId: clampString(params.bookingId, 128),
      voucherNumber: clampString(params.voucherNumber, 32) || 'UNKNOWN',
      groupHeadName: clampString(params.groupHeadName, 160),
      action: params.action,
      staffUid: params.user.uid,
      staffEmail: clampString(params.user.email || '', 200),
      staffRole: params.role,
      passengerCount: Math.max(0, Math.min(1500, Math.round(params.passengerCount || 0))),
      accessedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Could not record verification access log:', err);
  }
}

export async function fetchVerificationAccessLogs(maxRows = 200): Promise<VerificationAccessLog[]> {
  const path = 'verification_access_logs';
  try {
    const snap = await getDocs(query(collection(db, path), limit(maxRows)));
    const logs: VerificationAccessLog[] = snap.docs.map((d) => {
      const raw = d.data() as Partial<VerificationAccessLog>;
      return {
        id: d.id,
        verificationId: raw.verificationId || '',
        bookingId: raw.bookingId || '',
        voucherNumber: raw.voucherNumber || '',
        groupHeadName: raw.groupHeadName || '',
        action: raw.action || 'view_full',
        staffUid: raw.staffUid || '',
        staffEmail: raw.staffEmail || '',
        staffRole: raw.staffRole || 'staff',
        passengerCount: Number(raw.passengerCount) || 0,
        accessedAt: raw.accessedAt,
      };
    });
    logs.sort((a, b) => timestampToMs(b.accessedAt) - timestampToMs(a.accessedAt));
    return logs;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

const SAMPLE_PILGRIMS: Array<Omit<PilgrimEntry, 'id' | 'order'>> = [
  { pilgrimName: 'Muhammad Tariq Khattak', passportNumber: 'AB4829103', dateOfBirth: '1978-04-12', ageGroup: 'Adult', childWithoutBed: false, visaNumber: 'E602914820', visaIssueDate: '2026-12-08', groupCode: 'YB-UMR-DEC01', mofaDate: '2026-12-06' },
  { pilgrimName: 'Shazia Bibi', passportNumber: 'AB4829104', dateOfBirth: '1983-09-21', ageGroup: 'Adult', childWithoutBed: false, visaNumber: 'E602914821', visaIssueDate: '2026-12-08', groupCode: 'YB-UMR-DEC01', mofaDate: '2026-12-06' },
  { pilgrimName: 'Bilal Ahmad Khan', passportNumber: 'AB4829105', dateOfBirth: '1994-01-15', ageGroup: 'Adult', childWithoutBed: false, visaNumber: 'E602914822', visaIssueDate: '2026-12-08', groupCode: 'YB-UMR-DEC01', mofaDate: '2026-12-06' },
  { pilgrimName: 'Amina Gul', passportNumber: 'AB4829106', dateOfBirth: '1997-06-03', ageGroup: 'Adult', childWithoutBed: false, visaNumber: 'E602914823', visaIssueDate: '2026-12-08', groupCode: 'YB-UMR-DEC01', mofaDate: '2026-12-06' },
  { pilgrimName: 'Zainab Tariq', passportNumber: 'AB4829107', dateOfBirth: '2018-03-19', ageGroup: 'Child', childWithoutBed: true, visaNumber: 'E602914824', visaIssueDate: '2026-12-08', groupCode: 'YB-UMR-DEC01', mofaDate: '2026-12-06' },
  { pilgrimName: 'Usman Tariq', passportNumber: 'AB4829108', dateOfBirth: '2025-07-11', ageGroup: 'Infant', childWithoutBed: true, visaNumber: 'E602914825', visaIssueDate: '2026-12-08', groupCode: 'YB-UMR-DEC01', mofaDate: '2026-12-06' },
  { pilgrimName: 'Haji Fazal Rahman', passportNumber: 'CD1192045', dateOfBirth: '1965-11-02', ageGroup: 'Adult', childWithoutBed: false, visaNumber: 'E602914826', visaIssueDate: '2026-12-08', groupCode: 'YB-UMR-DEC01', mofaDate: '2026-12-06' },
  { pilgrimName: 'Saira Rahman', passportNumber: 'CD1192046', dateOfBirth: '1970-02-28', ageGroup: 'Adult', childWithoutBed: false, visaNumber: 'E602914827', visaIssueDate: '2026-12-08', groupCode: 'YB-UMR-DEC01', mofaDate: '2026-12-06' },
  { pilgrimName: 'Kamran Wazir', passportNumber: 'EF7740192', dateOfBirth: '1989-08-14', ageGroup: 'Adult', childWithoutBed: false, visaNumber: 'E602914828', visaIssueDate: '2026-12-08', groupCode: 'YB-UMR-DEC01', mofaDate: '2026-12-06' },
  { pilgrimName: 'Nadia Wazir', passportNumber: 'EF7740193', dateOfBirth: '1992-12-05', ageGroup: 'Adult', childWithoutBed: false, visaNumber: 'E602914829', visaIssueDate: '2026-12-08', groupCode: 'YB-UMR-DEC01', mofaDate: '2026-12-06' },
  { pilgrimName: 'Hassan Wazir', passportNumber: 'EF7740194', dateOfBirth: '2019-05-23', ageGroup: 'Child', childWithoutBed: false, visaNumber: 'E602914830', visaIssueDate: '2026-12-08', groupCode: 'YB-UMR-DEC01', mofaDate: '2026-12-06' },
  { pilgrimName: 'Ibrahim Wazir', passportNumber: 'EF7740195', dateOfBirth: '2021-10-10', ageGroup: 'Child', childWithoutBed: true, visaNumber: 'E602914831', visaIssueDate: '2026-12-08', groupCode: 'YB-UMR-DEC01', mofaDate: '2026-12-06' },
];

export async function ensureSampleBookingSeeded(ownerUid: string): Promise<void> {
  try {
    const counterRef = doc(db, COUNTERS_PATH);
    const snap = await getDoc(counterRef);
    if (snap.exists() && snap.data().seededSample) {
      return;
    }
    const year = new Date().getFullYear();
    const sampleForm: BookingFormState = {
      voucherNumber: formatVoucherNumber(year, 1),
      creationDate: `${year}-12-18`,
      groupCode: 'YB-UMR-DEC01',
      bookingReference: 'REF-SV723-BANNU',
      verificationId: generateVerificationId(),
      adults: 8,
      children: 3,
      infants: 1,
      totalPilgrims: 12,
      arrivalDate: `${year + 1}-01-05`,
      departureDate: `${year + 1}-01-19`,
      totalNights: 14,
      ziyarat: 'Included (Makkah & Madinah)',
      groupHeadName: 'Muhammad Tariq Khattak',
      groupHeadPhone: '+92 333 9841205',
      groupHeadWhatsapp: '+92 333 9841205',
      remarks:
        'Please report at Islamabad International Airport 4 hours before scheduled departure. Zamzam 5L bottles included upon return subject to airline allowance. For Makkah/Madinah coordination contact Managing Director Nadeem Khan on +966 51 014 0334.',
      urduInstructions: DEFAULT_URDU_INSTRUCTIONS,
      status: 'Confirmed',
      language: 'en',
      departureFlight: {
        id: 'departure',
        direction: 'departure',
        airlineName: 'Saudia Airlines',
        airport: 'Islamabad Intl (ISB)',
        sector: 'ISB → JED',
        flightNumber: 'SV 723',
        departureDate: `${year + 1}-01-05`,
        departureTime: '02:35',
        arrivalDate: `${year + 1}-01-05`,
        arrivalTime: '06:20',
        pnr: 'YB8K4P',
      },
      returnFlight: {
        id: 'return',
        direction: 'return',
        airlineName: 'Saudia Airlines',
        airport: 'King Abdulaziz Intl (JED)',
        sector: 'JED → ISB',
        flightNumber: 'SV 722',
        departureDate: `${year + 1}-01-19`,
        departureTime: '17:50',
        arrivalDate: `${year + 1}-01-20`,
        arrivalTime: '00:45',
        pnr: 'YB8K4P',
      },
      accommodations: [
        {
          id: generateSafeId('acc'),
          order: 0,
          packageName: 'Economy Plus 14N',
          city: 'Makkah',
          hotelName: 'Voco Makkah (Shuttle Service 24/7)',
          checkInDate: `${year + 1}-01-05`,
          checkOutDate: `${year + 1}-01-12`,
          nights: 7,
          roomType: 'Quad Sharing',
        },
        {
          id: generateSafeId('acc'),
          order: 1,
          packageName: 'Economy Plus 14N',
          city: 'Madinah',
          hotelName: 'Emaar Royal Hotel Al Madinah',
          checkInDate: `${year + 1}-01-12`,
          checkOutDate: `${year + 1}-01-19`,
          nights: 7,
          roomType: 'Quad Sharing',
        },
      ],
      transportation: [
        {
          id: generateSafeId('trn'),
          order: 0,
          transporter: 'Al-Haramain Express Ground Fleet',
          route: 'Jeddah Airport → Makkah Hotel → Madinah Hotel',
          transportType: 'Air-Conditioned Coach (45 Seater)',
        },
        {
          id: generateSafeId('trn'),
          order: 1,
          transporter: 'Al-Haramain Express Ground Fleet',
          route: 'Madinah Hotel → Jeddah Airport + Holy Ziyarat',
          transportType: 'Air-Conditioned Coach (45 Seater)',
        },
      ],
      pilgrims: SAMPLE_PILGRIMS.map((p, idx) => ({
        ...p,
        id: generateSafeId('pil'),
        order: idx,
      })),
    };
    await saveBooking(sampleForm, ownerUid);
  } catch (error) {
    console.warn('Sample booking seed check skipped:', error);
  }
}
