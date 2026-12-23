import { AppLanguage, BookingFormState, BookingStatus, HotelCity, PilgrimEntry } from '../types/booking';
import { AGENCY_INFO, DEFAULT_URDU_INSTRUCTIONS, FIELD_LIMITS } from '../constants/agency';

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatVoucherNumber(year: number, seq: number): string {
  return `YB-${year}-${String(seq).padStart(4, '0')}`;
}

export function generateSafeId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  }
  const rand = Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function generateVerificationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(18);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `ybv_${hex}`;
  }
  return `ybv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
}

export function calculateNights(startDate: string, endDate: string): number {
  if (!startDate || !endDate) return 0;
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  const diff = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  return diff > 0 && diff <= 365 ? diff : 0;
}

export function clampString(val: unknown, maxLen: number): string {
  if (val === null || val === undefined) return '';
  return String(val).trim().slice(0, maxLen);
}

export function maskIdentifier(raw: string | null | undefined): string {
  const value = (raw || '').trim();
  if (!value) return '';
  if (value.length >= 7) {
    return `${value.slice(0, 2)}••••${value.slice(-3)}`;
  }
  if (value.length >= 4) {
    return `${value.slice(0, 1)}•••${value.slice(-1)}`;
  }
  if (value.length === 3) {
    return `${value[0]}•${value[2]}`;
  }
  return '••';
}

export function calculateAgeFromDob(dob: string | null | undefined): number | null {
  if (!dob) return null;
  const clean = dob.trim();
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(clean);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const monthDiff = now.getMonth() - d.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < d.getDate())) {
    age -= 1;
  }
  if (age < 0 || age > 130) return null;
  return age;
}

export function dedupePilgrims(pilgrims: PilgrimEntry[]): {
  list: PilgrimEntry[];
  duplicatesRemoved: number;
} {
  const seen = new Set<string>();
  const list: PilgrimEntry[] = [];
  let duplicatesRemoved = 0;

  for (const p of pilgrims) {
    const nameKey = (p.pilgrimName || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const passportKey = (p.passportNumber || '').trim().toUpperCase().replace(/\s+/g, '');
    const dobKey = (p.dateOfBirth || '').trim();
    const key = passportKey
      ? `pp:${passportKey}`
      : nameKey
        ? `nd:${nameKey}|${dobKey}`
        : `id:${p.id}`;

    if (seen.has(key)) {
      duplicatesRemoved += 1;
      continue;
    }
    seen.add(key);
    list.push({
      ...p,
      order: list.length,
    });
  }

  return { list, duplicatesRemoved };
}

export function countPilgrimsByAgeGroup(pilgrims: PilgrimEntry[]): {
  adults: number;
  children: number;
  infants: number;
  total: number;
} {
  let adults = 0;
  let children = 0;
  let infants = 0;
  for (const p of pilgrims) {
    if (p.ageGroup === 'Adult') adults += 1;
    else if (p.ageGroup === 'Child') children += 1;
    else if (p.ageGroup === 'Infant') infants += 1;
  }
  return {
    adults,
    children,
    infants,
    total: adults + children + infants,
  };
}

export function createEmptyBookingForm(language: AppLanguage = 'en', nextVoucherNumber = 'YB-2026-0001'): BookingFormState {
  const today = todayIsoDate();
  return {
    agencyName: AGENCY_INFO.name,
    voucherNumber: nextVoucherNumber,
    creationDate: today,
    groupCode: '',
    bookingReference: '',
    verificationId: generateVerificationId(),
    adults: 0,
    children: 0,
    infants: 0,
    totalPilgrims: 0,
    arrivalDate: '',
    departureDate: '',
    totalNights: 0,
    ziyarat: 'Included (Makkah & Madinah)',
    groupHeadName: '',
    groupHeadPhone: '',
    groupHeadWhatsapp: '',
    remarks: '',
    urduInstructions: DEFAULT_URDU_INSTRUCTIONS,
    status: 'Confirmed',
    language,
    departureFlight: {
      id: 'departure',
      direction: 'departure',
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
    returnFlight: {
      id: 'return',
      direction: 'return',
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
    accommodations: [
      {
        id: generateSafeId('acc'),
        order: 0,
        packageName: 'Economy Umrah',
        city: 'Makkah',
        hotelName: '',
        checkInDate: '',
        checkOutDate: '',
        nights: 0,
        roomType: 'Quad',
      },
      {
        id: generateSafeId('acc'),
        order: 1,
        packageName: 'Economy Umrah',
        city: 'Madinah',
        hotelName: '',
        checkInDate: '',
        checkOutDate: '',
        nights: 0,
        roomType: 'Quad',
      },
      {
        id: generateSafeId('acc'),
        order: 2,
        packageName: 'Economy Umrah',
        city: 'Makkah',
        hotelName: '',
        checkInDate: '',
        checkOutDate: '',
        nights: 0,
        roomType: 'Quad',
      },
    ],
    transportation: [
      {
        id: generateSafeId('trn'),
        order: 0,
        transporter: '',
        route: 'Jeddah Airport → Makkah → Madinah → Jeddah Airport',
        transportType: 'Air-Conditioned Bus',
      },
    ],
    pilgrims: [],
  };
}

export function buildVerifyUrl(verificationId: string): string {
  return `${AGENCY_INFO.publicAppUrl}/verify/${encodeURIComponent(verificationId)}`;
}

export function extractVerificationIdFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  const pathname = window.location.pathname;
  const pathMatch = pathname.match(/^\/verify\/([a-zA-Z0-9_-]{16,128})\/?$/);
  if (pathMatch) return pathMatch[1];
  const hashMatch = window.location.hash.match(/^#\/?verify\/([a-zA-Z0-9_-]{16,128})\/?$/);
  if (hashMatch) return hashMatch[1];
  const params = new URLSearchParams(window.location.search);
  const queryId = params.get('verify');
  if (queryId && /^[a-zA-Z0-9_-]{16,128}$/.test(queryId)) return queryId;
  return null;
}

export function formatDisplayDate(isoDate: string): string {
  if (!isoDate) return '—';
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export interface ValidationIssue {
  field: string;
  message: string;
}

export function validateBookingForm(form: BookingFormState, lang: AppLanguage): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if ((form.agencyName || '').length > FIELD_LIMITS.agencyName) {
    issues.push({
      field: 'agencyName',
      message: lang === 'ur' ? 'ایجنسی کا نام 120 حروف سے کم ہونا چاہیے' : 'Agency Name must be under 120 characters.',
    });
  }
  if (!form.groupHeadName.trim()) {
    issues.push({
      field: 'groupHeadName',
      message: lang === 'ur' ? 'گروپ ہیڈ کا نام ضروری ہے' : 'Group Head Name is required.',
    });
  }
  if (!/^YB-[0-9]{4}-[0-9]{4,6}$/.test(form.voucherNumber)) {
    issues.push({
      field: 'voucherNumber',
      message: lang === 'ur' ? 'واؤچر نمبر فارمیٹ غلط ہے (YB-YYYY-0001)' : 'Voucher Number must match YB-YYYY-0001.',
    });
  }
  if (form.remarks.length > FIELD_LIMITS.remarks) {
    issues.push({
      field: 'remarks',
      message: lang === 'ur' ? 'ریمارکس 3000 حروف سے کم ہونے چاہئیں' : 'Remarks must be under 3000 characters.',
    });
  }
  if ((form.urduInstructions || '').length > FIELD_LIMITS.urduInstructions) {
    issues.push({
      field: 'urduInstructions',
      message: lang === 'ur' ? 'ضروری ہدایات 4000 حروف سے کم ہونی چاہئیں' : 'Urdu instructions must be under 4000 characters.',
    });
  }
  if (form.pilgrims.length > 500) {
    issues.push({
      field: 'pilgrims',
      message: lang === 'ur' ? 'زیادہ سے زیادہ 500 معتمرین کی اجازت ہے' : 'Maximum 500 pilgrims per voucher.',
    });
  }
  form.pilgrims.forEach((p, idx) => {
    if (!p.pilgrimName.trim()) {
      issues.push({
        field: `pilgrim_${idx}`,
        message:
          lang === 'ur'
            ? `قطار ${idx + 1}: معتمر کا نام ضروری ہے`
            : `Pilgrim row ${idx + 1}: Name is required.`,
      });
    }
  });
  return issues;
}

export function statusColorClasses(status: BookingStatus): string {
  switch (status) {
    case 'Confirmed':
      return 'text-emerald-700 font-semibold';
    case 'Pending':
      return 'text-amber-700 font-semibold';
    case 'Cancelled':
      return 'text-red-700 font-semibold';
    default:
      return 'text-slate-700 font-medium';
  }
}

export function statusLabel(status: BookingStatus, lang: AppLanguage): string {
  if (lang === 'ur') {
    if (status === 'Confirmed') return 'تصدیق شدہ';
    if (status === 'Pending') return 'زیر التواء';
    return 'منسوخ';
  }
  return status;
}

export function formatHotelRouteSummary(accommodations: Array<{ city: HotelCity }>): string {
  if (accommodations.length === 0) return '';
  return accommodations.map((a) => a.city).join(' → ');
}

export function getHotelStayLabel(
  accommodations: Array<{ city: HotelCity }>,
  index: number,
  lang: AppLanguage
): string {
  const city = accommodations[index]?.city;
  if (!city) return '';
  const totalForCity = accommodations.filter((a) => a.city === city).length;
  if (totalForCity <= 1) {
    return lang === 'ur' ? (city === 'Makkah' ? 'مکہ مکرمہ' : 'مدینہ منورہ') : city;
  }
  const occurrence = accommodations.slice(0, index + 1).filter((a) => a.city === city).length;
  if (lang === 'ur') {
    const cityUr = city === 'Makkah' ? 'مکہ مکرمہ' : 'مدینہ منورہ';
    return `${cityUr} (${occurrence})`;
  }
  return `${city} (${occurrence === 1 ? '1st Stay' : occurrence === 2 ? '2nd Stay' : `Stay ${occurrence}`})`;
}
