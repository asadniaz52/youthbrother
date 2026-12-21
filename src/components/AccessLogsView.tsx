import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search, ShieldCheck, FileDown, Printer, Eye } from 'lucide-react';
import { t } from '../i18n/translations';
import { fetchVerificationAccessLogs } from '../lib/bookingService';
import {
  AppLanguage,
  VerificationAccessAction,
  VerificationAccessLog,
} from '../types/booking';

interface AccessLogsViewProps {
  lang: AppLanguage;
}

function formatLogTimestamp(val: unknown): string {
  if (!val) return '—';
  let ms = 0;
  if (typeof val === 'number') {
    ms = val;
  } else if (typeof val === 'string') {
    const parsed = Date.parse(val);
    ms = Number.isNaN(parsed) ? 0 : parsed;
  } else if (typeof val === 'object' && val !== null) {
    if ('toMillis' in val && typeof (val as { toMillis: unknown }).toMillis === 'function') {
      ms = (val as { toMillis: () => number }).toMillis();
    } else if ('seconds' in val && typeof (val as { seconds: unknown }).seconds === 'number') {
      ms = (val as { seconds: number }).seconds * 1000;
    }
  }
  if (!ms) return '—';
  return new Date(ms).toLocaleString();
}

export function AccessLogsView({ lang }: AccessLogsViewProps) {
  const [logs, setLogs] = useState<VerificationAccessLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<'all' | VerificationAccessAction>('all');

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await fetchVerificationAccessLogs(200);
      setLogs(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load access logs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((entry) => {
      const matchAction = actionFilter === 'all' || entry.action === actionFilter;
      const matchQuery =
        !q ||
        entry.voucherNumber.toLowerCase().includes(q) ||
        entry.groupHeadName.toLowerCase().includes(q) ||
        entry.staffEmail.toLowerCase().includes(q) ||
        entry.staffRole.toLowerCase().includes(q);
      return matchAction && matchQuery;
    });
  }, [logs, search, actionFilter]);

  function renderActionBadge(action: VerificationAccessAction) {
    if (action === 'export_pdf') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800 whitespace-nowrap">
          <FileDown className="w-3.5 h-3.5" />
          {t(lang, 'logsActionPdf')}
        </span>
      );
    }
    if (action === 'print') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 whitespace-nowrap">
          <Printer className="w-3.5 h-3.5" />
          {t(lang, 'logsActionPrint')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 whitespace-nowrap">
        <Eye className="w-3.5 h-3.5" />
        {t(lang, 'logsActionView')}
      </span>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-emerald-800 shrink-0" />
            <span>{t(lang, 'logsTitle')}</span>
          </h1>
          <p className="text-sm text-slate-600 mt-1">{t(lang, 'logsDesc')}</p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={loadLogs}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-emerald-900 bg-white border border-emerald-200 hover:bg-emerald-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60 self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          {lang === 'ur' ? 'تازہ کریں' : 'Refresh'}
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t(lang, 'logsSearchPlaceholder')}
            className="w-full ps-9 pe-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-600"
          />
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'all', label: t(lang, 'logsActionAll') },
              { id: 'view_full', label: t(lang, 'logsActionView') },
              { id: 'export_pdf', label: t(lang, 'logsActionPdf') },
              { id: 'print', label: t(lang, 'logsActionPrint') },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActionFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                actionFilter === tab.id
                  ? 'bg-white text-emerald-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-900">
          {error}
        </div>
      )}

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div key={idx} className="h-10 bg-slate-100 rounded-md animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-base font-semibold text-slate-900">{t(lang, 'logsEmpty')}</p>
            <p className="text-xs text-slate-500 mt-1">
              {logs.length > 0
                ? lang === 'ur'
                  ? 'فلٹر یا تلاش تبدیل کر کے دوبارہ دیکھیں۔'
                  : 'Try clearing the search or changing the action filter.'
                : t(lang, 'logsDesc')}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[780px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 text-start whitespace-nowrap">
                    {lang === 'ur' ? 'وقت اور تاریخ' : 'Timestamp'}
                  </th>
                  <th className="py-3 px-4 text-start whitespace-nowrap">
                    {lang === 'ur' ? 'عمل' : 'Action'}
                  </th>
                  <th className="py-3 px-4 text-start whitespace-nowrap">
                    {lang === 'ur' ? 'اسٹاف ای میل' : 'Staff Email'}
                  </th>
                  <th className="py-3 px-4 text-start whitespace-nowrap">
                    {lang === 'ur' ? 'کردار' : 'Role'}
                  </th>
                  <th className="py-3 px-4 text-start whitespace-nowrap">{t(lang, 'colVoucherNo')}</th>
                  <th className="py-3 px-4 text-start whitespace-nowrap">{t(lang, 'colGroupHead')}</th>
                  <th className="py-3 px-4 text-end whitespace-nowrap">{t(lang, 'colPilgrims')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70 transition-colors">
                    <td
                      dir="ltr"
                      className="py-3 px-4 text-xs font-mono text-slate-600 tabular-nums whitespace-nowrap"
                    >
                      {formatLogTimestamp(entry.accessedAt)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">{renderActionBadge(entry.action)}</td>
                    <td dir="ltr" className="py-3 px-4 text-xs text-slate-800 whitespace-nowrap">
                      {entry.staffEmail || entry.staffUid}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-700 capitalize whitespace-nowrap">
                      {entry.staffRole}
                    </td>
                    <td
                      dir="ltr"
                      className="py-3 px-4 font-mono text-xs font-semibold text-emerald-900 tabular-nums whitespace-nowrap"
                    >
                      {entry.voucherNumber}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-800">{entry.groupHeadName || '—'}</td>
                    <td className="py-3 px-4 text-end font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {entry.passengerCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
