import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Download,
  Printer,
  Pencil,
  ExternalLink,
} from 'lucide-react';
import { AGENCY_INFO, DEFAULT_URDU_INSTRUCTIONS } from '../constants/agency';
import { t } from '../i18n/translations';
import { exportVoucherPagesToPdf, triggerPrintVoucher } from '../lib/pdfExport';
import {
  buildVerifyUrl,
  calculateAgeFromDob,
  formatDisplayDate,
  formatHotelRouteSummary,
  getHotelStayLabel,
  statusLabel,
} from '../lib/utils';
import { AppLanguage, BookingFormState, PilgrimEntry } from '../types/booking';

interface VoucherA4PreviewProps {
  booking: BookingFormState;
  uiLang: AppLanguage;
  onBackToEdit: () => void;
  onBackToList: () => void;
  onOpenVerifyRoute: (verificationId: string) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

interface VoucherPageDescriptor {
  isFirstPage: boolean;
  showClosingSections: boolean;
  pilgrimRows: Array<{ pilgrim: PilgrimEntry; sr: number }>;
  showPilgrimHeader: boolean;
}

/**
 * Smart page planner:
 * - Small bookings (<= 3 pilgrims, e.g. family voucher): everything INCLUDING the
 *   9-point Urdu ضروری ہدایات fits comfortably on 1 balanced A4 page.
 * - Medium/large bookings (4–50+ pilgrims): Page 1 cleanly presents service summary,
 *   flights, Makkah->Madinah->Makkah hotels, transport, and up to 11 pilgrims;
 *   continuation pages repeat the pilgrim headers (26 rows per page) and place
 *   Remarks, Agency Contacts, and ضروری ہدایات cleanly at the bottom of the last page.
 */
function buildPages(pilgrims: PilgrimEntry[], hotelCount: number): VoucherPageDescriptor[] {
  const indexed = pilgrims.map((pilgrim, idx) => ({ pilgrim, sr: idx + 1 }));
  const extraHotelRows = Math.max(0, hotelCount - 3);
  const singlePageLimit = Math.max(0, 3 - extraHotelRows);

  if (indexed.length <= singlePageLimit) {
    return [
      {
        isFirstPage: true,
        showClosingSections: true,
        pilgrimRows: indexed,
        showPilgrimHeader: true,
      },
    ];
  }

  const firstPageCap = Math.max(5, 10 - extraHotelRows);
  const contPageCap = 22;
  const lastPageWithClosingCap = 11;

  const pages: VoucherPageDescriptor[] = [];
  pages.push({
    isFirstPage: true,
    showClosingSections: false,
    pilgrimRows: indexed.slice(0, firstPageCap),
    showPilgrimHeader: true,
  });

  let cursor = firstPageCap;
  while (cursor < indexed.length) {
    const remaining = indexed.length - cursor;
    if (remaining <= lastPageWithClosingCap) {
      pages.push({
        isFirstPage: false,
        showClosingSections: true,
        pilgrimRows: indexed.slice(cursor),
        showPilgrimHeader: true,
      });
      return pages;
    }
    pages.push({
      isFirstPage: false,
      showClosingSections: false,
      pilgrimRows: indexed.slice(cursor, cursor + contPageCap),
      showPilgrimHeader: true,
    });
    cursor += contPageCap;
  }

  // Remaining closing sections on a fresh clean page if Page 1 ended exactly on capacity
  pages.push({
    isFirstPage: false,
    showClosingSections: true,
    pilgrimRows: [],
    showPilgrimHeader: false,
  });
  return pages;
}

const FONT_MONO = '"IBM Plex Mono", "Courier New", monospace';
const FONT_URDU = '"Noto Nastaliq Urdu", "Noto Sans Arabic", serif';

/**
 * Isolated classic emerald-green A4 Umrah voucher sheet renderer.
 * Every cell uses balanced padding and separate borders for razor-sharp html2canvas PDF export
 * and native browser print parity, plus the 9-point Urdu ضروری ہدایات on every final page.
 */
export function VoucherA4Sheets({
  booking,
  voucherLang,
  qrDataUrl,
}: {
  booking: BookingFormState;
  voucherLang: AppLanguage;
  qrDataUrl: string;
}) {
  const isRtl = voucherLang === 'ur';
  const pages = useMemo(
    () => buildPages(booking.pilgrims, booking.accommodations.length),
    [booking.pilgrims, booking.accommodations.length]
  );
  const totalPages = pages.length;

  const customAgencyName = (booking.agencyName || '').trim();
  const isDefaultAgency = !customAgencyName || customAgencyName === AGENCY_INFO.name;
  const agencyDisplayName = isDefaultAgency
    ? isRtl
      ? AGENCY_INFO.nameUr
      : AGENCY_INFO.name
    : customAgencyName;
  const mdDisplayName = isRtl ? AGENCY_INFO.managingDirectorUr : AGENCY_INFO.managingDirector;
  const officeDisplay = isRtl ? AGENCY_INFO.officeUr : AGENCY_INFO.office;
  const hotelRoute = formatHotelRouteSummary(booking.accommodations);
  const totalHotelNights = booking.accommodations.reduce((sum, a) => sum + (Number(a.nights) || 0), 0);

  const urduText = (booking.urduInstructions ?? DEFAULT_URDU_INSTRUCTIONS).trim();
  const urduLines = urduText
    ? urduText
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.length > 0)
    : [];

  const renderHeader = (pageNumber: number) => (
    <div
      style={{
        display: 'table',
        width: '100%',
        paddingBottom: '6px',
        marginBottom: '7px',
        borderBottom: '2.5px solid #065f46',
        boxSizing: 'border-box',
      }}
    >
      {/* Left: Logo + Agency Name */}
      <div style={{ display: 'table-cell', verticalAlign: 'middle', width: '53%', paddingRight: isRtl ? '0' : '10px', paddingLeft: isRtl ? '10px' : '0' }}>
        <div style={{ display: 'table', width: '100%' }}>
          <div style={{ display: 'table-cell', verticalAlign: 'middle', width: '84px' }}>
            <img
              src={AGENCY_INFO.logoUrl}
              alt={agencyDisplayName}
              crossOrigin="anonymous"
              referrerPolicy="no-referrer"
              style={{ height: '50px', width: 'auto', objectFit: 'contain', display: 'block' }}
            />
          </div>
          <div style={{ display: 'table-cell', verticalAlign: 'middle', paddingLeft: isRtl ? '0' : '10px', paddingRight: isRtl ? '10px' : '0' }}>
            <div
              style={{
                fontSize: isRtl ? '16px' : '15.5px',
                fontWeight: 800,
                color: '#064e3b',
                lineHeight: 1.25,
                letterSpacing: isRtl ? '0' : '-0.01em',
              }}
            >
              {agencyDisplayName}
            </div>
            <div
              style={{
                fontSize: '9.5px',
                fontWeight: 700,
                color: '#0d9488',
                marginTop: '2px',
                letterSpacing: isRtl ? '0' : '0.06em',
              }}
            >
              {t(voucherLang, 'pdfVoucherTitle')}
            </div>
            <div style={{ fontSize: '8px', color: '#334155', marginTop: '3px', lineHeight: 1.38 }}>
              {t(voucherLang, 'mdLabel')}: {mdDisplayName} ·{' '}
              <span dir="ltr" style={{ fontFamily: FONT_MONO, fontWeight: 600 }}>
                {AGENCY_INFO.contact}
              </span>{' '}
              ·{' '}
              <span dir="ltr" style={{ fontFamily: FONT_MONO, fontWeight: 600 }}>
                {AGENCY_INFO.contactPk}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Center: Voucher Metadata Card */}
      <div style={{ display: 'table-cell', verticalAlign: 'middle', width: '34%', paddingRight: isRtl ? '0' : '10px', paddingLeft: isRtl ? '10px' : '0' }}>
        <table style={{ borderTop: '1px solid #065f46', borderLeft: '1px solid #065f46', backgroundColor: '#f0fdf4' }}>
          <tbody>
            <tr>
              <td
                style={{
                  borderRight: 'none',
                  borderBottom: '1px solid #bbf7d0',
                  padding: '3px 7px 5px 7px',
                  fontSize: '8.4px',
                  fontWeight: 700,
                  color: '#064e3b',
                  whiteSpace: 'nowrap',
                }}
              >
                {t(voucherLang, 'voucherNumber')}
              </td>
              <td
                dir="ltr"
                style={{
                  borderRight: '1px solid #065f46',
                  borderBottom: '1px solid #bbf7d0',
                  padding: '3px 7px 5px 7px',
                  fontSize: '8.8px',
                  fontFamily: FONT_MONO,
                  fontWeight: 700,
                  color: '#0f172a',
                  textAlign: 'right',
                  whiteSpace: 'nowrap',
                }}
              >
                {booking.voucherNumber}
              </td>
            </tr>
            <tr>
              <td
                style={{
                  borderRight: 'none',
                  borderBottom: '1px solid #bbf7d0',
                  padding: '3px 7px 5px 7px',
                  fontSize: '8.4px',
                  fontWeight: 700,
                  color: '#064e3b',
                  whiteSpace: 'nowrap',
                }}
              >
                {t(voucherLang, 'creationDate')}
              </td>
              <td
                dir="ltr"
                style={{
                  borderRight: '1px solid #065f46',
                  borderBottom: '1px solid #bbf7d0',
                  padding: '3px 7px 5px 7px',
                  fontSize: '8.4px',
                  fontFamily: FONT_MONO,
                  color: '#0f172a',
                  textAlign: 'right',
                  whiteSpace: 'nowrap',
                }}
              >
                {formatDisplayDate(booking.creationDate)}
              </td>
            </tr>
            <tr>
              <td
                style={{
                  borderRight: 'none',
                  borderBottom: '1px solid #065f46',
                  padding: '3px 7px 5px 7px',
                  fontSize: '8.4px',
                  fontWeight: 700,
                  color: '#064e3b',
                  whiteSpace: 'nowrap',
                }}
              >
                {pageNumber > 1 ? t(voucherLang, 'groupCode') : t(voucherLang, 'bookingStatus')}
              </td>
              <td
                style={{
                  borderRight: '1px solid #065f46',
                  borderBottom: '1px solid #065f46',
                  padding: '3px 7px 5px 7px',
                  fontSize: '8.6px',
                  fontWeight: 700,
                  color: '#047857',
                  textAlign: 'right',
                  whiteSpace: 'nowrap',
                }}
              >
                {pageNumber > 1 ? booking.groupCode || '—' : statusLabel(booking.status, voucherLang)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Upper-Right: Unique QR Code */}
      <div style={{ display: 'table-cell', verticalAlign: 'middle', width: '13%', textAlign: 'center' }}>
        <div
          style={{
            display: 'inline-block',
            border: '1px solid #065f46',
            padding: '3px 3px 4px 3px',
            backgroundColor: '#ffffff',
          }}
        >
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt="Booking Verification QR"
              style={{ width: '58px', height: '58px', display: 'block' }}
            />
          ) : (
            <div style={{ width: '58px', height: '58px', backgroundColor: '#f1f5f9' }} />
          )}
          <div
            style={{
              fontSize: '7px',
              fontWeight: 700,
              color: '#065f46',
              marginTop: '2px',
              lineHeight: 1.2,
              textAlign: 'center',
            }}
          >
            {t(voucherLang, 'pdfQrCaption')}
          </div>
        </div>
      </div>
    </div>
  );

  const renderSectionBar = (left: string, right?: string) => (
    <div className="voucher-section-title">
      <div className="voucher-section-title-left">{left}</div>
      {right ? <div className="voucher-section-title-right">{right}</div> : null}
    </div>
  );

  const renderFooter = (pageNumber: number) => (
    <div style={{ marginTop: '6px', paddingTop: '5px', borderTop: '1.5px solid #065f46' }}>
      <div style={{ display: 'table', width: '100%', fontSize: '8px', color: '#1e293b' }}>
        <div style={{ display: 'table-cell', verticalAlign: 'middle' }}>
          <strong style={{ color: '#064e3b' }}>{agencyDisplayName}</strong> · {officeDisplay}
        </div>
        <div
          dir="ltr"
          style={{
            display: 'table-cell',
            verticalAlign: 'middle',
            textAlign: isRtl ? 'left' : 'right',
            fontFamily: FONT_MONO,
            fontWeight: 700,
            color: '#064e3b',
            whiteSpace: 'nowrap',
          }}
        >
          {t(voucherLang, 'pdfPageOf')
            .replace('{page}', String(pageNumber))
            .replace('{total}', String(totalPages))}
        </div>
      </div>
      <div style={{ fontSize: '7.3px', color: '#475569', marginTop: '2px', textAlign: 'center' }}>
        {t(voucherLang, 'pdfFooterNote')}
      </div>
    </div>
  );

  const renderPilgrimTable = (rows: Array<{ pilgrim: PilgrimEntry; sr: number }>) => (
    <table>
      <thead>
        <tr>
          <th style={{ width: '20px', textAlign: 'center', fontSize: '7px' }}>{t(voucherLang, 'pilgrimSr')}</th>
          <th style={{ textAlign: isRtl ? 'right' : 'left', fontSize: '7px' }}>
            {t(voucherLang, 'pilgrimName')} / {t(voucherLang, 'fatherName')}
          </th>
          <th style={{ width: '50px', textAlign: 'center', fontSize: '7px' }}>
            {t(voucherLang, 'gender')} / {t(voucherLang, 'age')}
          </th>
          <th style={{ width: '52px', textAlign: 'center', fontSize: '7px' }}>{t(voucherLang, 'nationality')}</th>
          <th style={{ width: '74px', textAlign: 'center', fontSize: '7px' }}>
            {t(voucherLang, 'passportNumber')} / Exp
          </th>
          <th style={{ width: '56px', textAlign: 'center', fontSize: '7px' }}>{t(voucherLang, 'dateOfBirth')}</th>
          <th style={{ width: '48px', textAlign: 'center', fontSize: '7px' }}>
            {t(voucherLang, 'ageGroup')} / Bed
          </th>
          <th style={{ width: '74px', textAlign: 'center', fontSize: '7px' }}>
            {t(voucherLang, 'visaNumber')} / Status
          </th>
          <th style={{ width: '56px', textAlign: 'center', fontSize: '7px' }}>{t(voucherLang, 'visaIssueDate')}</th>
          <th style={{ width: '60px', textAlign: 'center', fontSize: '7px' }}>{t(voucherLang, 'groupCode')}</th>
          <th style={{ width: '56px', textAlign: 'center', fontSize: '7px' }}>{t(voucherLang, 'mofaDate')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={11} style={{ textAlign: 'center', color: '#64748b', padding: '10px' }}>
              —
            </td>
          </tr>
        ) : (
          rows.map(({ pilgrim, sr }, i) => {
            const age = calculateAgeFromDob(pilgrim.dateOfBirth);
            const hasGenderOrAge = Boolean(pilgrim.gender) || age !== null;
            return (
              <tr key={pilgrim.id} style={{ backgroundColor: i % 2 === 1 ? '#f8fafc' : '#ffffff' }}>
                <td style={{ textAlign: 'center', fontFamily: FONT_MONO, fontSize: '7.4px' }}>{sr}</td>
                <td style={{ textAlign: isRtl ? 'right' : 'left', lineHeight: 1.25 }}>
                  <div style={{ fontWeight: 700, fontSize: '7.8px', color: '#0f172a' }}>
                    {pilgrim.pilgrimName}
                  </div>
                  {pilgrim.fatherName ? (
                    <div style={{ fontSize: '6.8px', color: '#475569', marginTop: '1px' }}>
                      {isRtl ? 'والد:' : 'S/O:'} {pilgrim.fatherName}
                    </div>
                  ) : null}
                </td>
                <td style={{ textAlign: 'center', fontSize: '7px', lineHeight: 1.25 }}>
                  {hasGenderOrAge ? (
                    <>
                      <div>{pilgrim.gender || '—'}</div>
                      {age !== null ? (
                        <div dir="ltr" style={{ fontFamily: FONT_MONO, fontSize: '6.7px', color: '#475569' }}>
                          {age} {isRtl ? 'سال' : 'yrs'}
                        </div>
                      ) : null}
                    </>
                  ) : (
                    '—'
                  )}
                </td>
                <td style={{ textAlign: 'center', fontSize: '7px' }}>{pilgrim.nationality || '—'}</td>
                <td dir="ltr" style={{ textAlign: 'center', fontFamily: FONT_MONO, lineHeight: 1.25 }}>
                  <div style={{ fontSize: '7.4px', fontWeight: 600 }}>{pilgrim.passportNumber || '—'}</div>
                  {pilgrim.passportExpiryDate ? (
                    <div style={{ fontSize: '6.5px', color: '#475569', marginTop: '1px' }}>
                      Exp: {pilgrim.passportExpiryDate}
                    </div>
                  ) : null}
                </td>
                <td dir="ltr" style={{ textAlign: 'center', fontFamily: FONT_MONO, fontSize: '7px' }}>
                  {pilgrim.dateOfBirth || '—'}
                </td>
                <td style={{ textAlign: 'center', fontSize: '7px', lineHeight: 1.25 }}>
                  <div>{pilgrim.ageGroup}</div>
                  <div
                    style={{
                      fontSize: '6.4px',
                      color: pilgrim.childWithoutBed ? '#b45309' : '#047857',
                      fontWeight: 600,
                    }}
                  >
                    {pilgrim.childWithoutBed
                      ? isRtl
                        ? 'بغیر بستر'
                        : 'No Bed'
                      : isRtl
                        ? 'بستر سمیت'
                        : 'With Bed'}
                  </div>
                </td>
                <td dir="ltr" style={{ textAlign: 'center', fontFamily: FONT_MONO, lineHeight: 1.25 }}>
                  <div style={{ fontSize: '7.2px', fontWeight: 600 }}>{pilgrim.visaNumber || '—'}</div>
                  {pilgrim.visaStatus ? (
                    <div style={{ fontSize: '6.5px', color: '#047857', marginTop: '1px' }}>
                      {pilgrim.visaStatus}
                    </div>
                  ) : null}
                </td>
                <td dir="ltr" style={{ textAlign: 'center', fontFamily: FONT_MONO, fontSize: '7px' }}>
                  {pilgrim.visaIssueDate || '—'}
                </td>
                <td dir="ltr" style={{ textAlign: 'center', fontFamily: FONT_MONO, fontSize: '6.9px' }}>
                  {pilgrim.groupCode || booking.groupCode || '—'}
                </td>
                <td dir="ltr" style={{ textAlign: 'center', fontFamily: FONT_MONO, fontSize: '7px' }}>
                  {pilgrim.mofaDate || '—'}
                </td>
              </tr>
            );
          })
        )}
      </tbody>
    </table>
  );

  return (
    <div>
      {pages.map((page, pageIdx) => {
        const pageNumber = pageIdx + 1;

        return (
          <article
            key={pageNumber}
            dir={isRtl ? 'rtl' : 'ltr'}
            className="voucher-a4-page"
            style={{
              margin: '0 auto 20px auto',
              boxShadow: '0 4px 20px rgba(15, 23, 42, 0.12)',
              border: '1px solid #cbd5e1',
            }}
          >
            <div>
              {renderHeader(pageNumber)}

              {page.isFirstPage && (
                <>
                  {/* 1. General Information About Service */}
                  <div style={{ marginBottom: '5px' }}>
                    {renderSectionBar(
                      t(voucherLang, 'pdfGeneralInfo'),
                      booking.bookingReference ? `Ref: ${booking.bookingReference}` : undefined
                    )}
                    <table>
                      <tbody>
                        <tr>
                          <td style={{ backgroundColor: '#f0fdf4', fontWeight: 700, color: '#064e3b', width: '17%' }}>
                            {t(voucherLang, 'groupHeadName')}
                          </td>
                          <td style={{ width: '33%', fontWeight: 700, color: '#0f172a' }}>
                            {booking.groupHeadName || '—'}
                          </td>
                          <td style={{ backgroundColor: '#f0fdf4', fontWeight: 700, color: '#064e3b', width: '19%' }}>
                            {t(voucherLang, 'groupHeadPhone')}
                          </td>
                          <td dir="ltr" style={{ width: '31%', fontFamily: FONT_MONO, fontWeight: 600, lineHeight: 1.3 }}>
                            <div>{booking.groupHeadPhone || '—'}</div>
                            {booking.groupHeadWhatsapp && booking.groupHeadWhatsapp !== booking.groupHeadPhone ? (
                              <div style={{ fontSize: '7.4px', color: '#047857' }}>
                                WA: {booking.groupHeadWhatsapp}
                              </div>
                            ) : null}
                          </td>
                        </tr>
                        <tr>
                          <td style={{ backgroundColor: '#f0fdf4', fontWeight: 700, color: '#064e3b' }}>
                            {t(voucherLang, 'groupCode')}
                          </td>
                          <td dir="ltr" style={{ fontFamily: FONT_MONO }}>
                            {booking.groupCode || '—'}
                          </td>
                          <td style={{ backgroundColor: '#f0fdf4', fontWeight: 700, color: '#064e3b' }}>
                            {t(voucherLang, 'ziyarat')}
                          </td>
                          <td>{booking.ziyarat || '—'}</td>
                        </tr>
                        <tr>
                          <td style={{ backgroundColor: '#f0fdf4', fontWeight: 700, color: '#064e3b' }}>
                            {t(voucherLang, 'arrivalDate')}
                          </td>
                          <td dir="ltr" style={{ fontFamily: FONT_MONO }}>
                            {formatDisplayDate(booking.arrivalDate)}
                          </td>
                          <td style={{ backgroundColor: '#f0fdf4', fontWeight: 700, color: '#064e3b' }}>
                            {t(voucherLang, 'departureDate')}
                          </td>
                          <td dir="ltr" style={{ fontFamily: FONT_MONO }}>
                            {formatDisplayDate(booking.departureDate)}
                          </td>
                        </tr>
                        <tr>
                          <td style={{ backgroundColor: '#f0fdf4', fontWeight: 700, color: '#064e3b' }}>
                            {t(voucherLang, 'totalNights')}
                          </td>
                          <td dir="ltr" style={{ fontFamily: FONT_MONO, fontWeight: 700 }}>
                            {booking.totalNights}
                          </td>
                          <td style={{ backgroundColor: '#f0fdf4', fontWeight: 700, color: '#064e3b' }}>
                            {t(voucherLang, 'totalCount')}
                          </td>
                          <td>
                            <strong dir="ltr" style={{ fontFamily: FONT_MONO }}>
                              {booking.totalPilgrims}
                            </strong>{' '}
                            <span style={{ color: '#475569', fontSize: '8.3px' }}>
                              ({t(voucherLang, 'adults')}: {booking.adults} · {t(voucherLang, 'children')}:{' '}
                              {booking.children} · {t(voucherLang, 'infants')}: {booking.infants})
                            </span>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* 2. Departure Flight */}
                  <div style={{ marginBottom: '5px' }}>
                    {renderSectionBar(
                      t(voucherLang, 'pdfDepartureFlight'),
                      booking.departureFlight.airlineName || undefined
                    )}
                    <table>
                      <thead>
                        <tr>
                          <th>{t(voucherLang, 'airport')}</th>
                          <th>{t(voucherLang, 'sector')}</th>
                          <th>{t(voucherLang, 'flightNumber')}</th>
                          <th>{t(voucherLang, 'departureDate')}</th>
                          <th>{t(voucherLang, 'departureTime')}</th>
                          <th>{t(voucherLang, 'arrivalDate')}</th>
                          <th>{t(voucherLang, 'arrivalTime')}</th>
                          <th>{t(voucherLang, 'pnr')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr style={{ textAlign: 'center' }}>
                          <td>{booking.departureFlight.airport || '—'}</td>
                          <td dir="ltr" style={{ fontWeight: 700 }}>
                            {booking.departureFlight.sector || '—'}
                          </td>
                          <td dir="ltr" style={{ fontFamily: FONT_MONO, fontWeight: 700 }}>
                            {booking.departureFlight.flightNumber || '—'}
                          </td>
                          <td dir="ltr" style={{ fontFamily: FONT_MONO }}>
                            {formatDisplayDate(booking.departureFlight.departureDate)}
                          </td>
                          <td dir="ltr" style={{ fontFamily: FONT_MONO }}>
                            {booking.departureFlight.departureTime || '—'}
                          </td>
                          <td dir="ltr" style={{ fontFamily: FONT_MONO }}>
                            {formatDisplayDate(booking.departureFlight.arrivalDate)}
                          </td>
                          <td dir="ltr" style={{ fontFamily: FONT_MONO }}>
                            {booking.departureFlight.arrivalTime || '—'}
                          </td>
                          <td dir="ltr" style={{ fontFamily: FONT_MONO, fontWeight: 700, color: '#064e3b' }}>
                            {booking.departureFlight.pnr || '—'}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* 3. Return Flight */}
                  <div style={{ marginBottom: '5px' }}>
                    {renderSectionBar(
                      t(voucherLang, 'pdfReturnFlight'),
                      booking.returnFlight.airlineName || undefined
                    )}
                    <table>
                      <thead>
                        <tr>
                          <th>{t(voucherLang, 'airport')}</th>
                          <th>{t(voucherLang, 'sector')}</th>
                          <th>{t(voucherLang, 'flightNumber')}</th>
                          <th>{t(voucherLang, 'departureDate')}</th>
                          <th>{t(voucherLang, 'departureTime')}</th>
                          <th>{t(voucherLang, 'arrivalDate')}</th>
                          <th>{t(voucherLang, 'arrivalTime')}</th>
                          <th>{t(voucherLang, 'pnr')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr style={{ textAlign: 'center' }}>
                          <td>{booking.returnFlight.airport || '—'}</td>
                          <td dir="ltr" style={{ fontWeight: 700 }}>
                            {booking.returnFlight.sector || '—'}
                          </td>
                          <td dir="ltr" style={{ fontFamily: FONT_MONO, fontWeight: 700 }}>
                            {booking.returnFlight.flightNumber || '—'}
                          </td>
                          <td dir="ltr" style={{ fontFamily: FONT_MONO }}>
                            {formatDisplayDate(booking.returnFlight.departureDate)}
                          </td>
                          <td dir="ltr" style={{ fontFamily: FONT_MONO }}>
                            {booking.returnFlight.departureTime || '—'}
                          </td>
                          <td dir="ltr" style={{ fontFamily: FONT_MONO }}>
                            {formatDisplayDate(booking.returnFlight.arrivalDate)}
                          </td>
                          <td dir="ltr" style={{ fontFamily: FONT_MONO }}>
                            {booking.returnFlight.arrivalTime || '—'}
                          </td>
                          <td dir="ltr" style={{ fontFamily: FONT_MONO, fontWeight: 700, color: '#064e3b' }}>
                            {booking.returnFlight.pnr || '—'}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* 4. Accommodation Details (Makkah -> Madinah -> Makkah split stay) */}
                  <div style={{ marginBottom: '5px' }}>
                    {renderSectionBar(
                      t(voucherLang, 'pdfAccommodation'),
                      hotelRoute ? `${hotelRoute} · ${totalHotelNights} ${t(voucherLang, 'nights')}` : undefined
                    )}
                    <table>
                      <thead>
                        <tr>
                          <th style={{ width: '28px', textAlign: 'center' }}>#</th>
                          <th style={{ width: '92px' }}>{t(voucherLang, 'pkg')}</th>
                          <th style={{ width: '96px' }}>{t(voucherLang, 'city')}</th>
                          <th style={{ textAlign: isRtl ? 'right' : 'left' }}>{t(voucherLang, 'hotelName')}</th>
                          <th style={{ width: '74px' }}>{t(voucherLang, 'checkIn')}</th>
                          <th style={{ width: '74px' }}>{t(voucherLang, 'checkOut')}</th>
                          <th style={{ width: '40px' }}>{t(voucherLang, 'nights')}</th>
                          <th style={{ width: '72px' }}>{t(voucherLang, 'roomType')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {booking.accommodations.length === 0 ? (
                          <tr>
                            <td colSpan={8} style={{ textAlign: 'center', color: '#64748b', padding: '8px' }}>
                              —
                            </td>
                          </tr>
                        ) : (
                          booking.accommodations.map((acc, i) => (
                            <tr key={acc.id} style={{ backgroundColor: i % 2 === 1 ? '#f8fafc' : '#ffffff' }}>
                              <td style={{ textAlign: 'center', fontFamily: FONT_MONO, fontWeight: 700, color: '#065f46' }}>
                                {i + 1}
                              </td>
                              <td style={{ textAlign: 'center' }}>{acc.packageName || '—'}</td>
                              <td style={{ textAlign: 'center', fontWeight: 700, color: '#065f46' }}>
                                {getHotelStayLabel(booking.accommodations, i, voucherLang)}
                              </td>
                              <td style={{ fontWeight: 600, textAlign: isRtl ? 'right' : 'left' }}>
                                {acc.hotelName || '—'}
                              </td>
                              <td dir="ltr" style={{ textAlign: 'center', fontFamily: FONT_MONO }}>
                                {formatDisplayDate(acc.checkInDate)}
                              </td>
                              <td dir="ltr" style={{ textAlign: 'center', fontFamily: FONT_MONO }}>
                                {formatDisplayDate(acc.checkOutDate)}
                              </td>
                              <td dir="ltr" style={{ textAlign: 'center', fontFamily: FONT_MONO, fontWeight: 700 }}>
                                {acc.nights}
                              </td>
                              <td style={{ textAlign: 'center' }}>{acc.roomType || '—'}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* 5. Transportation Details */}
                  <div style={{ marginBottom: '5px' }}>
                    {renderSectionBar(t(voucherLang, 'pdfTransportation'))}
                    <table>
                      <thead>
                        <tr>
                          <th style={{ width: '28%' }}>{t(voucherLang, 'transporter')}</th>
                          <th style={{ width: '48%' }}>{t(voucherLang, 'transportRoute')}</th>
                          <th style={{ width: '24%' }}>{t(voucherLang, 'transportType')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {booking.transportation.length === 0 ||
                        booking.transportation.every(
                          (trn) => !trn.transporter.trim() && !trn.route.trim() && !trn.transportType.trim()
                        ) ? (
                          <tr>
                            <td colSpan={3} style={{ textAlign: 'center', color: '#64748b', padding: '7px 8px 9px 8px' }}>
                              {t(voucherLang, 'noTransportRecorded')}
                            </td>
                          </tr>
                        ) : (
                          booking.transportation.map((trn, i) => (
                            <tr key={trn.id} style={{ backgroundColor: i % 2 === 1 ? '#f8fafc' : '#ffffff' }}>
                              <td style={{ fontWeight: 600 }}>{trn.transporter || '—'}</td>
                              <td>{trn.route || '—'}</td>
                              <td style={{ textAlign: 'center' }}>{trn.transportType || '—'}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {/* 6. Mutamers / Pilgrims Details (repeats header on continuation pages) */}
              {page.showPilgrimHeader && (
                <div style={{ marginBottom: '5px' }}>
                  {renderSectionBar(
                    page.isFirstPage
                      ? t(voucherLang, 'pdfPilgrims')
                      : t(voucherLang, 'pdfPilgrimsCont'),
                    `${t(voucherLang, 'totalCount')}: ${booking.pilgrims.length}`
                  )}
                  {renderPilgrimTable(page.pilgrimRows)}
                </div>
              )}

              {/* Closing Sections on the final page: Remarks + Agency Contacts + Urdu ضروری ہدایات */}
              {page.showClosingSections && (
                <>
                  <div style={{ marginBottom: '5px' }}>
                    {renderSectionBar(t(voucherLang, 'pdfRemarks'))}
                    <div
                      style={{
                        border: '1px solid #1e293b',
                        padding: '4px 8px 6px 8px',
                        minHeight: '24px',
                        fontSize: '8.4px',
                        whiteSpace: 'pre-wrap',
                        lineHeight: 1.4,
                        backgroundColor: '#ffffff',
                        color: '#0f172a',
                      }}
                    >
                      {booking.remarks || '—'}
                    </div>
                  </div>

                  <div style={{ marginBottom: '6px' }}>
                    {renderSectionBar(t(voucherLang, 'pdfAgencyContacts'))}
                    <table>
                      <tbody>
                        <tr>
                          <td style={{ width: '17%', backgroundColor: '#f0fdf4', fontWeight: 700, color: '#064e3b' }}>
                            {t(voucherLang, 'verifyAgency')}
                          </td>
                          <td style={{ width: '33%', fontWeight: 700, color: '#064e3b' }}>
                            {agencyDisplayName}
                          </td>
                          <td style={{ width: '17%', backgroundColor: '#f0fdf4', fontWeight: 700, color: '#064e3b' }}>
                            {t(voucherLang, 'mdLabel')}
                          </td>
                          <td style={{ width: '33%', fontWeight: 600 }}>{mdDisplayName}</td>
                        </tr>
                        <tr>
                          <td style={{ backgroundColor: '#f0fdf4', fontWeight: 700, color: '#064e3b' }}>
                            {t(voucherLang, 'contactLabel')}
                          </td>
                          <td dir="ltr" style={{ fontFamily: FONT_MONO, fontWeight: 700, fontSize: '8.1px' }}>
                            {t(voucherLang, 'saudiContact')}: {AGENCY_INFO.contact}
                            <br />
                            {t(voucherLang, 'pakistanContact')}: {AGENCY_INFO.contactPk}
                          </td>
                          <td style={{ backgroundColor: '#f0fdf4', fontWeight: 700, color: '#064e3b' }}>
                            {t(voucherLang, 'officeLabel')}
                          </td>
                          <td>{officeDisplay}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* 9. ضروری ہدایات — Always displayed in RTL Urdu at the bottom of ALL PDF vouchers */}
                  {urduLines.length > 0 && (
                    <div dir="rtl" style={{ marginBottom: '2px' }}>
                      <div
                        style={{
                          backgroundColor: '#065f46',
                          color: '#ffffff',
                          border: '1px solid #064e3b',
                          borderBottom: 'none',
                          padding: '2px 10px 5px 10px',
                          textAlign: 'right',
                          fontFamily: FONT_URDU,
                          fontSize: '11px',
                          fontWeight: 700,
                          lineHeight: 1.65,
                        }}
                      >
                        ضروری ہدایات
                      </div>
                      <div
                        style={{
                          border: '1px solid #1e293b',
                          backgroundColor: '#f8fafc',
                          padding: '4px 10px 8px 10px',
                          textAlign: 'right',
                          fontFamily: FONT_URDU,
                          fontSize: '8.7px',
                          lineHeight: 1.9,
                          color: '#0f172a',
                        }}
                      >
                        {urduLines.map((line, idx) => (
                          <div
                            key={idx}
                            dir="rtl"
                            style={{
                              marginBottom: idx < urduLines.length - 1 ? '1px' : '0',
                              textAlign: 'right',
                            }}
                          >
                            {line}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {renderFooter(pageNumber)}
          </article>
        );
      })}
    </div>
  );
}

export function VoucherA4Preview({
  booking,
  uiLang,
  onBackToEdit,
  onBackToList,
  onOpenVerifyRoute,
  onNotify,
}: VoucherA4PreviewProps) {
  const sheetsRef = useRef<HTMLDivElement | null>(null);
  const [voucherLang, setVoucherLang] = useState<AppLanguage>(booking.language || uiLang);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [exporting, setExporting] = useState(false);

  const verifyUrl = useMemo(() => buildVerifyUrl(booking.verificationId), [booking.verificationId]);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(verifyUrl, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 240,
      color: {
        dark: '#064e3b',
        light: '#ffffff',
      },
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

  async function handleDownload() {
    if (!sheetsRef.current) return;
    setExporting(true);
    try {
      await exportVoucherPagesToPdf(
        sheetsRef.current,
        `${booking.voucherNumber}_${booking.groupHeadName || 'Umrah_Voucher'}.pdf`
      );
      onNotify(
        'success',
        uiLang === 'ur' ? 'A4 پی ڈی ایف ڈاؤن لوڈ ہو گئی۔' : 'A4 PDF downloaded successfully.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'PDF export failed.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Preview Toolbar (hidden when printing) */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onBackToEdit}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <Pencil className="w-3.5 h-3.5" />
            {t(uiLang, 'backToForm')}
          </button>
          <button
            type="button"
            onClick={onBackToList}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {t(uiLang, 'backToList')}
          </button>
          {booking.id && (
            <button
              type="button"
              onClick={() => onOpenVerifyRoute(booking.verificationId)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {t(uiLang, 'pdfQrCaption')}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setVoucherLang('en')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                voucherLang === 'en' ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              English PDF
            </button>
            <button
              type="button"
              onClick={() => setVoucherLang('ur')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                voucherLang === 'ur' ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              اردو PDF
            </button>
          </div>
          <button
            type="button"
            onClick={triggerPrintVoucher}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            {t(uiLang, 'printPdf')}
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? t(uiLang, 'downloadingPdf') : t(uiLang, 'downloadPdf')}
          </button>
        </div>
      </div>

      {/* Warning notice if unsaved */}
      {!booking.id && (
        <div className="no-print bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5 text-xs text-amber-900">
          {uiLang === 'ur'
            ? 'یہ ڈرافٹ ابھی محفوظ نہیں ہوا۔ کیو آر کوڈ کے فعال لنک کے لیے براہ کرم پہلے بکنگ محفوظ کریں۔'
            : 'This draft has not been saved yet. Save the booking before printing so the QR code resolves online.'}
        </div>
      )}

      {/* A4 Pages Preview Canvas */}
      <div className="print-only-root overflow-x-auto pb-8">
        <div ref={sheetsRef}>
          <VoucherA4Sheets booking={booking} voucherLang={voucherLang} qrDataUrl={qrDataUrl} />
        </div>
      </div>
    </div>
  );
}
