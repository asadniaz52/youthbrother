import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ShieldCheck,
  ShieldAlert,
  ArrowLeft,
  Download,
  Printer,
  AlertTriangle,
  Search,
  Users,
} from 'lucide-react';
import { AGENCY_INFO, DEFAULT_URDU_INSTRUCTIONS } from '../constants/agency';
import { t } from '../i18n/translations';
import { fetchPublicVerification } from '../lib/bookingService';
import { exportVoucherPagesToPdf, triggerPrintVoucher } from '../lib/pdfExport';
import {
  buildVerifyUrl,
  calculateAgeFromDob,
  formatDisplayDate,
  statusColorClasses,
  statusLabel,
} from '../lib/utils';
import { AppLanguage, BookingFormState, PublicVerificationData } from '../types/booking';
import { VoucherA4Sheets } from './VoucherA4Preview';

interface VerifyPageViewProps {
  verificationId: string;
  lang: AppLanguage;
  onLanguageChange: (lang: AppLanguage) => void;
  onBackHome: () => void;
}

function toBookingFormState(data: PublicVerificationData, verificationId: string): BookingFormState {
  return {
    id: data.bookingId,
    agencyName: data.agencyName || AGENCY_INFO.name,
    voucherNumber: data.voucherNumber,
    creationDate: data.creationDate,
    groupCode: data.groupCode || '',
    bookingReference: data.bookingReference || '',
    verificationId,
    adults: data.adults,
    children: data.children,
    infants: data.infants,
    totalPilgrims: data.totalPilgrims,
    arrivalDate: data.arrivalDate,
    departureDate: data.departureDate,
    totalNights: data.totalNights,
    ziyarat: data.ziyarat,
    groupHeadName: data.groupHeadName,
    groupHeadPhone: data.groupHeadPhone || '',
    groupHeadWhatsapp: data.groupHeadWhatsapp || '',
    remarks: data.remarks || '',
    urduInstructions:
      data.urduInstructions !== undefined && data.urduInstructions !== ''
        ? data.urduInstructions
        : DEFAULT_URDU_INSTRUCTIONS,
    status: data.status,
    language: data.language === 'ur' ? 'ur' : 'en',
    departureFlight: {
      id: 'departure',
      direction: 'departure',
      airlineName: data.departureFlight?.airlineName || '',
      airport: data.departureFlight?.airport || '',
      sector: data.departureFlight?.sector || '',
      flightNumber: data.departureFlight?.flightNumber || '',
      departureDate: data.departureFlight?.departureDate || '',
      departureTime: data.departureFlight?.departureTime || '',
      arrivalDate: data.departureFlight?.arrivalDate || '',
      arrivalTime: data.departureFlight?.arrivalTime || '',
      pnr: data.departureFlight?.pnr || '',
    },
    returnFlight: {
      id: 'return',
      direction: 'return',
      airlineName: data.returnFlight?.airlineName || '',
      airport: data.returnFlight?.airport || '',
      sector: data.returnFlight?.sector || '',
      flightNumber: data.returnFlight?.flightNumber || '',
      departureDate: data.returnFlight?.departureDate || '',
      departureTime: data.returnFlight?.departureTime || '',
      arrivalDate: data.returnFlight?.arrivalDate || '',
      arrivalTime: data.returnFlight?.arrivalTime || '',
      pnr: data.returnFlight?.pnr || '',
    },
    accommodations: (data.accommodations || []).map((acc, idx) => ({
      id: `acc_${idx + 1}`,
      order: idx,
      packageName: acc.packageName || '',
      city: acc.city === 'Madinah' ? 'Madinah' : 'Makkah',
      hotelName: acc.hotelName || '',
      checkInDate: acc.checkInDate || '',
      checkOutDate: acc.checkOutDate || '',
      nights: Number(acc.nights) || 0,
      roomType: acc.roomType || '',
    })),
    transportation: (data.transportation || []).map((trn, idx) => ({
      id: `trn_${idx + 1}`,
      order: idx,
      transporter: trn.transporter || '',
      route: trn.route || '',
      transportType: trn.transportType || '',
    })),
    pilgrims: (data.pilgrims || []).map((p, idx) => ({
      ...p,
      id: p.id || `pil_${idx + 1}`,
      order: idx,
    })),
  };
}

export function VerifyPageView({
  verificationId,
  lang,
  onLanguageChange,
  onBackHome,
}: VerifyPageViewProps) {
  const [data, setData] = useState<PublicVerificationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [voucherLang, setVoucherLang] = useState<AppLanguage>(lang);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [passengerSearch, setPassengerSearch] = useState('');
  const sheetsRef = useRef<HTMLDivElement | null>(null);

  const isRtl = lang === 'ur';
  const verifyUrl = useMemo(() => buildVerifyUrl(verificationId), [verificationId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setExportError(null);

    fetchPublicVerification(verificationId)
      .then((res) => {
        if (!active) return;
        setData(res);
        if (res?.language === 'ur' || res?.language === 'en') {
          setVoucherLang(res.language);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load voucher.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [verificationId]);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(verifyUrl, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 240,
      color: { dark: '#064e3b', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch((err) => {
        console.error('QR generation failed:', err);
      });
    return () => {
      active = false;
    };
  }, [verifyUrl]);

  const voucherBooking = useMemo(
    () => (data ? toBookingFormState(data, verificationId) : null),
    [data, verificationId]
  );

  const filteredPilgrims = useMemo(() => {
    if (!voucherBooking) return [];
    const q = passengerSearch.trim().toLowerCase();
    if (!q) return voucherBooking.pilgrims;
    return voucherBooking.pilgrims.filter(
      (p) =>
        p.pilgrimName.toLowerCase().includes(q) ||
        (p.fatherName || '').toLowerCase().includes(q) ||
        (p.passportNumber || '').toLowerCase().includes(q) ||
        (p.visaNumber || '').toLowerCase().includes(q) ||
        (p.nationality || '').toLowerCase().includes(q) ||
        (p.groupCode || '').toLowerCase().includes(q)
    );
  }, [voucherBooking, passengerSearch]);

  async function handleDownloadPdf() {
    if (!voucherBooking || !sheetsRef.current) return;
    setExportingPdf(true);
    setExportError(null);
    try {
      await exportVoucherPagesToPdf(
        sheetsRef.current,
        `${voucherBooking.voucherNumber}_${voucherBooking.groupHeadName || 'Umrah_Voucher'}.pdf`
      );
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to export PDF.');
    } finally {
      setExportingPdf(false);
    }
  }

  function handleLanguageSwitch(nextLang: AppLanguage) {
    onLanguageChange(nextLang);
    setVoucherLang(nextLang);
  }

  const missingSyncedPilgrims =
    data !== null &&
    data.totalPilgrims > 0 &&
    (!data.pilgrims || data.pilgrims.length === 0);

  const headerAgencyName = useMemo(() => {
    const raw = (data?.agencyName || '').trim();
    if (!raw || raw === AGENCY_INFO.name) {
      return isRtl ? AGENCY_INFO.nameUr : AGENCY_INFO.name;
    }
    return raw;
  }, [data?.agencyName, isRtl]);

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="min-h-screen bg-slate-100 flex flex-col">
      {/* Top verification & PDF actions bar (hidden when printing) */}
      <header className="no-print bg-white border-b border-slate-200 sticky top-0 z-30 shadow-sm">
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={AGENCY_INFO.logoUrl}
              alt={headerAgencyName}
              referrerPolicy="no-referrer"
              className="h-9 w-auto object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-bold text-emerald-900 truncate">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <span className="truncate">{headerAgencyName}</span>
              </div>
              {data && (
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <span dir="ltr" className="font-mono font-semibold text-emerald-900 tabular-nums">
                    {data.voucherNumber}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className={statusColorClasses(data.status)}>
                    {statusLabel(data.status, lang)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {voucherBooking?.pilgrims.length || data.totalPilgrims} {t(lang, 'colPilgrims')}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => handleLanguageSwitch('en')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  voucherLang === 'en' ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                English PDF
              </button>
              <button
                type="button"
                onClick={() => handleLanguageSwitch('ur')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  voucherLang === 'ur' ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                اردو PDF
              </button>
            </div>

            {voucherBooking && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    document
                      .getElementById('all-passengers-data')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg whitespace-nowrap"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>
                    {isRtl ? 'تمام مسافر' : 'All Passengers'} ({voucherBooking.pilgrims.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={triggerPrintVoucher}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {t(lang, 'printPdf')}
                </button>
                <button
                  type="button"
                  disabled={exportingPdf}
                  onClick={handleDownloadPdf}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 rounded-lg whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  {exportingPdf ? t(lang, 'downloadingPdf') : t(lang, 'downloadPdf')}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg whitespace-nowrap"
              title={isRtl ? 'واپس جائیں' : 'Home'}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isRtl ? 'ہوم' : 'Home'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 px-3 py-5 sm:px-6 sm:py-6">
        {loading ? (
          <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-xl p-8 space-y-4">
            <div className="h-6 w-56 bg-slate-100 rounded animate-pulse" />
            <div className="h-4 w-72 bg-slate-100 rounded animate-pulse" />
            <div className="h-96 w-full bg-slate-100 rounded animate-pulse" />
          </div>
        ) : error || !voucherBooking ? (
          <div className="max-w-xl mx-auto bg-white border border-red-200 rounded-xl p-8 text-center">
            <ShieldAlert className="w-11 h-11 text-red-600 mx-auto mb-3" />
            <h1 className="text-xl font-bold text-slate-900">{t(lang, 'verifyNotFoundTitle')}</h1>
            <p className="text-sm text-slate-600 mt-2">
              {error || t(lang, 'verifyNotFoundDesc')}
            </p>
            <button
              type="button"
              onClick={onBackHome}
              className="mt-6 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
            >
              <ArrowLeft className="w-4 h-4" />
              {isRtl ? 'واپس جائیں' : 'Back'}
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {exportError && (
              <div
                role="alert"
                className="no-print max-w-[794px] mx-auto p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900"
              >
                {exportError}
              </div>
            )}

            {missingSyncedPilgrims && (
              <div className="no-print max-w-[794px] mx-auto flex items-start gap-2.5 p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  {isRtl
                    ? 'اس پرانے واؤچر کے مسافروں کی فہرست ابھی کیو آر لنک پر اپ ڈیٹ نہیں ہوئی۔ ٹریول ایجنٹ ایڈمن پینل میں SYNC ALL VOUCHERS پر کلک کرے۔'
                    : 'Passenger list has not been synced to this older voucher QR link yet. Ask the travel agent to click SYNC ALL VOUCHERS in the admin panel.'}
                </span>
              </div>
            )}

            {/* Direct Original A4 Voucher PDF View (no login required) */}
            <div className="print-only-root overflow-x-auto pb-4">
              <div ref={sheetsRef}>
                <VoucherA4Sheets
                  booking={voucherBooking}
                  voucherLang={voucherLang}
                  qrDataUrl={qrDataUrl}
                />
              </div>
            </div>

            {/* Complete Searchable Passenger Data Table (no login required, hidden when printing PDF) */}
            <section
              id="all-passengers-data"
              className="no-print max-w-7xl mx-auto bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm"
            >
              <div className="px-5 py-3.5 bg-emerald-800 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Users className="w-4 h-4 shrink-0 text-teal-200" />
                  <h2 className="text-sm font-bold truncate">
                    {t(lang, 'verifySecPassengers')} ({voucherBooking.pilgrims.length})
                  </h2>
                </div>
                <div className="relative w-full sm:w-72">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={passengerSearch}
                    onChange={(e) => setPassengerSearch(e.target.value)}
                    placeholder={t(lang, 'verifySearchPassenger')}
                    className="w-full ps-8 pe-3 py-1.5 text-xs text-slate-900 bg-white rounded-md focus:outline-none focus:ring-2 focus:ring-teal-300"
                  />
                </div>
              </div>

              {/* Group Head Quick Contact Strip */}
              <div className="px-5 py-3 bg-emerald-50/70 border-b border-emerald-100 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 block">{t(lang, 'groupHeadName')}</span>
                  <span className="font-bold text-slate-900">{voucherBooking.groupHeadName || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">{t(lang, 'verifyMobileNumber')}</span>
                  <span dir="ltr" className="font-mono font-semibold text-slate-900 tabular-nums">
                    {voucherBooking.groupHeadPhone || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">{t(lang, 'verifyWhatsappNumber')}</span>
                  <span dir="ltr" className="font-mono font-semibold text-emerald-800 tabular-nums">
                    {voucherBooking.groupHeadWhatsapp || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">{t(lang, 'groupCode')}</span>
                  <span dir="ltr" className="font-mono text-slate-900">
                    {voucherBooking.groupCode || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">{t(lang, 'bookingReference')}</span>
                  <span dir="ltr" className="font-mono text-slate-900">
                    {voucherBooking.bookingReference || '—'}
                  </span>
                </div>
              </div>

              {filteredPilgrims.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-600">
                  {voucherBooking.pilgrims.length === 0
                    ? t(lang, 'verifyPilgrimsEmpty')
                    : isRtl
                      ? 'اس تلاش کے مطابق کوئی مسافر نہیں ملا۔'
                      : 'No passengers match your search.'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse min-w-[1380px]">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-semibold">
                        <th className="py-2.5 px-2 text-center w-10">{t(lang, 'pilgrimSr')}</th>
                        <th className="py-2.5 px-3 text-start">{t(lang, 'pilgrimName')}</th>
                        <th className="py-2.5 px-3 text-start">{t(lang, 'fatherName')}</th>
                        <th className="py-2.5 px-2 text-center">{t(lang, 'gender')}</th>
                        <th className="py-2.5 px-2 text-center">{t(lang, 'dateOfBirth')}</th>
                        <th className="py-2.5 px-2 text-center">{t(lang, 'age')}</th>
                        <th className="py-2.5 px-2 text-center">{t(lang, 'ageGroup')}</th>
                        <th className="py-2.5 px-2 text-center">{t(lang, 'bedStatus')}</th>
                        <th className="py-2.5 px-3 text-start">{t(lang, 'passportNumber')}</th>
                        <th className="py-2.5 px-3 text-start">{t(lang, 'passportExpiryDate')}</th>
                        <th className="py-2.5 px-2 text-center">{t(lang, 'nationality')}</th>
                        <th className="py-2.5 px-3 text-start">{t(lang, 'visaNumber')}</th>
                        <th className="py-2.5 px-2 text-center">{t(lang, 'visaStatus')}</th>
                        <th className="py-2.5 px-3 text-start">{t(lang, 'visaIssueDate')}</th>
                        <th className="py-2.5 px-3 text-start">{t(lang, 'groupCode')}</th>
                        <th className="py-2.5 px-3 text-start">{t(lang, 'mofaDate')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredPilgrims.map((p, idx) => {
                        const age = calculateAgeFromDob(p.dateOfBirth);
                        const cat =
                          p.ageGroup === 'Child'
                            ? t(lang, 'verifyAgeChild')
                            : p.ageGroup === 'Infant'
                              ? t(lang, 'verifyAgeInfant')
                              : t(lang, 'verifyAgeAdult');
                        return (
                          <tr key={p.id || idx} className="hover:bg-slate-50/70">
                            <td dir="ltr" className="py-2.5 px-2 text-center font-mono text-slate-500 tabular-nums">
                              {p.order + 1}
                            </td>
                            <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                              {p.pilgrimName}
                            </td>
                            <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                              {p.fatherName || '—'}
                            </td>
                            <td className="py-2.5 px-2 text-center text-slate-700 whitespace-nowrap">
                              {p.gender || '—'}
                            </td>
                            <td dir="ltr" className="py-2.5 px-2 text-center font-mono text-slate-700 tabular-nums whitespace-nowrap">
                              {formatDisplayDate(p.dateOfBirth)}
                            </td>
                            <td dir="ltr" className="py-2.5 px-2 text-center font-mono text-slate-700 tabular-nums">
                              {age !== null ? age : '—'}
                            </td>
                            <td className="py-2.5 px-2 text-center text-slate-700 whitespace-nowrap">
                              {cat}
                            </td>
                            <td
                              className={`py-2.5 px-2 text-center font-medium whitespace-nowrap ${
                                p.childWithoutBed ? 'text-amber-700' : 'text-emerald-700'
                              }`}
                            >
                              {p.childWithoutBed ? t(lang, 'withoutBed') : t(lang, 'withBed')}
                            </td>
                            <td dir="ltr" className="py-2.5 px-3 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                              {p.passportNumber || '—'}
                            </td>
                            <td dir="ltr" className="py-2.5 px-3 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                              {formatDisplayDate(p.passportExpiryDate || '')}
                            </td>
                            <td className="py-2.5 px-2 text-center text-slate-700 whitespace-nowrap">
                              {p.nationality || '—'}
                            </td>
                            <td dir="ltr" className="py-2.5 px-3 font-mono text-slate-900 tabular-nums whitespace-nowrap">
                              {p.visaNumber || '—'}
                            </td>
                            <td className="py-2.5 px-2 text-center text-slate-700 whitespace-nowrap">
                              {p.visaStatus || '—'}
                            </td>
                            <td dir="ltr" className="py-2.5 px-3 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                              {formatDisplayDate(p.visaIssueDate)}
                            </td>
                            <td dir="ltr" className="py-2.5 px-3 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                              {p.groupCode || voucherBooking.groupCode || '—'}
                            </td>
                            <td dir="ltr" className="py-2.5 px-3 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                              {formatDisplayDate(p.mofaDate)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
