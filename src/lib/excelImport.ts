import * as XLSX from 'xlsx';
import { AgeGroup, PassengerGender, PilgrimEntry } from '../types/booking';
import { clampString, generateSafeId } from './utils';
import { FIELD_LIMITS } from '../constants/agency';

function normalizeHeader(header: string): string {
  return header
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

function parseExcelDate(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '';
  if (typeof raw === 'number' && raw > 1000 && raw < 100000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed) {
      return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  const d = new Date(str);
  if (!Number.isNaN(d.getTime())) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  return str.slice(0, FIELD_LIMITS.date);
}

function normalizeAgeGroup(raw: unknown): AgeGroup {
  const s = String(raw ?? '').toLowerCase().trim();
  if (s.includes('inf') || s === 'i') return 'Infant';
  if (s.includes('chd') || s.includes('child') || s === 'c' || s === 'cwb' || s === 'cnb') return 'Child';
  return 'Adult';
}

function normalizeGender(raw: unknown): PassengerGender {
  const s = String(raw ?? '').toLowerCase().trim();
  if (s === 'm' || s === 'male' || s.startsWith('mal')) return 'Male';
  if (s === 'f' || s === 'female' || s.startsWith('fem')) return 'Female';
  if (s === 'o' || s === 'other') return 'Other';
  return '';
}

function normalizeBool(raw: unknown): boolean {
  const s = String(raw ?? '').toLowerCase().trim();
  return s === 'yes' || s === 'y' || s === 'true' || s === '1' || s === 'cnb' || s.includes('without');
}

function findField(row: Record<string, unknown>, aliases: string[]): unknown {
  const normalizedKeys = Object.keys(row).map((k) => ({ raw: k, norm: normalizeHeader(k) }));
  for (const alias of aliases) {
    const match = normalizedKeys.find((k) => k.norm === alias || k.norm.includes(alias));
    if (match && row[match.raw] !== undefined && row[match.raw] !== '') {
      return row[match.raw];
    }
  }
  return '';
}

export async function parsePilgrimsExcel(file: File, defaultGroupCode = ''): Promise<PilgrimEntry[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('The uploaded workbook contains no sheets.');
  }
  const worksheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '' });

  const parsed: PilgrimEntry[] = [];
  rows.forEach((row) => {
    const name = clampString(
      findField(row, ['pilgrimname', 'mutamername', 'fullname', 'name', 'passengername', 'paxname']),
      FIELD_LIMITS.pilgrimName
    );
    if (!name) return;

    const ageRaw = findField(row, ['agegroup', 'paxtype', 'type', 'category', 'age']);
    const cnbRaw = findField(row, ['childwithoutbed', 'withoutbed', 'bedstatus', 'cnb', 'nobed']);

    parsed.push({
      id: generateSafeId('pil'),
      order: parsed.length,
      pilgrimName: name,
      fatherName: clampString(
        findField(row, ['fathername', 'fathersname', 'fname', 'guardian', 'husbandname']),
        FIELD_LIMITS.fatherName
      ),
      gender: normalizeGender(findField(row, ['gender', 'sex'])),
      passportNumber: clampString(
        findField(row, ['passportnumber', 'passportno', 'passport', 'ppno']),
        FIELD_LIMITS.passportNumber
      ).toUpperCase(),
      passportExpiryDate: parseExcelDate(
        findField(row, ['passportexpirydate', 'passportexpiry', 'expirydate', 'ppexpiry', 'doe'])
      ),
      nationality: clampString(
        findField(row, ['nationality', 'country', 'citizen']),
        FIELD_LIMITS.nationality
      ),
      dateOfBirth: parseExcelDate(findField(row, ['dateofbirth', 'dob', 'birthdate'])),
      ageGroup: normalizeAgeGroup(ageRaw),
      childWithoutBed: normalizeBool(cnbRaw) || String(ageRaw ?? '').toLowerCase().includes('cnb'),
      visaNumber: clampString(
        findField(row, ['visanumber', 'visano', 'visa']),
        FIELD_LIMITS.visaNumber
      ),
      visaStatus: clampString(
        findField(row, ['visastatus', 'vstatus']),
        FIELD_LIMITS.visaStatus
      ),
      visaIssueDate: parseExcelDate(findField(row, ['visaissuedate', 'visaissue', 'issuedate'])),
      groupCode: clampString(
        findField(row, ['groupcode', 'group', 'gcode']) || defaultGroupCode,
        FIELD_LIMITS.groupCode
      ),
      mofaDate: parseExcelDate(findField(row, ['mofadate', 'mofa'])),
    });
  });

  if (parsed.length === 0) {
    throw new Error('No pilgrim rows found. Please check that the column header includes "Pilgrim Name".');
  }
  return parsed.slice(0, 500);
}

export function downloadPilgrimTemplate(defaultGroupCode = 'YB-UMR-2026'): void {
  const sampleRows = [
    {
      'Pilgrim Name': 'Muhammad Ali Khan',
      'Father Name': 'Tariq Khan',
      Gender: 'Male',
      'Passport Number': 'AB1234567',
      'Passport Expiry Date': '2032-05-14',
      Nationality: 'Pakistani',
      'Date of Birth': '1985-06-15',
      'Age Group': 'Adult',
      'Child Without Bed': 'No',
      'Visa Number': 'E601234567',
      'Visa Status': 'Issued',
      'Visa Issue Date': '2026-12-01',
      'Group Code': defaultGroupCode,
      'MOFA Date': '2026-11-29',
    },
    {
      'Pilgrim Name': 'Ayesha Ali',
      'Father Name': 'Muhammad Ali Khan',
      Gender: 'Female',
      'Passport Number': 'AB1234568',
      'Passport Expiry Date': '2031-03-19',
      Nationality: 'Pakistani',
      'Date of Birth': '2018-04-20',
      'Age Group': 'Child',
      'Child Without Bed': 'Yes',
      'Visa Number': 'E601234568',
      'Visa Status': 'Issued',
      'Visa Issue Date': '2026-12-01',
      'Group Code': defaultGroupCode,
      'MOFA Date': '2026-11-29',
    },
  ];
  const sheet = XLSX.utils.json_to_sheet(sampleRows);
  sheet['!cols'] = [
    { wch: 24 },
    { wch: 20 },
    { wch: 10 },
    { wch: 16 },
    { wch: 18 },
    { wch: 14 },
    { wch: 14 },
    { wch: 12 },
    { wch: 18 },
    { wch: 16 },
    { wch: 14 },
    { wch: 16 },
    { wch: 16 },
    { wch: 14 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, 'Pilgrims');
  XLSX.writeFile(wb, 'YouthBrothers_Pilgrims_Template.xlsx');
}
