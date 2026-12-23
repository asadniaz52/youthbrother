import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ShieldCheck,
  ShieldAlert,
  ArrowLeft,
  Download,
  Printer,
  AlertTriangle,
} from 'lucide-react';
import { AGENCY_INFO, DEFAULT_URDU_INSTRUCTIONS } from '../constants/agency';
import { t } from '../i18n/translations';
import { fetchPublicVerification } from '../lib/bookingService';
import { exportVoucherPagesToPdf, triggerPrintVoucher } from '../lib/pdfExport';
import { buildVerifyUrl, statusColorClasses, statusLabel } from '../lib/utils';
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
            <div className="print-only-root overflow-x-auto pb-8">
              <div ref={sheetsRef}>
                <VoucherA4Sheets
                  booking={voucherBooking}
                  voucherLang={voucherLang}
                  qrDataUrl={qrDataUrl}
                />
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
