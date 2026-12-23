import React, { useRef, useState } from 'react';
import {
  Save,
  Eye,
  FileDown,
  Printer,
  Search,
  Plus,
  Trash2,
  Upload,
  FileSpreadsheet,
  AlertCircle,
  Sparkles,
  RotateCcw,
} from 'lucide-react';
import { AGENCY_INFO, DEFAULT_URDU_INSTRUCTIONS, FIELD_LIMITS } from '../constants/agency';
import { t } from '../i18n/translations';
import { downloadPilgrimTemplate, parsePilgrimsExcel } from '../lib/excelImport';
import {
  calculateNights,
  countPilgrimsByAgeGroup,
  formatHotelRouteSummary,
  generateSafeId,
  getHotelStayLabel,
  ValidationIssue,
} from '../lib/utils';
import {
  AccommodationEntry,
  AgeGroup,
  AppLanguage,
  BookingFormState,
  BookingStatus,
  FlightData,
  HotelCity,
  PassengerGender,
  PilgrimEntry,
  TransportationEntry,
} from '../types/booking';

interface BookingFormViewProps {
  lang: AppLanguage;
  form: BookingFormState;
  saving: boolean;
  exportingPdf: boolean;
  validationIssues: ValidationIssue[];
  onChange: (next: BookingFormState) => void;
  onSave: () => Promise<void>;
  onPreview: () => void;
  onGenerateAndDownload: () => Promise<void>;
  onPrint: () => void;
  onSearchExisting: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

const inputCls =
  'w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600 transition-colors';
const labelCls = 'block text-xs font-semibold text-slate-700 mb-1';

export function BookingFormView({
  lang,
  form,
  saving,
  exportingPdf,
  validationIssues,
  onChange,
  onSave,
  onPreview,
  onGenerateAndDownload,
  onPrint,
  onSearchExisting,
  onNotify,
}: BookingFormViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importPreview, setImportPreview] = useState<PilgrimEntry[] | null>(null);
  const [importMode, setImportMode] = useState<'append' | 'replace'>('append');
  const [pilgrimFilter, setPilgrimFilter] = useState('');

  function updateField<K extends keyof BookingFormState>(key: K, value: BookingFormState[K]) {
    const next = { ...form, [key]: value };
    if (key === 'arrivalDate' || key === 'departureDate') {
      const arr = key === 'arrivalDate' ? String(value) : form.arrivalDate;
      const dep = key === 'departureDate' ? String(value) : form.departureDate;
      next.totalNights = calculateNights(arr, dep);
    }
    if (key === 'adults' || key === 'children' || key === 'infants') {
      next.totalPilgrims =
        (Number(next.adults) || 0) + (Number(next.children) || 0) + (Number(next.infants) || 0);
    }
    onChange(next);
  }

  function updateFlight(which: 'departureFlight' | 'returnFlight', patch: Partial<FlightData>) {
    onChange({
      ...form,
      [which]: { ...form[which], ...patch },
    });
  }

  function updateAccommodation(idx: number, patch: Partial<AccommodationEntry>) {
    const list = form.accommodations.map((item, i) => {
      if (i !== idx) return item;
      const updated = { ...item, ...patch };
      if (patch.checkInDate !== undefined || patch.checkOutDate !== undefined) {
        updated.nights = calculateNights(updated.checkInDate, updated.checkOutDate);
      }
      return updated;
    });
    onChange({ ...form, accommodations: list });
  }

  function addAccommodation(city: HotelCity = 'Makkah') {
    const next: AccommodationEntry = {
      id: generateSafeId('acc'),
      order: form.accommodations.length,
      packageName: form.accommodations[0]?.packageName || 'Economy Umrah',
      city,
      hotelName: '',
      checkInDate: '',
      checkOutDate: '',
      nights: 0,
      roomType: 'Quad',
    };
    onChange({ ...form, accommodations: [...form.accommodations, next] });
  }

  function removeAccommodation(idx: number) {
    onChange({
      ...form,
      accommodations: form.accommodations.filter((_, i) => i !== idx).map((a, i) => ({ ...a, order: i })),
    });
  }

  function applySplitMakkahPreset() {
    const pkg = form.accommodations[0]?.packageName || 'Economy Umrah';
    const room = form.accommodations[0]?.roomType || 'Quad';
    const existingFirstMakkah = form.accommodations.find((a) => a.city === 'Makkah');
    const existingMadinah = form.accommodations.find((a) => a.city === 'Madinah');
    const existingSecondMakkah = form.accommodations.filter((a) => a.city === 'Makkah')[1];

    const preset: AccommodationEntry[] = [
      existingFirstMakkah
        ? { ...existingFirstMakkah, order: 0, city: 'Makkah' }
        : {
            id: generateSafeId('acc'),
            order: 0,
            packageName: pkg,
            city: 'Makkah',
            hotelName: '',
            checkInDate: '',
            checkOutDate: '',
            nights: 0,
            roomType: room,
          },
      existingMadinah
        ? { ...existingMadinah, order: 1, city: 'Madinah' }
        : {
            id: generateSafeId('acc'),
            order: 1,
            packageName: pkg,
            city: 'Madinah',
            hotelName: '',
            checkInDate: '',
            checkOutDate: '',
            nights: 0,
            roomType: room,
          },
      existingSecondMakkah
        ? { ...existingSecondMakkah, order: 2, city: 'Makkah' }
        : {
            id: generateSafeId('acc'),
            order: 2,
            packageName: pkg,
            city: 'Makkah',
            hotelName: '',
            checkInDate: '',
            checkOutDate: '',
            nights: 0,
            roomType: room,
          },
    ];
    onChange({ ...form, accommodations: preset });
    onNotify(
      'success',
      lang === 'ur'
        ? 'مکہ ← مدینہ ← مکہ کے 3 مراحل سیٹ کر دیے گئے۔'
        : 'Set 3-leg Makkah → Madinah → Makkah hotel sequence.'
    );
  }

  function updateTransportation(idx: number, patch: Partial<TransportationEntry>) {
    const list = form.transportation.map((item, i) => (i === idx ? { ...item, ...patch } : item));
    onChange({ ...form, transportation: list });
  }

  function addTransportation() {
    const next: TransportationEntry = {
      id: generateSafeId('trn'),
      order: form.transportation.length,
      transporter: form.transportation[0]?.transporter || '',
      route: '',
      transportType: 'Air-Conditioned Bus',
    };
    onChange({ ...form, transportation: [...form.transportation, next] });
  }

  function removeTransportation(idx: number) {
    onChange({
      ...form,
      transportation: form.transportation.filter((_, i) => i !== idx).map((tItem, i) => ({ ...tItem, order: i })),
    });
  }

  function syncPilgrims(nextPilgrims: PilgrimEntry[]) {
    const ordered = nextPilgrims.map((p, i) => ({ ...p, order: i }));
    const counts = countPilgrimsByAgeGroup(ordered);
    onChange({
      ...form,
      pilgrims: ordered,
      adults: counts.adults,
      children: counts.children,
      infants: counts.infants,
      totalPilgrims: counts.total,
    });
  }

  function addPilgrimRow() {
    const newRow: PilgrimEntry = {
      id: generateSafeId('pil'),
      order: form.pilgrims.length,
      pilgrimName: '',
      fatherName: '',
      gender: '',
      passportNumber: '',
      passportExpiryDate: '',
      nationality: '',
      dateOfBirth: '',
      ageGroup: 'Adult',
      childWithoutBed: false,
      visaNumber: '',
      visaStatus: '',
      visaIssueDate: '',
      groupCode: form.groupCode || '',
      mofaDate: '',
    };
    syncPilgrims([...form.pilgrims, newRow]);
  }

  function updatePilgrim(id: string, patch: Partial<PilgrimEntry>) {
    const next = form.pilgrims.map((p) => {
      if (p.id !== id) return p;
      const updated = { ...p, ...patch };
      if (patch.ageGroup === 'Adult') {
        updated.childWithoutBed = false;
      }
      return updated;
    });
    syncPilgrims(next);
  }

  function removePilgrim(id: string) {
    syncPilgrims(form.pilgrims.filter((p) => p.id !== id));
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const rows = await parsePilgrimsExcel(file, form.groupCode);
      setImportPreview(rows);
      setImportMode(form.pilgrims.length > 0 ? 'append' : 'replace');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to parse Excel file.');
    }
  }

  function applyImport() {
    if (!importPreview) return;
    const merged =
      importMode === 'replace'
        ? importPreview
        : [...form.pilgrims, ...importPreview].slice(0, 500);
    syncPilgrims(merged);
    onNotify(
      'success',
      lang === 'ur'
        ? `${importPreview.length} معتمرین کامیابی سے شامل کیے گئے۔`
        : `Imported ${importPreview.length} pilgrim records.`
    );
    setImportPreview(null);
  }

  const countsLockedByTable = form.pilgrims.length > 0;
  const visiblePilgrims = pilgrimFilter.trim()
    ? form.pilgrims.filter(
        (p) =>
          p.pilgrimName.toLowerCase().includes(pilgrimFilter.toLowerCase()) ||
          p.passportNumber.toLowerCase().includes(pilgrimFilter.toLowerCase()) ||
          p.visaNumber.toLowerCase().includes(pilgrimFilter.toLowerCase())
      )
    : form.pilgrims;

  return (
    <div className="space-y-6 pb-12">
      {/* Header + Action Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 sticky top-0 z-20">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-mono font-semibold text-emerald-800 tabular-nums">{form.voucherNumber}</span>
            <span aria-hidden="true">·</span>
            <span>{form.id ? (lang === 'ur' ? 'ترمیم موڈ' : 'Editing saved voucher') : (lang === 'ur' ? 'نیا واؤچر' : 'New draft')}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{form.totalPilgrims} {t(lang, 'totalCount')}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onSearchExisting}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Search className="w-3.5 h-3.5" />
            {t(lang, 'searchExistingVoucher')}
          </button>
          <button
            type="button"
            onClick={onPreview}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Eye className="w-3.5 h-3.5" />
            {t(lang, 'previewPdf')}
          </button>
          <button
            type="button"
            disabled={exportingPdf}
            onClick={onGenerateAndDownload}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <FileDown className="w-3.5 h-3.5" />
            {exportingPdf ? t(lang, 'downloadingPdf') : t(lang, 'downloadPdf')}
          </button>
          <button
            type="button"
            onClick={onPrint}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            {t(lang, 'printPdf')}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={onSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? t(lang, 'saving') : t(lang, 'saveBooking')}
          </button>
        </div>
      </div>

      {/* Validation summary */}
      {validationIssues.length > 0 && (
        <div role="alert" className="bg-red-50 border border-red-200 rounded-xl p-4">
          <div className="flex items-start gap-2.5 text-sm text-red-900">
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            <ul className="space-y-1 text-xs">
              {validationIssues.slice(0, 6).map((issue) => (
                <li key={issue.field}>{issue.message}</li>
              ))}
              {validationIssues.length > 6 && (
                <li>+{validationIssues.length - 6} more validation issues</li>
              )}
            </ul>
          </div>
        </div>
      )}

      {/* A. Voucher Information */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 bg-emerald-800 text-white text-sm font-bold flex items-center justify-between">
          <span>{t(lang, 'secA')}</span>
          <span className="text-xs font-mono font-normal opacity-90">{form.verificationId}</span>
        </div>
        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="sm:col-span-2 lg:col-span-3">
            <label className={labelCls}>{t(lang, 'agencyNameInput')}</label>
            <input
              type="text"
              value={form.agencyName ?? ''}
              maxLength={FIELD_LIMITS.agencyName}
              onChange={(e) => updateField('agencyName', e.target.value)}
              className={`${inputCls} font-semibold text-emerald-900`}
              placeholder={t(lang, 'agencyNamePlaceholder')}
            />
            <p className="text-[11px] text-slate-500 mt-1">{t(lang, 'agencyNameHint')}</p>
          </div>
          <div>
            <label className={labelCls}>{t(lang, 'voucherNumber')}</label>
            <input
              type="text"
              value={form.voucherNumber}
              maxLength={FIELD_LIMITS.voucherNumber}
              onChange={(e) => updateField('voucherNumber', e.target.value.toUpperCase())}
              className={`${inputCls} font-mono tabular-nums`}
              placeholder="YB-2026-0001"
            />
          </div>
          <div>
            <label className={labelCls}>{t(lang, 'creationDate')}</label>
            <input
              type="date"
              value={form.creationDate}
              onChange={(e) => updateField('creationDate', e.target.value)}
              className={`${inputCls} tabular-nums`}
            />
          </div>
          <div>
            <label className={labelCls}>{t(lang, 'groupCode')}</label>
            <input
              type="text"
              value={form.groupCode}
              maxLength={FIELD_LIMITS.groupCode}
              onChange={(e) => updateField('groupCode', e.target.value)}
              className={`${inputCls} font-mono`}
              placeholder="YB-UMR-2026-A"
            />
          </div>
          <div>
            <label className={labelCls}>{t(lang, 'bookingReference')}</label>
            <input
              type="text"
              value={form.bookingReference}
              maxLength={FIELD_LIMITS.bookingReference}
              onChange={(e) => updateField('bookingReference', e.target.value)}
              className={inputCls}
              placeholder="REF-001"
            />
          </div>
          <div>
            <label className={labelCls}>{t(lang, 'bookingStatus')}</label>
            <select
              value={form.status}
              onChange={(e) => updateField('status', e.target.value as BookingStatus)}
              className={inputCls}
            >
              <option value="Confirmed">{t(lang, 'filterConfirmed')}</option>
              <option value="Pending">{t(lang, 'filterPending')}</option>
              <option value="Cancelled">{t(lang, 'filterCancelled')}</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>{t(lang, 'voucherLanguage')}</label>
            <select
              value={form.language}
              onChange={(e) => updateField('language', e.target.value as AppLanguage)}
              className={inputCls}
            >
              <option value="en">English (LTR)</option>
              <option value="ur">اردو (RTL)</option>
            </select>
          </div>
        </div>
      </section>

      {/* B. General Information About Service */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 bg-emerald-800 text-white text-sm font-bold">{t(lang, 'secB')}</div>
        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="lg:col-span-2">
            <label className={labelCls}>{t(lang, 'groupHeadName')} *</label>
            <input
              type="text"
              required
              value={form.groupHeadName}
              maxLength={FIELD_LIMITS.groupHeadName}
              onChange={(e) => updateField('groupHeadName', e.target.value)}
              className={inputCls}
              placeholder="e.g. Muhammad Tariq Khattak"
            />
          </div>
          <div>
            <label className={labelCls}>{t(lang, 'groupHeadPhone')}</label>
            <input
              type="text"
              dir="ltr"
              value={form.groupHeadPhone}
              maxLength={FIELD_LIMITS.groupHeadPhone}
              onChange={(e) => updateField('groupHeadPhone', e.target.value)}
              className={`${inputCls} font-mono tabular-nums`}
              placeholder="+92 333 0000000"
            />
          </div>
          <div>
            <label className={labelCls}>{t(lang, 'groupHeadWhatsapp')}</label>
            <input
              type="text"
              dir="ltr"
              value={form.groupHeadWhatsapp || ''}
              maxLength={FIELD_LIMITS.groupHeadWhatsapp}
              onChange={(e) => updateField('groupHeadWhatsapp', e.target.value)}
              className={`${inputCls} font-mono tabular-nums`}
              placeholder="+92 333 0000000"
            />
          </div>

          <div>
            <label className={labelCls}>{t(lang, 'adults')}</label>
            <input
              type="number"
              min={0}
              max={500}
              readOnly={countsLockedByTable}
              value={form.adults}
              onChange={(e) => updateField('adults', Math.max(0, Number(e.target.value) || 0))}
              className={`${inputCls} font-mono tabular-nums ${countsLockedByTable ? 'bg-slate-50 text-slate-600' : ''}`}
            />
          </div>
          <div>
            <label className={labelCls}>{t(lang, 'children')}</label>
            <input
              type="number"
              min={0}
              max={500}
              readOnly={countsLockedByTable}
              value={form.children}
              onChange={(e) => updateField('children', Math.max(0, Number(e.target.value) || 0))}
              className={`${inputCls} font-mono tabular-nums ${countsLockedByTable ? 'bg-slate-50 text-slate-600' : ''}`}
            />
          </div>
          <div>
            <label className={labelCls}>{t(lang, 'infants')}</label>
            <input
              type="number"
              min={0}
              max={500}
              readOnly={countsLockedByTable}
              value={form.infants}
              onChange={(e) => updateField('infants', Math.max(0, Number(e.target.value) || 0))}
              className={`${inputCls} font-mono tabular-nums ${countsLockedByTable ? 'bg-slate-50 text-slate-600' : ''}`}
            />
          </div>
          <div>
            <label className={labelCls}>{t(lang, 'totalCount')}</label>
            <input
              type="number"
              readOnly
              value={form.totalPilgrims}
              className={`${inputCls} font-mono tabular-nums bg-emerald-50 border-emerald-200 text-emerald-900 font-bold`}
            />
          </div>

          <div>
            <label className={labelCls}>{t(lang, 'arrivalDate')}</label>
            <input
              type="date"
              value={form.arrivalDate}
              onChange={(e) => updateField('arrivalDate', e.target.value)}
              className={`${inputCls} tabular-nums`}
            />
          </div>
          <div>
            <label className={labelCls}>{t(lang, 'departureDate')}</label>
            <input
              type="date"
              value={form.departureDate}
              onChange={(e) => updateField('departureDate', e.target.value)}
              className={`${inputCls} tabular-nums`}
            />
          </div>
          <div>
            <label className={labelCls}>{t(lang, 'totalNights')}</label>
            <input
              type="number"
              min={0}
              max={365}
              value={form.totalNights}
              onChange={(e) => updateField('totalNights', Math.max(0, Number(e.target.value) || 0))}
              className={`${inputCls} font-mono tabular-nums bg-slate-50`}
            />
          </div>
          <div>
            <label className={labelCls}>{t(lang, 'ziyarat')}</label>
            <input
              type="text"
              value={form.ziyarat}
              maxLength={FIELD_LIMITS.ziyarat}
              onChange={(e) => updateField('ziyarat', e.target.value)}
              className={inputCls}
              placeholder="Included (Makkah & Madinah)"
            />
          </div>
        </div>
      </section>

      {/* C & D. Departure and Return Flights */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {(
          [
            { title: t(lang, 'secC'), key: 'departureFlight' as const },
            { title: t(lang, 'secD'), key: 'returnFlight' as const },
          ] as const
        ).map(({ title, key }) => {
          const flight = form[key];
          return (
            <section key={key} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3 bg-emerald-800 text-white text-sm font-bold">{title}</div>
              <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className={labelCls}>{t(lang, 'airlineName')}</label>
                  <input
                    type="text"
                    value={flight.airlineName || ''}
                    maxLength={FIELD_LIMITS.airlineName}
                    onChange={(e) => updateFlight(key, { airlineName: e.target.value })}
                    className={inputCls}
                    placeholder="Saudia Airlines / PIA / Airblue"
                  />
                </div>
                <div>
                  <label className={labelCls}>{t(lang, 'airport')}</label>
                  <input
                    type="text"
                    value={flight.airport}
                    maxLength={FIELD_LIMITS.airport}
                    onChange={(e) => updateFlight(key, { airport: e.target.value })}
                    className={inputCls}
                    placeholder="Islamabad Intl (ISB)"
                  />
                </div>
                <div>
                  <label className={labelCls}>{t(lang, 'sector')}</label>
                  <input
                    type="text"
                    value={flight.sector}
                    maxLength={FIELD_LIMITS.sector}
                    onChange={(e) => updateFlight(key, { sector: e.target.value })}
                    className={inputCls}
                    placeholder={key === 'departureFlight' ? 'ISB → JED' : 'JED → ISB'}
                  />
                </div>
                <div>
                  <label className={labelCls}>{t(lang, 'flightNumber')}</label>
                  <input
                    type="text"
                    value={flight.flightNumber}
                    maxLength={FIELD_LIMITS.flightNumber}
                    onChange={(e) => updateFlight(key, { flightNumber: e.target.value.toUpperCase() })}
                    className={`${inputCls} font-mono`}
                    placeholder={key === 'departureFlight' ? 'SV 723' : 'SV 722'}
                  />
                </div>
                <div>
                  <label className={labelCls}>{t(lang, 'pnr')}</label>
                  <input
                    type="text"
                    value={flight.pnr}
                    maxLength={FIELD_LIMITS.pnr}
                    onChange={(e) => updateFlight(key, { pnr: e.target.value.toUpperCase() })}
                    className={`${inputCls} font-mono`}
                    placeholder="YB8K4P"
                  />
                </div>
                <div>
                  <label className={labelCls}>{t(lang, 'departureDate')}</label>
                  <input
                    type="date"
                    value={flight.departureDate}
                    onChange={(e) => updateFlight(key, { departureDate: e.target.value })}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>{t(lang, 'departureTime')}</label>
                  <input
                    type="time"
                    value={flight.departureTime}
                    onChange={(e) => updateFlight(key, { departureTime: e.target.value })}
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>{t(lang, 'arrivalDate')}</label>
                  <input
                    type="date"
                    value={flight.arrivalDate}
                    onChange={(e) => updateFlight(key, { arrivalDate: e.target.value })}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>{t(lang, 'arrivalTime')}</label>
                  <input
                    type="time"
                    value={flight.arrivalTime}
                    onChange={(e) => updateFlight(key, { arrivalTime: e.target.value })}
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </div>
              </div>
            </section>
          );
        })}
      </div>

      {/* E. Accommodation Details */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 bg-emerald-800 text-white text-sm font-bold flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span>{t(lang, 'secE')}</span>
            {form.accommodations.length > 0 && (
              <span className="text-xs font-normal text-emerald-100">
                ({formatHotelRouteSummary(form.accommodations)} ·{' '}
                {form.accommodations.reduce((sum, a) => sum + (Number(a.nights) || 0), 0)}N)
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={applySplitMakkahPreset}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-teal-600 hover:bg-teal-500 text-white rounded-md transition-colors whitespace-nowrap"
            >
              {t(lang, 'splitStayPreset')}
            </button>
            <button
              type="button"
              onClick={() => addAccommodation('Makkah')}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-white/15 hover:bg-white/25 text-white rounded-md transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {t(lang, 'addHotel')}
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[820px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-2.5 px-2.5 text-center w-12">{t(lang, 'stayCol')}</th>
                <th className="py-2.5 px-3 text-start">{t(lang, 'pkg')}</th>
                <th className="py-2.5 px-3 text-start w-32">{t(lang, 'city')}</th>
                <th className="py-2.5 px-3 text-start min-w-[200px]">{t(lang, 'hotelName')}</th>
                <th className="py-2.5 px-3 text-start w-36">{t(lang, 'checkIn')}</th>
                <th className="py-2.5 px-3 text-start w-36">{t(lang, 'checkOut')}</th>
                <th className="py-2.5 px-3 text-center w-16">{t(lang, 'nights')}</th>
                <th className="py-2.5 px-3 text-start w-36">{t(lang, 'roomType')}</th>
                <th className="py-2.5 px-2 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {form.accommodations.map((acc, idx) => (
                <tr key={acc.id}>
                  <td className="p-2 text-center font-mono text-xs font-semibold text-emerald-900 tabular-nums">
                    {idx + 1}
                  </td>
                  <td className="p-2">
                    <input
                      type="text"
                      value={acc.packageName}
                      maxLength={FIELD_LIMITS.packageName}
                      onChange={(e) => updateAccommodation(idx, { packageName: e.target.value })}
                      className={inputCls}
                      placeholder="Economy"
                    />
                  </td>
                  <td className="p-2">
                    <select
                      value={acc.city}
                      onChange={(e) => updateAccommodation(idx, { city: e.target.value as HotelCity })}
                      className={inputCls}
                    >
                      <option value="Makkah">Makkah</option>
                      <option value="Madinah">Madinah</option>
                    </select>
                    <div className="text-[11px] text-emerald-800 font-medium mt-0.5 px-1">
                      {getHotelStayLabel(form.accommodations, idx, lang)}
                    </div>
                  </td>
                  <td className="p-2">
                    <input
                      type="text"
                      value={acc.hotelName}
                      maxLength={FIELD_LIMITS.hotelName}
                      onChange={(e) => updateAccommodation(idx, { hotelName: e.target.value })}
                      className={inputCls}
                      placeholder="Hotel name"
                    />
                  </td>
                  <td className="p-2">
                    <input
                      type="date"
                      value={acc.checkInDate}
                      onChange={(e) => updateAccommodation(idx, { checkInDate: e.target.value })}
                      className={`${inputCls} tabular-nums`}
                    />
                  </td>
                  <td className="p-2">
                    <input
                      type="date"
                      value={acc.checkOutDate}
                      onChange={(e) => updateAccommodation(idx, { checkOutDate: e.target.value })}
                      className={`${inputCls} tabular-nums`}
                    />
                  </td>
                  <td className="p-2 text-center font-mono font-bold text-emerald-900 tabular-nums">
                    {acc.nights}
                  </td>
                  <td className="p-2">
                    <input
                      type="text"
                      value={acc.roomType}
                      maxLength={FIELD_LIMITS.roomType}
                      onChange={(e) => updateAccommodation(idx, { roomType: e.target.value })}
                      className={inputCls}
                      placeholder="Quad / Triple / Double"
                    />
                  </td>
                  <td className="p-2 text-center">
                    <button
                      type="button"
                      onClick={() => removeAccommodation(idx)}
                      aria-label="Remove hotel row"
                      className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* F. Transportation Details */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 bg-emerald-800 text-white text-sm font-bold flex items-center justify-between gap-4">
          <span>{t(lang, 'secF')}</span>
          <button
            type="button"
            onClick={addTransportation}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-white/15 hover:bg-white/25 text-white rounded-md transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {t(lang, 'addTransport')}
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[640px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-2.5 px-3 text-start">{t(lang, 'transporter')}</th>
                <th className="py-2.5 px-3 text-start">{t(lang, 'transportRoute')}</th>
                <th className="py-2.5 px-3 text-start">{t(lang, 'transportType')}</th>
                <th className="py-2.5 px-2 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {form.transportation.map((trn, idx) => (
                <tr key={trn.id}>
                  <td className="p-2">
                    <input
                      type="text"
                      value={trn.transporter}
                      maxLength={FIELD_LIMITS.transporter}
                      onChange={(e) => updateTransportation(idx, { transporter: e.target.value })}
                      className={inputCls}
                      placeholder="Transporter company"
                    />
                  </td>
                  <td className="p-2">
                    <input
                      type="text"
                      value={trn.route}
                      maxLength={FIELD_LIMITS.route}
                      onChange={(e) => updateTransportation(idx, { route: e.target.value })}
                      className={inputCls}
                      placeholder="Jeddah → Makkah → Madinah → Jeddah"
                    />
                  </td>
                  <td className="p-2">
                    <input
                      type="text"
                      value={trn.transportType}
                      maxLength={FIELD_LIMITS.transportType}
                      onChange={(e) => updateTransportation(idx, { transportType: e.target.value })}
                      className={inputCls}
                      placeholder="AC Bus / GMC / H1"
                    />
                  </td>
                  <td className="p-2 text-center">
                    <button
                      type="button"
                      onClick={() => removeTransportation(idx)}
                      aria-label="Remove transport row"
                      className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* G. Mutamers / Pilgrims Details (50+ supported) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 bg-emerald-800 text-white text-sm font-bold flex flex-wrap items-center justify-between gap-3">
          <span>
            {t(lang, 'secG')} ({form.pilgrims.length})
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileSelected}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => downloadPilgrimTemplate(form.groupCode || 'YB-UMR-2026')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-white/10 hover:bg-white/20 text-white rounded-md whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {t(lang, 'downloadTemplate')}
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold bg-teal-600 hover:bg-teal-500 text-white rounded-md whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              {t(lang, 'importExcel')}
            </button>
            <button
              type="button"
              onClick={addPilgrimRow}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold bg-white text-emerald-900 hover:bg-emerald-50 rounded-md whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {t(lang, 'addPilgrim')}
            </button>
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-600">
            {t(lang, 'autoCountHint')} ·{' '}
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {t(lang, 'adults')}: {form.adults} · {t(lang, 'children')}: {form.children} ·{' '}
              {t(lang, 'infants')}: {form.infants}
            </span>
          </p>
          <div className="flex items-center gap-2">
            {form.pilgrims.length > 5 && (
              <input
                type="text"
                value={pilgrimFilter}
                onChange={(e) => setPilgrimFilter(e.target.value)}
                placeholder="Filter name / passport…"
                className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            )}
            {form.pilgrims.length > 0 && (
              <button
                type="button"
                onClick={() => syncPilgrims([])}
                className="text-xs font-medium text-red-700 hover:underline whitespace-nowrap"
              >
                {t(lang, 'clearPilgrims')}
              </button>
            )}
          </div>
        </div>

        {form.pilgrims.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-600 max-w-lg mx-auto">{t(lang, 'pilgrimsEmpty')}</p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={addPilgrimRow}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                {t(lang, 'addPilgrim')}
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg"
              >
                <Upload className="w-3.5 h-3.5" />
                {t(lang, 'importExcel')}
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
            <table className="w-full text-xs border-collapse min-w-[1580px]">
              <thead className="sticky top-0 z-10">
                <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-semibold">
                  <th className="py-2 px-2 text-center w-10">{t(lang, 'pilgrimSr')}</th>
                  <th className="py-2 px-2 text-start min-w-[170px]">{t(lang, 'pilgrimName')} *</th>
                  <th className="py-2 px-2 text-start min-w-[150px]">{t(lang, 'fatherName')}</th>
                  <th className="py-2 px-2 text-start w-24">{t(lang, 'gender')}</th>
                  <th className="py-2 px-2 text-start w-28">{t(lang, 'passportNumber')}</th>
                  <th className="py-2 px-2 text-start w-32">{t(lang, 'passportExpiryDate')}</th>
                  <th className="py-2 px-2 text-start w-28">{t(lang, 'nationality')}</th>
                  <th className="py-2 px-2 text-start w-32">{t(lang, 'dateOfBirth')}</th>
                  <th className="py-2 px-2 text-start w-24">{t(lang, 'ageGroup')}</th>
                  <th className="py-2 px-2 text-center w-20">{t(lang, 'childWithoutBed')}</th>
                  <th className="py-2 px-2 text-start w-28">{t(lang, 'visaNumber')}</th>
                  <th className="py-2 px-2 text-start w-28">{t(lang, 'visaStatus')}</th>
                  <th className="py-2 px-2 text-start w-32">{t(lang, 'visaIssueDate')}</th>
                  <th className="py-2 px-2 text-start w-28">{t(lang, 'groupCode')}</th>
                  <th className="py-2 px-2 text-start w-32">{t(lang, 'mofaDate')}</th>
                  <th className="py-2 px-2 w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visiblePilgrims.map((p, idx) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="p-1.5 text-center font-mono text-slate-500 tabular-nums">{p.order + 1}</td>
                    <td className="p-1.5">
                      <input
                        type="text"
                        value={p.pilgrimName}
                        maxLength={FIELD_LIMITS.pilgrimName}
                        onChange={(e) => updatePilgrim(p.id, { pilgrimName: e.target.value })}
                        className={`w-full px-2 py-1.5 border rounded text-xs focus:outline-none focus:ring-1 focus:ring-teal-600 ${
                          !p.pilgrimName.trim() ? 'border-red-300 bg-red-50/40' : 'border-slate-200 bg-white'
                        }`}
                        placeholder={`Pilgrim ${idx + 1} name`}
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="text"
                        value={p.fatherName || ''}
                        maxLength={FIELD_LIMITS.fatherName}
                        onChange={(e) => updatePilgrim(p.id, { fatherName: e.target.value })}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded text-xs focus:outline-none focus:ring-1 focus:ring-teal-600"
                        placeholder="Father name"
                      />
                    </td>
                    <td className="p-1.5">
                      <select
                        value={p.gender || ''}
                        onChange={(e) => updatePilgrim(p.id, { gender: e.target.value as PassengerGender })}
                        className="w-full px-1.5 py-1.5 border border-slate-200 rounded text-xs bg-white focus:outline-none focus:ring-1 focus:ring-teal-600"
                      >
                        <option value="">—</option>
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                        <option value="Other">Other</option>
                      </select>
                    </td>
                    <td className="p-1.5">
                      <input
                        type="text"
                        value={p.passportNumber}
                        maxLength={FIELD_LIMITS.passportNumber}
                        onChange={(e) => updatePilgrim(p.id, { passportNumber: e.target.value.toUpperCase() })}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded text-xs font-mono focus:outline-none focus:ring-1 focus:ring-teal-600"
                        placeholder="AB1234567"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="date"
                        value={p.passportExpiryDate || ''}
                        onChange={(e) => updatePilgrim(p.id, { passportExpiryDate: e.target.value })}
                        className="w-full px-1.5 py-1.5 border border-slate-200 rounded text-xs tabular-nums focus:outline-none focus:ring-1 focus:ring-teal-600"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="text"
                        value={p.nationality || ''}
                        maxLength={FIELD_LIMITS.nationality}
                        onChange={(e) => updatePilgrim(p.id, { nationality: e.target.value })}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded text-xs focus:outline-none focus:ring-1 focus:ring-teal-600"
                        placeholder="Pakistani"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="date"
                        value={p.dateOfBirth}
                        onChange={(e) => updatePilgrim(p.id, { dateOfBirth: e.target.value })}
                        className="w-full px-1.5 py-1.5 border border-slate-200 rounded text-xs tabular-nums focus:outline-none focus:ring-1 focus:ring-teal-600"
                      />
                    </td>
                    <td className="p-1.5">
                      <select
                        value={p.ageGroup}
                        onChange={(e) => updatePilgrim(p.id, { ageGroup: e.target.value as AgeGroup })}
                        className="w-full px-1.5 py-1.5 border border-slate-200 rounded text-xs bg-white focus:outline-none focus:ring-1 focus:ring-teal-600"
                      >
                        <option value="Adult">Adult</option>
                        <option value="Child">Child</option>
                        <option value="Infant">Infant</option>
                      </select>
                    </td>
                    <td className="p-1.5 text-center">
                      <input
                        type="checkbox"
                        checked={p.childWithoutBed}
                        disabled={p.ageGroup === 'Adult'}
                        onChange={(e) => updatePilgrim(p.id, { childWithoutBed: e.target.checked })}
                        className="w-4 h-4 accent-emerald-700 disabled:opacity-30"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="text"
                        value={p.visaNumber}
                        maxLength={FIELD_LIMITS.visaNumber}
                        onChange={(e) => updatePilgrim(p.id, { visaNumber: e.target.value })}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded text-xs font-mono focus:outline-none focus:ring-1 focus:ring-teal-600"
                        placeholder="E600000000"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="text"
                        value={p.visaStatus || ''}
                        maxLength={FIELD_LIMITS.visaStatus}
                        onChange={(e) => updatePilgrim(p.id, { visaStatus: e.target.value })}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded text-xs focus:outline-none focus:ring-1 focus:ring-teal-600"
                        placeholder="Issued"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="date"
                        value={p.visaIssueDate}
                        onChange={(e) => updatePilgrim(p.id, { visaIssueDate: e.target.value })}
                        className="w-full px-1.5 py-1.5 border border-slate-200 rounded text-xs tabular-nums focus:outline-none focus:ring-1 focus:ring-teal-600"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="text"
                        value={p.groupCode}
                        maxLength={FIELD_LIMITS.groupCode}
                        onChange={(e) => updatePilgrim(p.id, { groupCode: e.target.value })}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded text-xs font-mono focus:outline-none focus:ring-1 focus:ring-teal-600"
                        placeholder={form.groupCode || 'Group'}
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="date"
                        value={p.mofaDate}
                        onChange={(e) => updatePilgrim(p.id, { mofaDate: e.target.value })}
                        className="w-full px-1.5 py-1.5 border border-slate-200 rounded text-xs tabular-nums focus:outline-none focus:ring-1 focus:ring-teal-600"
                      />
                    </td>
                    <td className="p-1.5 text-center">
                      <button
                        type="button"
                        onClick={() => removePilgrim(p.id)}
                        aria-label="Remove pilgrim row"
                        className="p-1 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* H. Remarks & I. Agency Contacts */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <section className="lg:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 bg-emerald-800 text-white text-sm font-bold">{t(lang, 'secH')}</div>
          <div className="p-5">
            <textarea
              rows={4}
              value={form.remarks}
              maxLength={FIELD_LIMITS.remarks}
              onChange={(e) => updateField('remarks', e.target.value)}
              placeholder={t(lang, 'remarksPlaceholder')}
              className={`${inputCls} resize-y`}
            />
            <p className="text-xs text-slate-400 mt-1 text-end tabular-nums">
              {form.remarks.length} / {FIELD_LIMITS.remarks}
            </p>
          </div>
        </section>

        <section className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 bg-emerald-800 text-white text-sm font-bold">{t(lang, 'secI')}</div>
          <div className="p-5 flex flex-col items-start gap-3">
            <img
              src={AGENCY_INFO.logoUrl}
              alt={AGENCY_INFO.name}
              referrerPolicy="no-referrer"
              className="h-14 w-auto object-contain"
            />
            <div className="space-y-1 text-sm">
              <p className="font-bold text-slate-900">
                {(form.agencyName || '').trim() && (form.agencyName || '').trim() !== AGENCY_INFO.name
                  ? form.agencyName
                  : lang === 'ur'
                    ? AGENCY_INFO.nameUr
                    : AGENCY_INFO.name}
              </p>
              <p className="text-slate-600 text-xs">
                <span className="font-semibold">{t(lang, 'mdLabel')}:</span>{' '}
                {lang === 'ur' ? AGENCY_INFO.managingDirectorUr : AGENCY_INFO.managingDirector}
              </p>
              <p className="text-slate-600 text-xs">
                <span className="font-semibold">{t(lang, 'contactLabel')} ({t(lang, 'saudiContact')}):</span>{' '}
                <span dir="ltr" className="font-mono tabular-nums">
                  {AGENCY_INFO.contact}
                </span>
              </p>
              <p className="text-slate-600 text-xs">
                <span className="font-semibold">{t(lang, 'contactLabel')} ({t(lang, 'pakistanContact')}):</span>{' '}
                <span dir="ltr" className="font-mono tabular-nums">
                  {AGENCY_INFO.contactPk}
                </span>
              </p>
              <p className="text-slate-600 text-xs leading-relaxed">
                <span className="font-semibold">{t(lang, 'officeLabel')}:</span>{' '}
                {lang === 'ur' ? AGENCY_INFO.officeUr : AGENCY_INFO.office}
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Editable Urdu Instructions (ضروری ہدایات) printed at the bottom of every PDF */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 bg-emerald-800 text-white text-sm font-bold flex flex-wrap items-center justify-between gap-3">
          <span>{t(lang, 'urduInstructionsTitle')}</span>
          <button
            type="button"
            onClick={() => updateField('urduInstructions', DEFAULT_URDU_INSTRUCTIONS)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-white/15 hover:bg-white/25 text-white rounded-md transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {t(lang, 'resetInstructions')}
          </button>
        </div>
        <div className="p-5">
          <textarea
            dir="rtl"
            rows={10}
            value={form.urduInstructions}
            maxLength={FIELD_LIMITS.urduInstructions}
            onChange={(e) => updateField('urduInstructions', e.target.value)}
            className="w-full px-4 py-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 leading-[2.1] resize-y"
            style={{ fontFamily: '"Noto Nastaliq Urdu", "Noto Sans Arabic", serif' }}
          />
          <p className="text-xs text-slate-400 mt-1 text-end tabular-nums">
            {(form.urduInstructions || '').length} / {FIELD_LIMITS.urduInstructions}
          </p>
        </div>
      </section>

      {/* Excel Import Preview Modal */}
      {importPreview && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full max-h-[85vh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-700" />
                  {t(lang, 'importModalTitle')} ({importPreview.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">{t(lang, 'importModalDesc')}</p>
              </div>
              <div className="inline-flex p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setImportMode('append')}
                  className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                    importMode === 'append' ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {t(lang, 'importAppend')}
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode('replace')}
                  className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                    importMode === 'replace' ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {t(lang, 'importReplace')}
                </button>
              </div>
            </div>

            <div className="overflow-auto flex-1">
              <table className="w-full text-xs border-collapse">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3 text-start">#</th>
                    <th className="py-2 px-3 text-start">{t(lang, 'pilgrimName')}</th>
                    <th className="py-2 px-3 text-start">{t(lang, 'fatherName')}</th>
                    <th className="py-2 px-3 text-start">{t(lang, 'gender')}</th>
                    <th className="py-2 px-3 text-start">{t(lang, 'passportNumber')}</th>
                    <th className="py-2 px-3 text-start">{t(lang, 'nationality')}</th>
                    <th className="py-2 px-3 text-start">{t(lang, 'ageGroup')}</th>
                    <th className="py-2 px-3 text-start">{t(lang, 'visaNumber')}</th>
                    <th className="py-2 px-3 text-start">{t(lang, 'mofaDate')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {importPreview.slice(0, 100).map((row, i) => (
                    <tr key={row.id}>
                      <td className="py-1.5 px-3 font-mono text-slate-500">{i + 1}</td>
                      <td className="py-1.5 px-3 font-medium text-slate-900">{row.pilgrimName}</td>
                      <td className="py-1.5 px-3 text-slate-700">{row.fatherName || '—'}</td>
                      <td className="py-1.5 px-3 text-slate-700">{row.gender || '—'}</td>
                      <td className="py-1.5 px-3 font-mono">{row.passportNumber || '—'}</td>
                      <td className="py-1.5 px-3 text-slate-700">{row.nationality || '—'}</td>
                      <td className="py-1.5 px-3">{row.ageGroup}</td>
                      <td className="py-1.5 px-3 font-mono">{row.visaNumber || '—'}</td>
                      <td className="py-1.5 px-3 font-mono">{row.mofaDate || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {importPreview.length > 100 && (
                <p className="p-3 text-xs text-slate-500 text-center">
                  Showing first 100 of {importPreview.length} parsed rows.
                </p>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() => setImportPreview(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                onClick={applyImport}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg"
              >
                {t(lang, 'importConfirmBtn')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
