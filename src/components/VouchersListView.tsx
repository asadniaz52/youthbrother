import { useMemo, useState } from 'react';
import {
  FilePlus2,
  Search,
  Pencil,
  Eye,
  Download,
  Printer,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import { t } from '../i18n/translations';
import { AppLanguage, BookingRecord, BookingStatus } from '../types/booking';
import { formatDisplayDate, statusColorClasses, statusLabel } from '../lib/utils';

interface VouchersListViewProps {
  lang: AppLanguage;
  bookings: BookingRecord[];
  loading: boolean;
  busyBookingId: string | null;
  syncing: boolean;
  syncProgress: { done: number; total: number } | null;
  onSyncVerifications: () => Promise<void>;
  onCreateNew: () => void;
  onEdit: (id: string) => void;
  onPreview: (id: string) => void;
  onDownload: (id: string) => void;
  onPrint: (id: string) => void;
  onDelete: (booking: BookingRecord) => Promise<void>;
}

export function VouchersListView({
  lang,
  bookings,
  loading,
  busyBookingId,
  syncing,
  syncProgress,
  onSyncVerifications,
  onCreateNew,
  onEdit,
  onPreview,
  onDownload,
  onPrint,
  onDelete,
}: VouchersListViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | BookingStatus>('all');
  const [deleteTarget, setDeleteTarget] = useState<BookingRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookings.filter((b) => {
      const matchStatus = statusFilter === 'all' || b.status === statusFilter;
      const matchQuery =
        !q ||
        b.voucherNumber.toLowerCase().includes(q) ||
        b.groupHeadName.toLowerCase().includes(q) ||
        b.groupCode.toLowerCase().includes(q) ||
        b.bookingReference.toLowerCase().includes(q);
      return matchStatus && matchQuery;
    });
  }, [bookings, search, statusFilter]);

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDelete(deleteTarget);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t(lang, 'navAllVouchers')}</h1>
          <p className="text-sm text-slate-600 mt-1">
            {bookings.length} {lang === 'ur' ? 'کل واؤچرز' : 'saved booking vouchers'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={syncing || loading || bookings.length === 0}
            onClick={onSyncVerifications}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-emerald-900 bg-white border border-emerald-200 hover:bg-emerald-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing && syncProgress
              ? t(lang, 'syncingVerification')
                  .replace('{done}', String(syncProgress.done))
                  .replace('{total}', String(syncProgress.total))
              : t(lang, 'syncVerification')}
          </button>
          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap"
          >
            <FilePlus2 className="w-4 h-4" />
            {t(lang, 'createNewVoucher')}
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t(lang, 'searchPlaceholder')}
            className="w-full ps-9 pe-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-600"
          />
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'all', label: t(lang, 'filterAll') },
              { id: 'Confirmed', label: t(lang, 'filterConfirmed') },
              { id: 'Pending', label: t(lang, 'filterPending') },
              { id: 'Cancelled', label: t(lang, 'filterCancelled') },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === tab.id
                  ? 'bg-white text-emerald-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="h-10 bg-slate-100 rounded-md animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-base font-semibold text-slate-900">{t(lang, 'noBookingsTitle')}</p>
            <p className="text-sm text-slate-500 mt-1">{t(lang, 'noBookingsDesc')}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 text-start whitespace-nowrap">{t(lang, 'colVoucherNo')}</th>
                  <th className="py-3 px-4 text-start whitespace-nowrap">{t(lang, 'colGroupHead')}</th>
                  <th className="py-3 px-4 text-start whitespace-nowrap">{t(lang, 'colGroupCode')}</th>
                  <th className="py-3 px-4 text-start whitespace-nowrap">{t(lang, 'colDates')}</th>
                  <th className="py-3 px-4 text-end whitespace-nowrap">{t(lang, 'colPilgrims')}</th>
                  <th className="py-3 px-4 text-start whitespace-nowrap">{t(lang, 'colStatus')}</th>
                  <th className="py-3 px-4 text-end whitespace-nowrap">{t(lang, 'colActions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((b) => {
                  const isBusy = busyBookingId === b.id;
                  return (
                    <tr key={b.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-emerald-900 tabular-nums whitespace-nowrap">
                        {b.voucherNumber}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{b.groupHeadName}</div>
                        <div className="text-xs text-slate-500">
                          {formatDisplayDate(b.creationDate)} · {b.language === 'ur' ? 'اردو' : 'EN'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-600 whitespace-nowrap">
                        {b.groupCode || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDisplayDate(b.arrivalDate)} – {formatDisplayDate(b.departureDate)}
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
                            className="p-2 text-slate-600 hover:text-emerald-800 hover:bg-emerald-50 rounded-md"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onPreview(b.id)}
                            title={t(lang, 'previewPdf')}
                            className="p-2 text-slate-600 hover:text-emerald-800 hover:bg-emerald-50 rounded-md"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onDownload(b.id)}
                            title={t(lang, 'downloadPdf')}
                            className="p-2 text-slate-600 hover:text-teal-700 hover:bg-teal-50 rounded-md"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onPrint(b.id)}
                            title={t(lang, 'printPdf')}
                            className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setDeleteTarget(b)}
                            title={t(lang, 'deleteBooking')}
                            className="p-2 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md"
                          >
                            <Trash2 className="w-4 h-4" />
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

      {/* Delete confirmation modal (no window.confirm) */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">{t(lang, 'deleteConfirmTitle')}</h3>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              <span className="font-mono font-semibold text-slate-900">{deleteTarget.voucherNumber}</span> ·{' '}
              {deleteTarget.groupHeadName}
            </p>
            <p className="text-xs text-slate-500 mt-2">{t(lang, 'deleteConfirmDesc')}</p>
            <div className="flex items-center justify-end gap-2 mt-6">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-60"
              >
                {deleting ? '…' : t(lang, 'confirmDelete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
