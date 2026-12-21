import { AGENCY_INFO } from '../constants/agency';
import { t } from '../i18n/translations';
import { calculateAgeFromDob, formatDisplayDate, statusLabel } from '../lib/utils';
import { AppLanguage, BookingFormState, PilgrimEntry } from '../types/booking';

interface AirportManifestSheetProps {
  booking: BookingFormState;
  lang: AppLanguage;
  staffEmail: string;
}

const FONT_MONO = '"IBM Plex Mono", "Courier New", monospace';

interface ManifestPage {
  isFirst: boolean;
  rows: Array<{ p: PilgrimEntry; sr: number }>;
}

function buildManifestPages(pilgrims: PilgrimEntry[]): ManifestPage[] {
  const indexed = pilgrims.map((p, idx) => ({ p, sr: idx + 1 }));
  const firstCap = 17;
  const contCap = 26;

  if (indexed.length <= firstCap) {
    return [{ isFirst: true, rows: indexed }];
  }

  const pages: ManifestPage[] = [{ isFirst: true, rows: indexed.slice(0, firstCap) }];
  let cursor = firstCap;
  while (cursor < indexed.length) {
    pages.push({ isFirst: false, rows: indexed.slice(cursor, cursor + contCap) });
    cursor += contCap;
  }
  return pages;
}

export function AirportManifestSheet({ booking, lang, staffEmail }: AirportManifestSheetProps) {
  const isRtl = lang === 'ur';
  const pages = buildManifestPages(booking.pilgrims);
  const totalPages = pages.length;

  const makkahHotels = booking.accommodations.filter((a) => a.city === 'Makkah');
  const madinahHotels = booking.accommodations.filter((a) => a.city === 'Madinah');
  const makkahLabel =
    makkahHotels.length > 0
      ? makkahHotels.map((h) => `${h.hotelName || '—'} (${h.nights}N)`).join(' · ')
      : '—';
  const madinahLabel =
    madinahHotels.length > 0
      ? madinahHotels.map((h) => `${h.hotelName || '—'} (${h.nights}N)`).join(' · ')
      : '—';
  const roomDetails = Array.from(
    new Set(booking.accommodations.map((a) => a.roomType).filter((v) => v && v.trim()))
  ).join(', ') || '—';

  const printedAt = new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <>
      {pages.map((page, pageIdx) => (
        <div
          key={pageIdx}
          dir={isRtl ? 'rtl' : 'ltr'}
          className="manifest-a4-page"
        >
          <div>
            {/* Header */}
            <div
              style={{
                display: 'table',
                width: '100%',
                borderBottom: '2px solid #065f46',
                paddingBottom: '6px',
                marginBottom: '8px',
              }}
            >
              <div style={{ display: 'table-cell', verticalAlign: 'middle', width: '62%' }}>
                <div style={{ display: 'table' }}>
                  <div style={{ display: 'table-cell', verticalAlign: 'middle', width: '62px' }}>
                    <img
                      src={AGENCY_INFO.logoUrl}
                      alt={AGENCY_INFO.name}
                      crossOrigin="anonymous"
                      referrerPolicy="no-referrer"
                      style={{ height: '40px', width: 'auto', display: 'block' }}
                    />
                  </div>
                  <div style={{ display: 'table-cell', verticalAlign: 'middle', paddingLeft: isRtl ? '0' : '10px', paddingRight: isRtl ? '10px' : '0' }}>
                    <div style={{ fontSize: '14px', fontWeight: 800, color: '#064e3b' }}>
                      {isRtl ? AGENCY_INFO.nameUr : AGENCY_INFO.name}
                    </div>
                    <div style={{ fontSize: '9px', fontWeight: 700, color: '#0d9488', letterSpacing: '0.04em' }}>
                      {isRtl
                        ? 'مجاز ایئرپورٹ تصدیق اور مسافروں کا مینی فیسٹ (خفیہ ریکارڈ)'
                        : 'AUTHORIZED AIRPORT VERIFICATION & PASSENGER MANIFEST (CONFIDENTIAL)'}
                    </div>
                  </div>
                </div>
              </div>
              <div
                style={{
                  display: 'table-cell',
                  verticalAlign: 'middle',
                  textAlign: isRtl ? 'left' : 'right',
                  width: '38%',
                  fontSize: '8.5px',
                  color: '#1e293b',
                }}
              >
                <div>
                  <strong>{t(lang, 'voucherNumber')}:</strong>{' '}
                  <span dir="ltr" style={{ fontFamily: FONT_MONO, fontWeight: 700 }}>
                    {booking.voucherNumber}
                  </span>
                </div>
                <div>
                  <strong>{t(lang, 'bookingReference')}:</strong>{' '}
                  <span dir="ltr" style={{ fontFamily: FONT_MONO }}>
                    {booking.bookingReference || '—'}
                  </span>
                </div>
                <div>
                  <strong>{t(lang, 'verifyStatus')}:</strong> {statusLabel(booking.status, lang)} ·{' '}
                  <strong>{t(lang, 'totalCount')}:</strong>{' '}
                  <span style={{ fontFamily: FONT_MONO, fontWeight: 700 }}>{booking.pilgrims.length}</span>
                </div>
              </div>
            </div>

            {/* First-page Booking & Group Head Summary */}
            {page.isFirst && (
              <div style={{ marginBottom: '8px' }}>
                <table style={{ marginBottom: '6px' }}>
                  <tbody>
                    <tr>
                      <th colSpan={6} style={{ textAlign: isRtl ? 'right' : 'left', padding: '3px 6px' }}>
                        {t(lang, 'verifySecBooking')}
                      </th>
                    </tr>
                    <tr>
                      <td style={{ width: '16%' }}><strong>{t(lang, 'creationDate')}:</strong> <span dir="ltr" style={{ fontFamily: FONT_MONO }}>{formatDisplayDate(booking.creationDate)}</span></td>
                      <td style={{ width: '16%' }}><strong>{t(lang, 'arrivalDate')}:</strong> <span dir="ltr" style={{ fontFamily: FONT_MONO }}>{formatDisplayDate(booking.arrivalDate)}</span></td>
                      <td style={{ width: '16%' }}><strong>{t(lang, 'departureDate')}:</strong> <span dir="ltr" style={{ fontFamily: FONT_MONO }}>{formatDisplayDate(booking.departureDate)}</span></td>
                      <td style={{ width: '18%' }}><strong>{t(lang, 'airlineName')}:</strong> {booking.departureFlight.airlineName || '—'}</td>
                      <td style={{ width: '17%' }}><strong>{t(lang, 'flightNumber')}:</strong> <span dir="ltr" style={{ fontFamily: FONT_MONO }}>{booking.departureFlight.flightNumber || '—'} / {booking.returnFlight.flightNumber || '—'}</span></td>
                      <td style={{ width: '17%' }}><strong>{t(lang, 'pnr')}:</strong> <span dir="ltr" style={{ fontFamily: FONT_MONO }}>{booking.departureFlight.pnr || '—'}</span></td>
                    </tr>
                    <tr>
                      <td colSpan={2}><strong>{t(lang, 'verifyDeparture')}:</strong> <span dir="ltr">{booking.departureFlight.airport || '—'} ({booking.departureFlight.sector || '—'})</span></td>
                      <td colSpan={2}><strong>{t(lang, 'verifyReturn')}:</strong> <span dir="ltr">{booking.returnFlight.airport || '—'} ({booking.returnFlight.sector || '—'})</span></td>
                      <td colSpan={2}><strong>{t(lang, 'totalCount')}:</strong> {booking.totalPilgrims} ({t(lang, 'adults')}: {booking.adults} · {t(lang, 'children')}: {booking.children} · {t(lang, 'infants')}: {booking.infants})</td>
                    </tr>
                    <tr>
                      <td colSpan={2}><strong>{t(lang, 'verifyMakkahHotel')}:</strong> {makkahLabel}</td>
                      <td colSpan={2}><strong>{t(lang, 'verifyMadinahHotel')}:</strong> {madinahLabel}</td>
                      <td colSpan={2}><strong>{t(lang, 'verifyRoomDetails')}:</strong> {roomDetails}</td>
                    </tr>
                  </tbody>
                </table>

                <table>
                  <tbody>
                    <tr>
                      <th colSpan={5} style={{ textAlign: isRtl ? 'right' : 'left', padding: '3px 6px' }}>
                        {t(lang, 'verifySecGroupHead')}
                      </th>
                    </tr>
                    <tr>
                      <td style={{ width: '28%' }}><strong>{t(lang, 'groupHeadName')}:</strong> {booking.groupHeadName || '—'}</td>
                      <td style={{ width: '20%' }}><strong>{t(lang, 'verifyMobileNumber')}:</strong> <span dir="ltr" style={{ fontFamily: FONT_MONO }}>{booking.groupHeadPhone || '—'}</span></td>
                      <td style={{ width: '20%' }}><strong>{t(lang, 'verifyWhatsappNumber')}:</strong> <span dir="ltr" style={{ fontFamily: FONT_MONO }}>{booking.groupHeadWhatsapp || '—'}</span></td>
                      <td style={{ width: '18%' }}><strong>{t(lang, 'groupCode')}:</strong> <span dir="ltr" style={{ fontFamily: FONT_MONO }}>{booking.groupCode || '—'}</span></td>
                      <td style={{ width: '14%' }}><strong>{t(lang, 'verifyTotalMembers')}:</strong> <span style={{ fontFamily: FONT_MONO, fontWeight: 700 }}>{booking.pilgrims.length}</span></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}

            {/* Complete 13-Column Passengers Table */}
            <table>
              <thead>
                <tr>
                  <th style={{ width: '3%', textAlign: 'center' }}>{t(lang, 'pilgrimSr')}</th>
                  <th style={{ width: '14%', textAlign: isRtl ? 'right' : 'left' }}>{t(lang, 'pilgrimName')}</th>
                  <th style={{ width: '12%', textAlign: isRtl ? 'right' : 'left' }}>{t(lang, 'fatherName')}</th>
                  <th style={{ width: '5%', textAlign: 'center' }}>{t(lang, 'gender')}</th>
                  <th style={{ width: '4%', textAlign: 'center' }}>{t(lang, 'age')}</th>
                  <th style={{ width: '6%', textAlign: 'center' }}>{t(lang, 'ageGroup')}</th>
                  <th style={{ width: '7%', textAlign: 'center' }}>{t(lang, 'bedStatus')}</th>
                  <th style={{ width: '9%', textAlign: 'left' }}>{t(lang, 'passportNumber')}</th>
                  <th style={{ width: '8%', textAlign: 'center' }}>{t(lang, 'passportExpiryDate')}</th>
                  <th style={{ width: '7%', textAlign: 'center' }}>{t(lang, 'nationality')}</th>
                  <th style={{ width: '9%', textAlign: 'left' }}>{t(lang, 'visaNumber')}</th>
                  <th style={{ width: '7%', textAlign: 'center' }}>{t(lang, 'visaStatus')}</th>
                  <th style={{ width: '9%', textAlign: 'left' }}>{t(lang, 'groupCode')}</th>
                </tr>
              </thead>
              <tbody>
                {page.rows.length === 0 ? (
                  <tr>
                    <td colSpan={13} style={{ textAlign: 'center', padding: '12px', color: '#64748b' }}>
                      {t(lang, 'verifyPilgrimsEmpty')}
                    </td>
                  </tr>
                ) : (
                  page.rows.map(({ p, sr }) => {
                    const age = calculateAgeFromDob(p.dateOfBirth);
                    const cat =
                      p.ageGroup === 'Child'
                        ? t(lang, 'verifyAgeChild')
                        : p.ageGroup === 'Infant'
                          ? t(lang, 'verifyAgeInfant')
                          : t(lang, 'verifyAgeAdult');
                    return (
                      <tr key={p.id || sr} style={{ backgroundColor: sr % 2 === 0 ? '#f8fafc' : '#ffffff' }}>
                        <td dir="ltr" style={{ textAlign: 'center', fontFamily: FONT_MONO }}>{sr}</td>
                        <td style={{ fontWeight: 700, color: '#0f172a' }}>{p.pilgrimName}</td>
                        <td>{p.fatherName || '—'}</td>
                        <td style={{ textAlign: 'center' }}>{p.gender || '—'}</td>
                        <td dir="ltr" style={{ textAlign: 'center', fontFamily: FONT_MONO }}>{age !== null ? age : '—'}</td>
                        <td style={{ textAlign: 'center' }}>{cat}</td>
                        <td style={{ textAlign: 'center', color: p.childWithoutBed ? '#b45309' : '#065f46', fontWeight: 600 }}>
                          {p.childWithoutBed ? t(lang, 'withoutBed') : t(lang, 'withBed')}
                        </td>
                        <td dir="ltr" style={{ fontFamily: FONT_MONO }}>{p.passportNumber || '—'}</td>
                        <td dir="ltr" style={{ textAlign: 'center', fontFamily: FONT_MONO }}>{formatDisplayDate(p.passportExpiryDate || '')}</td>
                        <td style={{ textAlign: 'center' }}>{p.nationality || '—'}</td>
                        <td dir="ltr" style={{ fontFamily: FONT_MONO }}>{p.visaNumber || '—'}</td>
                        <td style={{ textAlign: 'center' }}>{p.visaStatus || '—'}</td>
                        <td dir="ltr" style={{ fontFamily: FONT_MONO }}>{p.groupCode || booking.groupCode || '—'}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Footer */}
          <div
            style={{
              display: 'table',
              width: '100%',
              borderTop: '1px solid #cbd5e1',
              paddingTop: '5px',
              marginTop: '6px',
              fontSize: '7.5px',
              color: '#475569',
            }}
          >
            <div style={{ display: 'table-cell', width: '75%' }}>
              {isRtl ? 'مجاز اسٹاف ایکسپورٹ:' : 'Exported by authorized staff:'}{' '}
              <span dir="ltr" style={{ fontFamily: FONT_MONO }}>{staffEmail}</span> ·{' '}
              <span dir="ltr" style={{ fontFamily: FONT_MONO }}>{printedAt}</span> ·{' '}
              {AGENCY_INFO.contact} · {AGENCY_INFO.contactPk}
            </div>
            <div style={{ display: 'table-cell', width: '25%', textAlign: isRtl ? 'left' : 'right', fontWeight: 700 }}>
              {t(lang, 'pdfPageOf')
                .replace('{page}', String(pageIdx + 1))
                .replace('{total}', String(totalPages))}
            </div>
          </div>
        </div>
      ))}
    </>
  );
}
