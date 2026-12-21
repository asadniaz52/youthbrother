import { useEffect, useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Plane,
  Building2,
  Bus,
  Users,
  ArrowLeft,
  Lock,
} from 'lucide-react';
import { AGENCY_INFO } from '../constants/agency';
import { t } from '../i18n/translations';
import { fetchPublicVerification } from '../lib/bookingService';
import { formatDisplayDate, statusColorClasses, statusLabel } from '../lib/utils';
import { AppLanguage, PublicVerificationData } from '../types/booking';

interface VerifyPageViewProps {
  verificationId: string;
  lang: AppLanguage;
  onLanguageChange: (lang: AppLanguage) => void;
  onBackHome: () => void;
}

export function VerifyPageView({
  verificationId,
  lang,
  onLanguageChange,
  onBackHome,
}: VerifyPageViewProps) {
  const [data, setData] = useState<PublicVerificationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isRtl = lang === 'ur';

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorMsg(null);
    fetchPublicVerification(verificationId)
      .then((res) => {
        if (!active) return;
        setData(res);
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : 'Unable to verify voucher.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [verificationId]);

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={AGENCY_INFO.logoUrl}
              alt={AGENCY_INFO.name}
              referrerPolicy="no-referrer"
              className="h-10 w-auto object-contain shrink-0"
            />
            <span className="text-sm font-bold text-emerald-900 truncate">
              {isRtl ? AGENCY_INFO.nameUr : AGENCY_INFO.name}
            </span>
          </div>

          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => onLanguageChange('en')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                lang === 'en' ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => onLanguageChange('ur')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                lang === 'ur' ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              اردو
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 px-4 py-8">
        <div className="max-w-3xl mx-auto space-y-5">
          {loading ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4">
              <div className="h-6 w-48 bg-slate-100 rounded animate-pulse" />
              <div className="h-4 w-72 bg-slate-100 rounded animate-pulse" />
              <div className="h-28 w-full bg-slate-100 rounded animate-pulse" />
            </div>
          ) : errorMsg || !data ? (
            <div className="bg-white border border-red-200 rounded-xl p-8 text-center">
              <ShieldAlert className="w-11 h-11 text-red-600 mx-auto mb-3" />
              <h1 className="text-xl font-bold text-slate-900">{t(lang, 'verifyNotFoundTitle')}</h1>
              <p className="text-sm text-slate-600 mt-2 max-w-md mx-auto">
                {errorMsg || t(lang, 'verifyNotFoundDesc')}
              </p>
              <button
                type="button"
                onClick={onBackHome}
                className="mt-6 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
              >
                <ArrowLeft className="w-4 h-4" />
                {isRtl ? 'واپس جائیں' : 'Back to Desk'}
              </button>
            </div>
          ) : (
            <>
              {/* Verified Banner */}
              <section className="bg-white border border-emerald-200 rounded-xl overflow-hidden">
                <div className="bg-emerald-800 text-white px-5 py-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <ShieldCheck className="w-7 h-7 text-teal-200 shrink-0" />
                    <div>
                      <h1 className="text-lg font-bold leading-snug">{t(lang, 'verifyTitle')}</h1>
                      <p className="text-xs text-emerald-100">{t(lang, 'verifyConfirmed')}</p>
                    </div>
                  </div>
                  <div className="text-end shrink-0">
                    <div className="text-xs text-emerald-100">{t(lang, 'voucherNumber')}</div>
                    <div dir="ltr" className="text-base font-mono font-bold tabular-nums">
                      {data.voucherNumber}
                    </div>
                  </div>
                </div>

                <div className="p-5 grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm">
                  <div>
                    <div className="text-xs text-slate-500">{t(lang, 'verifyAgency')}</div>
                    <div className="font-semibold text-slate-900 mt-0.5">{data.agencyName}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">{t(lang, 'creationDate')}</div>
                    <div dir="ltr" className="font-mono text-slate-900 mt-0.5 tabular-nums">
                      {formatDisplayDate(data.creationDate)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">{t(lang, 'verifyStatus')}</div>
                    <div className={`mt-0.5 ${statusColorClasses(data.status)}`}>
                      {statusLabel(data.status, lang)}
                    </div>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <div className="text-xs text-slate-500">{t(lang, 'groupHeadName')}</div>
                    <div className="font-bold text-slate-900 mt-0.5">{data.groupHeadName}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">{t(lang, 'groupHeadPhone')}</div>
                    <div dir="ltr" className="font-mono text-slate-900 mt-0.5 tabular-nums">
                      {data.groupHeadPhone || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">{t(lang, 'groupCode')}</div>
                    <div dir="ltr" className="font-mono text-slate-900 mt-0.5 tabular-nums">
                      {data.groupCode || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">{t(lang, 'bookingReference')}</div>
                    <div dir="ltr" className="font-mono text-slate-900 mt-0.5 tabular-nums">
                      {data.bookingReference || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">{t(lang, 'arrivalDate')}</div>
                    <div dir="ltr" className="font-mono text-slate-900 mt-0.5 tabular-nums">
                      {formatDisplayDate(data.arrivalDate)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">{t(lang, 'departureDate')}</div>
                    <div dir="ltr" className="font-mono text-slate-900 mt-0.5 tabular-nums">
                      {formatDisplayDate(data.departureDate)}
                    </div>
                  </div>
                </div>

                {/* Counts Strip */}
                <div className="border-t border-slate-100 bg-slate-50 px-5 py-3 grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
                  <div>
                    <div className="text-xs text-slate-500">{t(lang, 'adults')}</div>
                    <div className="text-base font-bold font-mono text-slate-900 tabular-nums">{data.adults}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">{t(lang, 'children')}</div>
                    <div className="text-base font-bold font-mono text-slate-900 tabular-nums">{data.children}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">{t(lang, 'infants')}</div>
                    <div className="text-base font-bold font-mono text-slate-900 tabular-nums">{data.infants}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">{t(lang, 'totalCount')}</div>
                    <div className="text-base font-bold font-mono text-emerald-800 tabular-nums">
                      {data.totalPilgrims}
                    </div>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <div className="text-xs text-slate-500">{t(lang, 'totalNights')}</div>
                    <div className="text-base font-bold font-mono text-slate-900 tabular-nums">
                      {data.totalNights}
                    </div>
                  </div>
                </div>
              </section>

              {/* Flights */}
              <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-200 flex items-center gap-2 text-sm font-bold text-emerald-900">
                  <Plane className="w-4 h-4 text-emerald-700" />
                  <span>{t(lang, 'verifyFlights')}</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200">
                  {(
                    [
                      { label: t(lang, 'verifyDeparture'), flight: data.departureFlight },
                      { label: t(lang, 'verifyReturn'), flight: data.returnFlight },
                    ] as const
                  ).map(({ label, flight }) => (
                    <div key={label} className="p-4 space-y-1.5 text-xs">
                      <div className="font-bold text-slate-800">{label}</div>
                      <div className="text-slate-600">
                        <span className="font-semibold text-slate-900">{flight.flightNumber || '—'}</span> ·{' '}
                        <span dir="ltr">{flight.sector || '—'}</span> · PNR:{' '}
                        <span dir="ltr" className="font-mono font-semibold text-slate-900">
                          {flight.pnr || '—'}
                        </span>
                      </div>
                      <div className="text-slate-600">{flight.airport || '—'}</div>
                      <div dir="ltr" className="font-mono text-slate-700 tabular-nums">
                        {formatDisplayDate(flight.departureDate)} {flight.departureTime} →{' '}
                        {formatDisplayDate(flight.arrivalDate)} {flight.arrivalTime}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Accommodation */}
              <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-200 flex items-center gap-2 text-sm font-bold text-emerald-900">
                  <Building2 className="w-4 h-4 text-emerald-700" />
                  <span>{t(lang, 'verifyHotels')}</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="py-2 px-3 text-start">{t(lang, 'city')}</th>
                        <th className="py-2 px-3 text-start">{t(lang, 'hotelName')}</th>
                        <th className="py-2 px-3 text-start">{t(lang, 'checkIn')}</th>
                        <th className="py-2 px-3 text-start">{t(lang, 'checkOut')}</th>
                        <th className="py-2 px-3 text-center">{t(lang, 'nights')}</th>
                        <th className="py-2 px-3 text-start">{t(lang, 'roomType')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.accommodations.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-4 text-center text-slate-500">
                            —
                          </td>
                        </tr>
                      ) : (
                        data.accommodations.map((acc, idx) => (
                          <tr key={idx}>
                            <td className="py-2.5 px-3 font-semibold text-emerald-900">{acc.city}</td>
                            <td className="py-2.5 px-3 text-slate-900 font-medium">{acc.hotelName || '—'}</td>
                            <td dir="ltr" className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                              {formatDisplayDate(acc.checkInDate)}
                            </td>
                            <td dir="ltr" className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                              {formatDisplayDate(acc.checkOutDate)}
                            </td>
                            <td dir="ltr" className="py-2.5 px-3 font-mono text-center tabular-nums font-bold">
                              {acc.nights}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600">{acc.roomType || '—'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Transportation */}
              <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-200 flex items-center gap-2 text-sm font-bold text-emerald-900">
                  <Bus className="w-4 h-4 text-emerald-700" />
                  <span>{t(lang, 'verifyTransport')}</span>
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  {data.transportation.length === 0 ? (
                    <div className="p-4 text-center text-slate-500">—</div>
                  ) : (
                    data.transportation.map((trn, idx) => (
                      <div key={idx} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-slate-900">{trn.transporter || '—'}</div>
                          <div className="text-slate-600 mt-0.5">{trn.route || '—'}</div>
                        </div>
                        <div className="text-slate-700 font-medium">{trn.transportType || '—'}</div>
                      </div>
                    ))
                  )}
                </div>
              </section>

              {/* Passengers / Mutamers Details (Masked) */}
              <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-2 text-sm font-bold text-emerald-900">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-emerald-700" />
                    <span>{t(lang, 'verifyPilgrims')}</span>
                  </div>
                  {Array.isArray(data.pilgrims) && data.pilgrims.length > 0 && (
                    <span dir="ltr" className="text-xs font-mono font-semibold text-slate-500 tabular-nums">
                      {data.pilgrims.length}
                    </span>
                  )}
                </div>
                {!Array.isArray(data.pilgrims) ? (
                  <div className="p-5 text-xs text-slate-600 leading-relaxed">
                    {t(lang, 'verifyPilgrimsEmpty')}
                  </div>
                ) : data.pilgrims.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500">—</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <th className="py-2 px-3 text-center w-10">{t(lang, 'pilgrimSr')}</th>
                          <th className="py-2 px-3 text-start">{t(lang, 'pilgrimName')}</th>
                          <th className="py-2 px-3 text-start whitespace-nowrap">{t(lang, 'passportNumber')}</th>
                          <th className="py-2 px-3 text-start whitespace-nowrap">{t(lang, 'visaNumber')}</th>
                          <th className="py-2 px-3 text-start whitespace-nowrap">{t(lang, 'ageGroup')}</th>
                          <th className="py-2 px-3 text-start whitespace-nowrap">{t(lang, 'groupCode')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.pilgrims.map((p, idx) => {
                          const ageLabel =
                            p.ageGroup === 'Child'
                              ? t(lang, 'verifyAgeChild')
                              : p.ageGroup === 'Infant'
                                ? t(lang, 'verifyAgeInfant')
                                : t(lang, 'verifyAgeAdult');
                          return (
                            <tr key={`${p.order}-${idx}`} className="hover:bg-slate-50/70">
                              <td dir="ltr" className="py-2.5 px-3 text-center font-mono text-slate-500 tabular-nums">
                                {idx + 1}
                              </td>
                              <td className="py-2.5 px-3 font-semibold text-slate-900">
                                {p.pilgrimName}
                              </td>
                              <td dir="ltr" className="py-2.5 px-3 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                                {p.passportMasked || '—'}
                              </td>
                              <td dir="ltr" className="py-2.5 px-3 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                                {p.visaMasked || '—'}
                              </td>
                              <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                                <span>{ageLabel}</span>
                                {p.childWithoutBed && (
                                  <span className="ms-1.5 text-[11px] font-medium text-amber-700">
                                    ({t(lang, 'verifyNoBed')})
                                  </span>
                                )}
                              </td>
                              <td dir="ltr" className="py-2.5 px-3 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                                {p.groupCode || data.groupCode || '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Privacy Note */}
              <div className="flex items-start gap-2.5 p-4 rounded-xl bg-white border border-slate-200 text-xs text-slate-600">
                <Lock className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <p className="leading-relaxed">{t(lang, 'verifyPrivacyNote')}</p>
              </div>
            </>
          )}
        </div>
      </main>

      <footer className="bg-white border-t border-slate-200 px-4 py-4 text-center text-xs text-slate-500">
        {t(lang, 'verifyCheckedAt')} · {t(lang, 'mdLabel')}:{' '}
        {isRtl ? AGENCY_INFO.managingDirectorUr : AGENCY_INFO.managingDirector} ·{' '}
        <span dir="ltr" className="font-mono tabular-nums">
          {AGENCY_INFO.contact}
        </span>{' '}
        ·{' '}
        <span dir="ltr" className="font-mono tabular-nums">
          {AGENCY_INFO.contactPk}
        </span>
      </footer>
    </div>
  );
}
