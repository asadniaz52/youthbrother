import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { AGENCY_INFO, DEFAULT_URDU_INSTRUCTIONS, FIELD_LIMITS } from '../constants/agency';
import {
  AccommodationEntry,
  BookingFormState,
  BookingRecord,
  FlightData,
  PilgrimEntry,
  PublicVerificationData,
  TransportationEntry,
} from '../types/booking';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  calculateNights,
  clampString,
  countPilgrimsByAgeGroup,
  formatVoucherNumber,
  generateSafeId,
  generateVerificationId,
  maskIdentifier,
} from './utils';

const COUNTERS_PATH = 'app_meta/counters';

function sanitizeFlight(flight: FlightData, direction: 'departure' | 'return') {
  return {
    direction,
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

function sanitizeFlightSummary(flight: FlightData) {
  return {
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

function buildPublicVerificationPayload(form: BookingFormState, counts: { adults: number; children: number; infants: number; total: number }) {
  const nights = calculateNights(form.arrivalDate, form.departureDate) || Math.max(0, Math.min(365, Number(form.totalNights) || 0));
  const fallbackGroupCode = clampString(form.groupCode, FIELD_LIMITS.groupCode);
  const pilgrims = form.pilgrims
    .slice(0, 500)
    .map((p, idx) => ({
      order: idx,
      pilgrimName: clampString(p.pilgrimName, FIELD_LIMITS.pilgrimName),
      passportMasked: clampString(maskIdentifier(p.passportNumber), FIELD_LIMITS.passportNumber),
      visaMasked: clampString(maskIdentifier(p.visaNumber), FIELD_LIMITS.visaNumber),
      ageGroup: p.ageGroup === 'Child' || p.ageGroup === 'Infant' ? p.ageGroup : ('Adult' as const),
      childWithoutBed: Boolean(p.childWithoutBed),
      groupCode: clampString(p.groupCode || fallbackGroupCode, FIELD_LIMITS.groupCode),
    }))
    .filter((p) => p.pilgrimName.length > 0);

  return {
    voucherNumber: clampString(form.voucherNumber, FIELD_LIMITS.voucherNumber),
    agencyName: AGENCY_INFO.name,
    creationDate: clampString(form.creationDate, FIELD_LIMITS.creationDate),
    groupHeadName: clampString(form.groupHeadName, FIELD_LIMITS.groupHeadName) || 'Group Head',
    groupHeadPhone: clampString(form.groupHeadPhone, FIELD_LIMITS.groupHeadPhone),
    groupCode: fallbackGroupCode,
    bookingReference: clampString(form.bookingReference, FIELD_LIMITS.bookingReference),
    adults: counts.adults,
    children: counts.children,
    infants: counts.infants,
    totalPilgrims: counts.total,
    arrivalDate: clampString(form.arrivalDate, FIELD_LIMITS.arrivalDate),
    departureDate: clampString(form.departureDate, FIELD_LIMITS.departureDate),
    totalNights: nights,
    ziyarat: clampString(form.ziyarat, FIELD_LIMITS.ziyarat),
    status: form.status,
    departureFlight: sanitizeFlightSummary(form.departureFlight),
    returnFlight: sanitizeFlightSummary(form.returnFlight),
    accommodations: form.accommodations.slice(0, 25).map((acc) => ({
      packageName: clampString(acc.packageName, FIELD_LIMITS.packageName),
      city: acc.city === 'Madinah' ? 'Madinah' : 'Makkah',
      hotelName: clampString(acc.hotelName, FIELD_LIMITS.hotelName),
      checkInDate: clampString(acc.checkInDate, FIELD_LIMITS.date),
      checkOutDate: clampString(acc.checkOutDate, FIELD_LIMITS.date),
      nights: calculateNights(acc.checkInDate, acc.checkOutDate) || Math.max(0, Math.min(365, Number(acc.nights) || 0)),
      roomType: clampString(acc.roomType, FIELD_LIMITS.roomType),
    })),
    transportation: form.transportation.slice(0, 25).map((trn) => ({
      transporter: clampString(trn.transporter, FIELD_LIMITS.transporter),
      route: clampString(trn.route, FIELD_LIMITS.route),
      transportType: clampString(trn.transportType, FIELD_LIMITS.transportType),
    })),
    pilgrims,
    updatedAt: serverTimestamp(),
  };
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

export async function fetchAllBookings(): Promise<BookingRecord[]> {
  const path = 'bookings';
  try {
    const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<BookingRecord, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchBookingDetail(bookingId: string): Promise<BookingFormState> {
  const basePath = `bookings/${bookingId}`;
  try {
    const [bookingSnap, flightsSnap, accSnap, trnSnap, pilSnap] = await Promise.all([
      getDoc(doc(db, 'bookings', bookingId)),
      getDocs(query(collection(db, basePath, 'flights'), limit(10))),
      getDocs(query(collection(db, basePath, 'accommodations'), orderBy('order', 'asc'), limit(50))),
      getDocs(query(collection(db, basePath, 'transportation'), orderBy('order', 'asc'), limit(50))),
      getDocs(query(collection(db, basePath, 'pilgrims'), orderBy('order', 'asc'), limit(500))),
    ]);

    if (!bookingSnap.exists()) {
      throw new Error('Booking not found.');
    }

    const b = bookingSnap.data() as Omit<BookingRecord, 'id'>;
    const flights = flightsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FlightData, 'id'>) }));
    const dep = flights.find((f) => f.direction === 'departure') ?? {
      id: 'departure',
      direction: 'departure' as const,
      airport: '',
      sector: '',
      flightNumber: '',
      departureDate: '',
      departureTime: '',
      arrivalDate: '',
      arrivalTime: '',
      pnr: '',
    };
    const ret = flights.find((f) => f.direction === 'return') ?? {
      id: 'return',
      direction: 'return' as const,
      airport: '',
      sector: '',
      flightNumber: '',
      departureDate: '',
      departureTime: '',
      arrivalDate: '',
      arrivalTime: '',
      pnr: '',
    };

    const accommodations: AccommodationEntry[] = accSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AccommodationEntry, 'id'>),
    }));
    const transportation: TransportationEntry[] = trnSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<TransportationEntry, 'id'>),
    }));
    const pilgrims: PilgrimEntry[] = pilSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<PilgrimEntry, 'id'>),
    }));

    return {
      id: bookingSnap.id,
      voucherNumber: b.voucherNumber,
      creationDate: b.creationDate,
      groupCode: b.groupCode,
      bookingReference: b.bookingReference,
      verificationId: b.verificationId,
      adults: b.adults,
      children: b.children,
      infants: b.infants,
      totalPilgrims: b.totalPilgrims,
      arrivalDate: b.arrivalDate,
      departureDate: b.departureDate,
      totalNights: b.totalNights,
      ziyarat: b.ziyarat,
      groupHeadName: b.groupHeadName,
      groupHeadPhone: b.groupHeadPhone,
      remarks: b.remarks,
      urduInstructions:
        typeof b.urduInstructions === 'string' && b.urduInstructions.trim().length > 0
          ? b.urduInstructions
          : DEFAULT_URDU_INSTRUCTIONS,
      status: b.status,
      language: b.language,
      departureFlight: dep,
      returnFlight: ret,
      accommodations,
      transportation,
      pilgrims,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, basePath);
  }
}

export async function saveBooking(form: BookingFormState, ownerUid: string): Promise<BookingFormState> {
  const isNew = !form.id;
  const bookingId = form.id || generateSafeId('bk');
  const verificationId = form.verificationId && form.verificationId.length >= 16 ? form.verificationId : generateVerificationId();
  const basePath = `bookings/${bookingId}`;

  const computedCounts =
    form.pilgrims.length > 0
      ? countPilgrimsByAgeGroup(form.pilgrims)
      : {
          adults: Math.max(0, Math.min(500, Math.round(Number(form.adults) || 0))),
          children: Math.max(0, Math.min(500, Math.round(Number(form.children) || 0))),
          infants: Math.max(0, Math.min(500, Math.round(Number(form.infants) || 0))),
          total:
            Math.max(0, Math.min(500, Math.round(Number(form.adults) || 0))) +
            Math.max(0, Math.min(500, Math.round(Number(form.children) || 0))) +
            Math.max(0, Math.min(500, Math.round(Number(form.infants) || 0))),
        };

  const totalNights = calculateNights(form.arrivalDate, form.departureDate) || Math.max(0, Math.min(365, Math.round(Number(form.totalNights) || 0)));

  let voucherNumber = clampString(form.voucherNumber, FIELD_LIMITS.voucherNumber);
  const currentYear = new Date().getFullYear();

  try {
    let existingOwnerUid = ownerUid;
    let existingCreatedAt: unknown = serverTimestamp();
    let oldAccIds: string[] = [];
    let oldTrnIds: string[] = [];
    let oldPilIds: string[] = [];
    let nextCounterSeq = 1;
    let seededSample = true;

    if (isNew) {
      const counterSnap = await getDoc(doc(db, COUNTERS_PATH));
      if (counterSnap.exists()) {
        const cData = counterSnap.data();
        nextCounterSeq = cData.year === currentYear ? Number(cData.lastSequence || 0) + 1 : 1;
        seededSample = Boolean(cData.seededSample);
      }
      if (!/^YB-[0-9]{4}-[0-9]{4,6}$/.test(voucherNumber)) {
        voucherNumber = formatVoucherNumber(currentYear, nextCounterSeq);
      } else {
        const match = voucherNumber.match(/^YB-([0-9]{4})-([0-9]{4,6})$/);
        if (match && Number(match[1]) === currentYear) {
          nextCounterSeq = Math.max(nextCounterSeq, Number(match[2]));
        }
      }
    } else {
      const [existingDoc, existingAcc, existingTrn, existingPil] = await Promise.all([
        getDoc(doc(db, 'bookings', bookingId)),
        getDocs(query(collection(db, basePath, 'accommodations'), limit(50))),
        getDocs(query(collection(db, basePath, 'transportation'), limit(50))),
        getDocs(query(collection(db, basePath, 'pilgrims'), limit(500))),
      ]);
      if (existingDoc.exists()) {
        const data = existingDoc.data();
        existingOwnerUid = data.ownerUid || ownerUid;
        existingCreatedAt = data.createdAt || serverTimestamp();
      }
      oldAccIds = existingAcc.docs.map((d) => d.id);
      oldTrnIds = existingTrn.docs.map((d) => d.id);
      oldPilIds = existingPil.docs.map((d) => d.id);
    }

    const bookingPayload = {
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
      remarks: clampString(form.remarks, FIELD_LIMITS.remarks),
      urduInstructions: clampString(
        form.urduInstructions !== undefined ? form.urduInstructions : DEFAULT_URDU_INSTRUCTIONS,
        FIELD_LIMITS.urduInstructions
      ),
      status: form.status,
      language: form.language,
      pilgrimCount: form.pilgrims.length,
      accommodationCount: form.accommodations.length,
      transportCount: form.transportation.length,
      ownerUid: existingOwnerUid,
      createdAt: existingCreatedAt,
      updatedAt: serverTimestamp(),
    };

    const updatedForm: BookingFormState = {
      ...form,
      id: bookingId,
      voucherNumber,
      verificationId,
      adults: computedCounts.adults,
      children: computedCounts.children,
      infants: computedCounts.infants,
      totalPilgrims: computedCounts.total,
      totalNights,
      accommodations: form.accommodations.map((acc, idx) => ({
        ...acc,
        id: acc.id || generateSafeId('acc'),
        order: idx,
        nights: calculateNights(acc.checkInDate, acc.checkOutDate) || Math.max(0, Number(acc.nights) || 0),
      })),
      transportation: form.transportation.map((trn, idx) => ({
        ...trn,
        id: trn.id || generateSafeId('trn'),
        order: idx,
      })),
      pilgrims: form.pilgrims.map((p, idx) => ({
        ...p,
        id: p.id || generateSafeId('pil'),
        order: idx,
      })),
    };

    // Build queued operations so large 500-pilgrim groups cleanly respect Firestore 500-op batch limit
    type BatchOp = (batch: ReturnType<typeof writeBatch>) => void;
    const ops: BatchOp[] = [];

    ops.push((b) => b.set(doc(db, 'bookings', bookingId), bookingPayload));
    if (isNew) {
      ops.push((b) =>
        b.set(doc(db, COUNTERS_PATH), {
          year: currentYear,
          lastSequence: nextCounterSeq,
          seededSample,
          updatedAt: serverTimestamp(),
        })
      );
    }

    ops.push((b) => b.set(doc(db, basePath, 'flights', 'departure'), sanitizeFlight(updatedForm.departureFlight, 'departure')));
    ops.push((b) => b.set(doc(db, basePath, 'flights', 'return'), sanitizeFlight(updatedForm.returnFlight, 'return')));

    const verificationPayload = buildPublicVerificationPayload(updatedForm, computedCounts);
    ops.push((b) => b.set(doc(db, 'booking_verification', verificationId), verificationPayload));

    const newAccSet = new Set(updatedForm.accommodations.map((a) => a.id));
    oldAccIds.filter((id) => !newAccSet.has(id)).forEach((id) => ops.push((b) => b.delete(doc(db, basePath, 'accommodations', id))));
    updatedForm.accommodations.forEach((acc, idx) => {
      ops.push((b) =>
        b.set(doc(db, basePath, 'accommodations', acc.id), {
          order: idx,
          packageName: clampString(acc.packageName, FIELD_LIMITS.packageName),
          city: acc.city === 'Madinah' ? 'Madinah' : 'Makkah',
          hotelName: clampString(acc.hotelName, FIELD_LIMITS.hotelName),
          checkInDate: clampString(acc.checkInDate, FIELD_LIMITS.date),
          checkOutDate: clampString(acc.checkOutDate, FIELD_LIMITS.date),
          nights: acc.nights,
          roomType: clampString(acc.roomType, FIELD_LIMITS.roomType),
        })
      );
    });

    const newTrnSet = new Set(updatedForm.transportation.map((t) => t.id));
    oldTrnIds.filter((id) => !newTrnSet.has(id)).forEach((id) => ops.push((b) => b.delete(doc(db, basePath, 'transportation', id))));
    updatedForm.transportation.forEach((trn, idx) => {
      ops.push((b) =>
        b.set(doc(db, basePath, 'transportation', trn.id), {
          order: idx,
          transporter: clampString(trn.transporter, FIELD_LIMITS.transporter),
          route: clampString(trn.route, FIELD_LIMITS.route),
          transportType: clampString(trn.transportType, FIELD_LIMITS.transportType),
        })
      );
    });

    const newPilSet = new Set(updatedForm.pilgrims.map((p) => p.id));
    oldPilIds.filter((id) => !newPilSet.has(id)).forEach((id) => ops.push((b) => b.delete(doc(db, basePath, 'pilgrims', id))));
    updatedForm.pilgrims.forEach((p, idx) => {
      ops.push((b) =>
        b.set(doc(db, basePath, 'pilgrims', p.id), {
          order: idx,
          pilgrimName: clampString(p.pilgrimName, FIELD_LIMITS.pilgrimName),
          passportNumber: clampString(p.passportNumber, FIELD_LIMITS.passportNumber),
          dateOfBirth: clampString(p.dateOfBirth, FIELD_LIMITS.date),
          ageGroup: p.ageGroup === 'Child' || p.ageGroup === 'Infant' ? p.ageGroup : 'Adult',
          childWithoutBed: Boolean(p.childWithoutBed),
          visaNumber: clampString(p.visaNumber, FIELD_LIMITS.visaNumber),
          visaIssueDate: clampString(p.visaIssueDate, FIELD_LIMITS.date),
          groupCode: clampString(p.groupCode || updatedForm.groupCode, FIELD_LIMITS.groupCode),
          mofaDate: clampString(p.mofaDate, FIELD_LIMITS.date),
        })
      );
    });

    const CHUNK_SIZE = 400;
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      ops.slice(i, i + CHUNK_SIZE).forEach((fn) => fn(batch));
      await batch.commit();
    }

    return updatedForm;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, basePath);
  }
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
    return snap.data() as PublicVerificationData;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function syncAllBookingVerifications(
  bookings: BookingRecord[],
  onProgress?: (done: number, total: number) => void
): Promise<{ synced: number; failed: number }> {
  let synced = 0;
  let failed = 0;
  const total = bookings.length;

  for (let i = 0; i < total; i += 1) {
    const rec = bookings[i];
    try {
      const detail = await fetchBookingDetail(rec.id);
      if (!detail.verificationId || detail.verificationId.length < 16) {
        failed += 1;
      } else {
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
        const payload = buildPublicVerificationPayload(detail, counts);
        await setDoc(doc(db, 'booking_verification', detail.verificationId), payload);
        synced += 1;
      }
    } catch (error) {
      console.error(`Failed to sync verification for ${rec.voucherNumber}:`, error);
      failed += 1;
    } finally {
      onProgress?.(i + 1, total);
    }
  }

  return { synced, failed };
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
      remarks:
        'Please report at Islamabad International Airport 4 hours before scheduled departure. Zamzam 5L bottles included upon return subject to airline allowance. For Makkah/Madinah coordination contact Managing Director Nadeem Khan on +966 51 014 0334.',
      urduInstructions: DEFAULT_URDU_INSTRUCTIONS,
      status: 'Confirmed',
      language: 'en',
      departureFlight: {
        id: 'departure',
        direction: 'departure',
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
    // Non-fatal if counter already exists or concurrent seed occurred
    console.warn('Sample booking seed check skipped:', error);
  }
}
