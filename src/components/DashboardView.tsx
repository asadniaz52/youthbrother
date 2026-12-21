import { useMemo, useState } from 'react';
import {
  FilePlus2,
  Eye,
  Pencil,
  Download,
  Printer,
  Search,
  ListChecks,
} from 'lucide-react';
import { t } from '../i18n/translations';
import { AppLanguage, BookingRecord } from '../types/booking';
import { formatDisplayDate, statusColorClasses, statusLabel } from '../lib/utils';

interface DashboardViewProps {
  lang: AppLanguage;
  bookings: BookingRecord[];
  loading: boolean;
  busyBookingId: string | null;
  onCreateNew: () => void;
  onViewAll: () => void;
  onEdit: (id: string) => void;
  onPreview: (id: string) => void;
  onDownload: (id: string) => void;
  onPrint: (id: string) => void;
}

export function DashboardView({
  lang,
  bookings,
  loading,
  busyBookingId,
  onCreateNew,
  onViewAll,
  onEdit,
  onPreview,
  onDownload,
  onPrint,
}: DashboardViewProps) {
  const [search, setSearch] = useState('');

  const totalVouchers = bookings.length;
  const totalPilgrims = useMemo(
    () => bookings.reduce((sum, b) => sum + (Number(b.totalPilgrims) || 0), 0),
    [bookings]
  );

  const filteredRecent = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? bookings.filter(
          (b) =>
            b.voucherNumber.toLowerCase().includes(q) ||
            b.groupHeadName.toLowerCase().includes(q) ||
            b.groupCode.toLowerCase().includes(q)
        )
      : bookings;
    return list.slice(0, 8);
  }, [bookings, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t(lang, 'dashboardTitle')}</h1>
          <p className="text-sm text-slate-600 mt-1">{t(lang, 'dashboardDesc')}</p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onViewAll}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <ListChecks className="w-4 h-4" />
            {t(lang, 'viewAllVouchers')}
          </button>
          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <FilePlus2 className="w-4 h-4" />
            {t(lang, 'createNewVoucher')}
          </button>
        </div>
      </div>

      {/* KPI Row: clean flat bordered surfaces with tabular numerals */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">{t(lang, 'totalVouchers')}</p>
          <p className="text-3xl font-bold text-slate-900 mt-1.5 font-mono tabular-nums">
            {loading ? '—' : totalVouchers}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">{t(lang, 'totalPilgrims')}</p>
          <p className="text-3xl font-bold text-emerald-800 mt-1.5 font-mono tabular-nums">
            {loading ? '—' : totalPilgrims}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between sm:col-span-2 lg:col-span-1">
          <label htmlFor="dash-search" className="text-xs font-medium text-slate-500 mb-2">
            {t(lang, 'searchExistingVoucher')}
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="dash-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(lang, 'searchPlaceholder')}
              className="w-full ps-9 pe-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
            />
          </div>
        </div>
      </div>

      {/* Recent Bookings Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 className="text-base font-bold text-slate-900">{t(lang, 'recentBookings')}</h2>
          <span className="text-xs text-slate-500 tabular-nums">
            {filteredRecent.length} / {bookings.length}
          </span>
        </div>

        {loading ? (
          <div className="p-6 space-y-3">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="h-10 bg-slate-100 rounded-md animate-pulse" />
            ))}
          </div>
        ) : filteredRecent.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-base font-semibold text-slate-900">{t(lang, 'noBookingsTitle')}</p>
            <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">{t(lang, 'noBookingsDesc')}</p>
            {search.trim() ? (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="mt-4 px-4 py-2 text-sm font-medium text-emerald-800 border border-emerald-700 rounded-lg hover:bg-emerald-50"
              >
                Clear search
              </button>
            ) : (
              <button
                type="button"
                onClick={onCreateNew}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg"
              >
                <FilePlus2 className="w-4 h-4" />
                {t(lang, 'createNewVoucher')}
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 text-start whitespace-nowrap">{t(lang, 'colVoucherNo')}</th>
                  <th className="py-3 px-4 text-start whitespace-nowrap">{t(lang, 'colGroupHead')}</th>
                  <th className="py-3 px-4 text-start whitespace-nowrap">{t(lang, 'colDates')}</th>
                  <th className="py-3 px-4 text-end whitespace-nowrap">{t(lang, 'colPilgrims')}</th>
                  <th className="py-3 px-4 text-start whitespace-nowrap">{t(lang, 'colStatus')}</th>
                  <th className="py-3 px-4 text-end whitespace-nowrap">{t(lang, 'colActions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecent.map((b) => {
                  const isBusy = busyBookingId === b.id;
                  return (
                    <tr key={b.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-emerald-900 tabular-nums whitespace-nowrap">
                        {b.voucherNumber}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{b.groupHeadName}</div>
                        <div className="text-xs text-slate-500">
                          {b.groupCode || '—'} · {formatDisplayDate(b.creationDate)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDisplayDate(b.arrivalDate)} – {formatDisplayDate(b.departureDate)}
                        <span className="text-slate-400"> · {b.totalNights}N</span>
                      </td>
                      <td className="py-3 px-4 text-end font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {b.totalPilgrims}
                      </td>
                      <td className={`py-3 px-4 text-xs whitespace-nowrap ${statusColorClasses(b.status)}`}>
                        {statusLabel(b.status, lang)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onEdit(b.id)}
                            title={t(lang, 'editBooking')}
                            className="p-2 text-slate-600 hover:text-emerald-800 hover:bg-emerald-50 rounded-md transition-colors disabled:opacity-40"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onPreview(b.id)}
                            title={t(lang, 'previewPdf')}
                            className="p-2 text-slate-600 hover:text-emerald-800 hover:bg-emerald-50 rounded-md transition-colors disabled:opacity-40"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onDownload(b.id)}
                            title={t(lang, 'downloadPdf')}
                            className="p-2 text-slate-600 hover:text-teal-700 hover:bg-teal-50 rounded-md transition-colors disabled:opacity-40"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onPrint(b.id)}
                            title={t(lang, 'printPdf')}
                            className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors disabled:opacity-40"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                        </div>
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
  );
}
