import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Download,
  Printer,
  Pencil,
  ExternalLink,
} from 'lucide-react';
import { AGENCY_INFO } from '../constants/agency';
import { t } from '../i18n/translations';
import { exportVoucherPagesToPdf, triggerPrintVoucher } from '../lib/pdfExport';
import { buildVerifyUrl, formatDisplayDate, statusLabel } from '../lib/utils';
import { AppLanguage, BookingFormState, PilgrimEntry } from '../types/booking';

interface VoucherA4PreviewProps {
  booking: BookingFormState;
  uiLang: AppLanguage;
  onBackToEdit: () => void;
  onBackToList: () => void;
  onOpenVerifyRoute: (verificationId: string) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

const FIRST_PAGE_PILGRIM_CAPACITY = 14;
const CONT_PAGE_PILGRIM_CAPACITY = 34;

function chunkPilgrims(
  pilgrims: PilgrimEntry[]
): Array<{ rows: Array<{ pilgrim: PilgrimEntry; sr: number }>; isFirstPage: boolean }> {
  if (pilgrims.length === 0) {
    return [{ rows: [], isFirstPage: true }];
  }
  const pages: Array<{ rows: Array<{ pilgrim: PilgrimEntry; sr: number }>; isFirstPage: boolean }> = [];
  const indexed = pilgrims.map((pilgrim, idx) => ({ pilgrim, sr: idx + 1 }));

  pages.push({
    rows: indexed.slice(0, FIRST_PAGE_PILGRIM_CAPACITY),
    isFirstPage: true,
  });

  let cursor = FIRST_PAGE_PILGRIM_CAPACITY;
  while (cursor < indexed.length) {
    pages.push({
      rows: indexed.slice(cursor, cursor + CONT_PAGE_PILGRIM_CAPACITY),
      isFirstPage: false,
    });
    cursor += CONT_PAGE_PILGRIM_CAPACITY;
  }
  return pages;
}

/**
 * Isolated classic emerald-green bordered A4 Umrah voucher sheet renderer.
 * Uses explicit hex RGB styles so both direct PDF export and browser Print-to-PDF
 * render cleanly with zero oklch issues, repeating headers, and intact rows.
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
  const pages = useMemo(() => chunkPilgrims(booking.pilgrims), [booking.pilgrims]);
  const totalPages = pages.length;

  const agencyDisplayName = isRtl ? AGENCY_INFO.nameUr : AGENCY_INFO.name;
  const mdDisplayName = isRtl ? AGENCY_INFO.managingDirectorUr : AGENCY_INFO.managingDirector;
  const officeDisplay = isRtl ? AGENCY_INFO.officeUr : AGENCY_INFO.office;

  const renderHeader = (pageNumber: number) => (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '10px',
        paddingBottom: '6pt',
        marginBottom: '6pt',
        borderBottom: '2pt solid #065f46',
      }}
    >
      {/* Left: Logo + Agency Name */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: '1 1 auto' }}>
        <img
          src={AGENCY_INFO.logoUrl}
          alt={AGENCY_INFO.name}
          crossOrigin="anonymous"
          referrerPolicy="no-referrer"
          style={{ height: '48pt', width: 'auto', objectFit: 'contain', display: 'block' }}
        />
        <div>
          <div
            style={{
              fontSize: isRtl ? '13pt' : '12.5pt',
              fontWeight: 800,
              color: '#064e3b',
              lineHeight: 1.15,
            }}
          >
            {agencyDisplayName}
          </div>
          <div style={{ fontSize: '8pt', fontWeight: 700, color: '#0d9488', marginTop: '1pt' }}>
            {t(voucherLang, 'pdfVoucherTitle')}
          </div>
          <div style={{ fontSize: '6.8pt', color: '#334155', marginTop: '1.5pt' }}>
            {t(voucherLang, 'mdLabel')}: {mdDisplayName} ·{' '}
            <span dir="ltr" style={{ fontFamily: 'IBM Plex Mono, monospace' }}>
              {AGENCY_INFO.contact}
            </span>
          </div>
        </div>
      </div>

      {/* Center: Voucher Metadata */}
      <div
        style={{
          border: '0.75pt solid #065f46',
          backgroundColor: '#f0fdf4',
          padding: '4pt 8pt',
          minWidth: '126pt',
          fontSize: '7.2pt',
          lineHeight: 1.35,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8pt' }}>
          <span style={{ color: '#064e3b', fontWeight: 700 }}>{t(voucherLang, 'voucherNumber')}:</span>
          <span
            dir="ltr"
            style={{ fontFamily: 'IBM Plex Mono, monospace', fontWeight: 700, color: '#000000' }}
          >
            {booking.voucherNumber}
          </span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8pt' }}>
          <span style={{ color: '#064e3b', fontWeight: 700 }}>{t(voucherLang, 'creationDate')}:</span>
          <span dir="ltr" style={{ fontFamily: 'IBM Plex Mono, monospace', color: '#000000' }}>
            {formatDisplayDate(booking.creationDate)}
          </span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8pt' }}>
          <span style={{ color: '#064e3b', fontWeight: 700 }}>{t(voucherLang, 'bookingStatus')}:</span>
          <span style={{ fontWeight: 700, color: '#047857' }}>
            {statusLabel(booking.status, voucherLang)}
          </span>
        </div>
        {pageNumber > 1 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8pt', marginTop: '1pt' }}>
            <span style={{ color: '#064e3b', fontWeight: 700 }}>{t(voucherLang, 'groupCode')}:</span>
            <span dir="ltr" style={{ fontFamily: 'IBM Plex Mono, monospace' }}>
              {booking.groupCode || '—'}
            </span>
          </div>
        )}
      </div>

      {/* Upper-Right: Unique QR Code */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          border: '0.75pt solid #1a1a1a',
          padding: '3pt',
          backgroundColor: '#ffffff',
          flexShrink: 0,
        }}
      >
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt="Booking Verification QR"
            style={{ width: '50pt', height: '50pt', display: 'block' }}
          />
        ) : (
          <div style={{ width: '50pt', height: '50pt', backgroundColor: '#f1f5f9' }} />
        )}
        <div
          style={{
            fontSize: '5.8pt',
            fontWeight: 700,
            color: '#065f46',
            marginTop: '1.5pt',
            textAlign: 'center',
          }}
        >
          {t(voucherLang, 'pdfQrCaption')}
        </div>
      </div>
    </div>
  );

  const renderFooter = (pageNumber: number) => (
    <div style={{ marginTop: '6pt', paddingTop: '4pt', borderTop: '1pt solid #065f46' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '6.8pt',
          color: '#1e293b',
          gap: '8pt',
        }}
      >
        <div>
          <strong style={{ color: '#064e3b' }}>{agencyDisplayName}</strong> · {officeDisplay}
        </div>
        <div dir="ltr" style={{ fontFamily: 'IBM Plex Mono, monospace', fontWeight: 700, whiteSpace: 'nowrap' }}>
          {t(voucherLang, 'pdfPageOf')
            .replace('{page}', String(pageNumber))
            .replace('{total}', String(totalPages))}
        </div>
      </div>
      <div style={{ fontSize: '6.2pt', color: '#475569', marginTop: '1.5pt', textAlign: 'center' }}>
        {t(voucherLang, 'pdfFooterNote')}
      </div>
    </div>
  );

  const renderPilgrimTable = (rows: Array<{ pilgrim: PilgrimEntry; sr: number }>) => (
    <table>
      <thead>
        <tr>
          <th style={{ width: '20pt', textAlign: 'center' }}>{t(voucherLang, 'pilgrimSr')}</th>
          <th style={{ textAlign: isRtl ? 'right' : 'left' }}>{t(voucherLang, 'pilgrimName')}</th>
          <th style={{ width: '64pt', textAlign: 'center' }}>{t(voucherLang, 'passportNumber')}</th>
          <th style={{ width: '54pt', textAlign: 'center' }}>{t(voucherLang, 'dateOfBirth')}</th>
          <th style={{ width: '40pt', textAlign: 'center' }}>{t(voucherLang, 'ageGroup')}</th>
          <th style={{ width: '32pt', textAlign: 'center' }}>CNB</th>
          <th style={{ width: '64pt', textAlign: 'center' }}>{t(voucherLang, 'visaNumber')}</th>
          <th style={{ width: '54pt', textAlign: 'center' }}>{t(voucherLang, 'visaIssueDate')}</th>
          <th style={{ width: '56pt', textAlign: 'center' }}>{t(voucherLang, 'groupCode')}</th>
          <th style={{ width: '54pt', textAlign: 'center' }}>{t(voucherLang, 'mofaDate')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={10} style={{ textAlign: 'center', color: '#475569', padding: '8pt' }}>
              —
            </td>
          </tr>
        ) : (
          rows.map(({ pilgrim, sr }, i) => (
            <tr key={pilgrim.id} style={{ backgroundColor: i % 2 === 1 ? '#f8fafc' : '#ffffff' }}>
              <td
                style={{
                  textAlign: 'center',
                  fontFamily: 'IBM Plex Mono, monospace',
                  fontSize: '7pt',
                }}
              >
                {sr}
              </td>
              <td style={{ fontWeight: 600, fontSize: '7.1pt', textAlign: isRtl ? 'right' : 'left' }}>
                {pilgrim.pilgrimName}
              </td>
              <td
                dir="ltr"
                style={{
                  textAlign: 'center',
                  fontFamily: 'IBM Plex Mono, monospace',
                  fontSize: '6.9pt',
                }}
              >
                {pilgrim.passportNumber || '—'}
              </td>
              <td
                dir="ltr"
                style={{
                  textAlign: 'center',
                  fontFamily: 'IBM Plex Mono, monospace',
                  fontSize: '6.7pt',
                }}
              >
                {pilgrim.dateOfBirth || '—'}
              </td>
              <td style={{ textAlign: 'center', fontSize: '6.9pt' }}>{pilgrim.ageGroup}</td>
              <td style={{ textAlign: 'center', fontSize: '6.9pt' }}>
                {pilgrim.childWithoutBed ? (isRtl ? 'ہاں' : 'Yes') : '—'}
              </td>
              <td
                dir="ltr"
                style={{
                  textAlign: 'center',
                  fontFamily: 'IBM Plex Mono, monospace',
                  fontSize: '6.8pt',
                }}
              >
                {pilgrim.visaNumber || '—'}
              </td>
              <td
                dir="ltr"
                style={{
                  textAlign: 'center',
                  fontFamily: 'IBM Plex Mono, monospace',
                  fontSize: '6.7pt',
                }}
              >
                {pilgrim.visaIssueDate || '—'}
              </td>
              <td
                dir="ltr"
                style={{
                  textAlign: 'center',
                  fontFamily: 'IBM Plex Mono, monospace',
                  fontSize: '6.6pt',
                }}
              >
                {pilgrim.groupCode || booking.groupCode || '—'}
              </td>
              <td
                dir="ltr"
                style={{
                  textAlign: 'center',
                  fontFamily: 'IBM Plex Mono, monospace',
                  fontSize: '6.7pt',
                }}
              >
                {pilgrim.mofaDate || '—'}
              </td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  );

  return (
    <div>
      {pages.map((page, pageIdx) => {
        const pageNumber = pageIdx + 1;
        const isLastPage = pageIdx === pages.length - 1;

        return (
          <article
            key={pageNumber}
            dir={isRtl ? 'rtl' : 'ltr'}
            className="voucher-a4-page"
            style={{
              margin: '0 auto 18px auto',
              boxShadow: '0 4px 20px rgba(15, 23, 42, 0.12)',
              border: '1px solid #cbd5e1',
            }}
          >
            <div>
              {renderHeader(pageNumber)}

              {page.isFirstPage && (
                <>
                  {/* 4. General Information About Service */}
                  <div style={{ marginBottom: '5pt' }}>
                    <div className="voucher-section-title">
                      <span>{t(voucherLang, 'pdfGeneralInfo')}</span>
                      <span dir="ltr" style={{ fontSize: '6.8pt', fontWeight: 500 }}>
                        {booking.bookingReference ? `Ref: ${booking.bookingReference}` : ''}
                      </span>
                    </div>
                    <table>
                      <tbody>
                        <tr>
                          <td style={{ backgroundColor: '#f0fdf4', fontWeight: 700, width: '16%' }}>
                            {t(voucherLang, 'groupHeadName')}
                          </td>
                          <td style={{ width: '34%', fontWeight: 700 }}>{booking.groupHeadName || '—'}</td>
                          <td style={{ backgroundColor: '#f0fdf4', fontWeight: 700, width: '16%' }}>
                            {t(voucherLang, 'groupHeadPhone')}
                          </td>
                          <td dir="ltr" style={{ width: '34%', fontFamily: 'IBM Plex Mono, monospace' }}>
                            {booking.groupHeadPhone || '—'}
                          </td>
                        </tr>
                        <tr>
                          <td style={{ backgroundColor: '#f0fdf4', fontWeight: 700 }}>
                            {t(voucherLang, 'groupCode')}
                          </td>
                          <td dir="ltr" style={{ fontFamily: 'IBM Plex Mono, monospace' }}>
                            {booking.groupCode || '—'}
                          </td>
                          <td style={{ backgroundColor: '#f0fdf4', fontWeight: 700 }}>
                            {t(voucherLang, 'ziyarat')}
                          </td>
                          <td>{booking.ziyarat || '—'}</td>
                        </tr>
                        <tr>
                          <td style={{ backgroundColor: '#f0fdf4', fontWeight: 700 }}>
                            {t(voucherLang, 'arrivalDate')}
                          </td>
                          <td dir="ltr" style={{ fontFamily: 'IBM Plex Mono, monospace' }}>
                            {formatDisplayDate(booking.arrivalDate)}
                          </td>
                          <td style={{ backgroundColor: '#f0fdf4', fontWeight: 700 }}>
                            {t(voucherLang, 'departureDate')}
                          </td>
                          <td dir="ltr" style={{ fontFamily: 'IBM Plex Mono, monospace' }}>
                            {formatDisplayDate(booking.departureDate)}
                          </td>
                        </tr>
                        <tr>
                          <td style={{ backgroundColor: '#f0fdf4', fontWeight: 700 }}>
                            {t(voucherLang, 'totalNights')}
                          </td>
                          <td dir="ltr" style={{ fontFamily: 'IBM Plex Mono, monospace', fontWeight: 700 }}>
                            {booking.totalNights}
                          </td>
                          <td style={{ backgroundColor: '#f0fdf4', fontWeight: 700 }}>
                            {t(voucherLang, 'totalCount')}
                          </td>
                          <td style={{ fontWeight: 700 }}>
                            <span dir="ltr" style={{ fontFamily: 'IBM Plex Mono, monospace' }}>
                              {booking.totalPilgrims}
                            </span>{' '}
                            <span style={{ fontWeight: 400, color: '#334155', fontSize: '6.9pt' }}>
                              ({t(voucherLang, 'adults')}: {booking.adults} · {t(voucherLang, 'children')}:{' '}
                              {booking.children} · {t(voucherLang, 'infants')}: {booking.infants})
                            </span>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* 5. Departure Flight */}
                  <div style={{ marginBottom: '5pt' }}>
                    <div className="voucher-section-title">
                      <span>{t(voucherLang, 'pdfDepartureFlight')}</span>
                    </div>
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
                          <td dir="ltr" style={{ fontFamily: 'IBM Plex Mono, monospace', fontWeight: 700 }}>
                            {booking.departureFlight.flightNumber || '—'}
                          </td>
                          <td dir="ltr" style={{ fontFamily: 'IBM Plex Mono, monospace' }}>
                            {formatDisplayDate(booking.departureFlight.departureDate)}
                          </td>
                          <td dir="ltr" style={{ fontFamily: 'IBM Plex Mono, monospace' }}>
                            {booking.departureFlight.departureTime || '—'}
                          </td>
                          <td dir="ltr" style={{ fontFamily: 'IBM Plex Mono, monospace' }}>
                            {formatDisplayDate(booking.departureFlight.arrivalDate)}
                          </td>
                          <td dir="ltr" style={{ fontFamily: 'IBM Plex Mono, monospace' }}>
                            {booking.departureFlight.arrivalTime || '—'}
                          </td>
                          <td dir="ltr" style={{ fontFamily: 'IBM Plex Mono, monospace', fontWeight: 700 }}>
                            {booking.departureFlight.pnr || '—'}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* 6. Return Flight */}
                  <div style={{ marginBottom: '5pt' }}>
                    <div className="voucher-section-title">
                      <span>{t(voucherLang, 'pdfReturnFlight')}</span>
                    </div>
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
                          <td dir="ltr" style={{ fontFamily: 'IBM Plex Mono, monospace', fontWeight: 700 }}>
                            {booking.returnFlight.flightNumber || '—'}
                          </td>
                          <td dir="ltr" style={{ fontFamily: 'IBM Plex Mono, monospace' }}>
                            {formatDisplayDate(booking.returnFlight.departureDate)}
                          </td>
                          <td dir="ltr" style={{ fontFamily: 'IBM Plex Mono, monospace' }}>
                            {booking.returnFlight.departureTime || '—'}
                          </td>
                          <td dir="ltr" style={{ fontFamily: 'IBM Plex Mono, monospace' }}>
                            {formatDisplayDate(booking.returnFlight.arrivalDate)}
                          </td>
                          <td dir="ltr" style={{ fontFamily: 'IBM Plex Mono, monospace' }}>
                            {booking.returnFlight.arrivalTime || '—'}
                          </td>
                          <td dir="ltr" style={{ fontFamily: 'IBM Plex Mono, monospace', fontWeight: 700 }}>
                            {booking.returnFlight.pnr || '—'}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* 7. Accommodation Details */}
                  <div style={{ marginBottom: '5pt' }}>
                    <div className="voucher-section-title">
                      <span>{t(voucherLang, 'pdfAccommodation')}</span>
                    </div>
                    <table>
                      <thead>
                        <tr>
                          <th>{t(voucherLang, 'pkg')}</th>
                          <th>{t(voucherLang, 'city')}</th>
                          <th>{t(voucherLang, 'hotelName')}</th>
                          <th>{t(voucherLang, 'checkIn')}</th>
                          <th>{t(voucherLang, 'checkOut')}</th>
                          <th>{t(voucherLang, 'nights')}</th>
                          <th>{t(voucherLang, 'roomType')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {booking.accommodations.length === 0 ? (
                          <tr>
                            <td colSpan={7} style={{ textAlign: 'center', color: '#475569' }}>
                              —
                            </td>
                          </tr>
                        ) : (
                          booking.accommodations.map((acc, i) => (
                            <tr key={acc.id} style={{ backgroundColor: i % 2 === 1 ? '#f8fafc' : '#ffffff' }}>
                              <td style={{ textAlign: 'center' }}>{acc.packageName || '—'}</td>
                              <td style={{ textAlign: 'center', fontWeight: 700, color: '#065f46' }}>
                                {acc.city}
                              </td>
                              <td style={{ fontWeight: 600 }}>{acc.hotelName || '—'}</td>
                              <td dir="ltr" style={{ textAlign: 'center', fontFamily: 'IBM Plex Mono, monospace' }}>
                                {formatDisplayDate(acc.checkInDate)}
                              </td>
                              <td dir="ltr" style={{ textAlign: 'center', fontFamily: 'IBM Plex Mono, monospace' }}>
                                {formatDisplayDate(acc.checkOutDate)}
                              </td>
                              <td
                                dir="ltr"
                                style={{
                                  textAlign: 'center',
                                  fontFamily: 'IBM Plex Mono, monospace',
                                  fontWeight: 700,
                                }}
                              >
                                {acc.nights}
                              </td>
                              <td style={{ textAlign: 'center' }}>{acc.roomType || '—'}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* 8. Transportation Details */}
                  <div style={{ marginBottom: '5pt' }}>
                    <div className="voucher-section-title">
                      <span>{t(voucherLang, 'pdfTransportation')}</span>
                    </div>
                    <table>
                      <thead>
                        <tr>
                          <th style={{ width: '28%' }}>{t(voucherLang, 'transporter')}</th>
                          <th style={{ width: '48%' }}>{t(voucherLang, 'transportRoute')}</th>
                          <th style={{ width: '24%' }}>{t(voucherLang, 'transportType')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {booking.transportation.length === 0 ? (
                          <tr>
                            <td colSpan={3} style={{ textAlign: 'center', color: '#475569' }}>
                              —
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

              {/* 9. Mutamers / Pilgrims Details (repeats header on every page) */}
              <div style={{ marginBottom: '5pt' }}>
                <div className="voucher-section-title">
                  <span>
                    {page.isFirstPage
                      ? t(voucherLang, 'pdfPilgrims')
                      : t(voucherLang, 'pdfPilgrimsCont')}
                  </span>
                  <span style={{ fontSize: '6.8pt', fontWeight: 500 }}>
                    {t(voucherLang, 'totalCount')}: {booking.pilgrims.length}
                  </span>
                </div>
                {renderPilgrimTable(page.rows)}
              </div>

              {/* 10 & 11. Remarks + Agency Contacts on final page */}
              {isLastPage && (
                <>
                  <div style={{ marginBottom: '5pt' }}>
                    <div className="voucher-section-title">
                      <span>{t(voucherLang, 'pdfRemarks')}</span>
                    </div>
                    <div
                      style={{
                        border: '0.75pt solid #1a1a1a',
                        padding: '5pt 7pt',
                        minHeight: '30pt',
                        fontSize: '7.4pt',
                        whiteSpace: 'pre-wrap',
                        lineHeight: 1.4,
                        backgroundColor: '#ffffff',
                      }}
                    >
                      {booking.remarks || '—'}
                    </div>
                  </div>

                  <div>
                    <div className="voucher-section-title">
                      <span>{t(voucherLang, 'pdfAgencyContacts')}</span>
                    </div>
                    <table>
                      <tbody>
                        <tr>
                          <td style={{ width: '18%', backgroundColor: '#f0fdf4', fontWeight: 700 }}>
                            {t(voucherLang, 'verifyAgency')}
                          </td>
                          <td style={{ width: '32%', fontWeight: 700, color: '#064e3b' }}>
                            {agencyDisplayName}
                          </td>
                          <td style={{ width: '18%', backgroundColor: '#f0fdf4', fontWeight: 700 }}>
                            {t(voucherLang, 'mdLabel')}
                          </td>
                          <td style={{ width: '32%', fontWeight: 600 }}>{mdDisplayName}</td>
                        </tr>
                        <tr>
                          <td style={{ backgroundColor: '#f0fdf4', fontWeight: 700 }}>
                            {t(voucherLang, 'contactLabel')}
                          </td>
                          <td dir="ltr" style={{ fontFamily: 'IBM Plex Mono, monospace', fontWeight: 700 }}>
                            {AGENCY_INFO.contact}
                          </td>
                          <td style={{ backgroundColor: '#f0fdf4', fontWeight: 700 }}>
                            {t(voucherLang, 'officeLabel')}
                          </td>
                          <td>{officeDisplay}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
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
