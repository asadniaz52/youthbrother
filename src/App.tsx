import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import QRCode from 'qrcode';
import {
  LayoutDashboard,
  FilePlus2,
  Files,
  History,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { AccessLogsView } from './components/AccessLogsView';
import { AuthGate } from './components/AuthGate';
import { BookingFormView } from './components/BookingFormView';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastBanner, ToastItem } from './components/Toast';
import { VerifyPageView } from './components/VerifyPageView';
import { VoucherA4Preview, VoucherA4Sheets } from './components/VoucherA4Preview';
import { VouchersListView } from './components/VouchersListView';
import { AGENCY_INFO } from './constants/agency';
import { t } from './i18n/translations';
import {
  deleteBooking,
  ensureSampleBookingSeeded,
  fetchAllBookings,
  fetchBookingDetail,
  getNextVoucherNumberPreview,
  saveBooking,
  syncAllVouchers,
} from './lib/bookingService';
import { auth, db, testConnection } from './lib/firebase';
import { exportVoucherPagesToPdf, triggerPrintVoucher } from './lib/pdfExport';
import {
  buildVerifyUrl,
  createEmptyBookingForm,
  extractVerificationIdFromLocation,
  ValidationIssue,
  validateBookingForm,
} from './lib/utils';
import {
  AppLanguage,
  AppView,
  BookingFormState,
  BookingRecord,
  SyncReport,
} from './types/booking';

function isAllowedAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const norm = email.toLowerCase();
  return (AGENCY_INFO.adminEmails as readonly string[]).includes(norm);
}

interface ExportJob {
  booking: BookingFormState;
  qrDataUrl: string;
  mode: 'download' | 'print';
}

function AppContent() {
  const [lang, setLang] = useState<AppLanguage>('en');
  const [verifyRouteId, setVerifyRouteId] = useState<string | null>(() =>
    extractVerificationIdFromLocation()
  );

  // Auth state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdminAuthorized, setIsAdminAuthorized] = useState(false);
  const [unauthorizedEmail, setUnauthorizedEmail] = useState<string | null>(null);

  // Workspace state
  const [view, setView] = useState<AppView>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [busyBookingId, setBusyBookingId] = useState<string | null>(null);
  const [syncingVerifications, setSyncingVerifications] = useState(false);
  const [syncProgress, setSyncProgress] = useState<{ done: number; total: number } | null>(null);
  const [syncReport, setSyncReport] = useState<SyncReport | null>(null);

  // Form state
  const [activeForm, setActiveForm] = useState<BookingFormState>(() =>
    createEmptyBookingForm('en')
  );
  const [saving, setSaving] = useState(false);
  const [validationIssues, setValidationIssues] = useState<ValidationIssue[]>([]);

  // Notifications & off-screen PDF/print job
  const [toast, setToast] = useState<ToastItem | null>(null);
  const [exportJob, setExportJob] = useState<ExportJob | null>(null);
  const offscreenRef = useRef<HTMLDivElement | null>(null);
  const seededOnceRef = useRef(false);

  const notify = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ id: String(Date.now()), type, message });
  }, []);

  // Listen to browser navigation (Back / Forward) for /verify/:id route
  useEffect(() => {
    const onPop = () => setVerifyRouteId(extractVerificationIdFromLocation());
    window.addEventListener('popstate', onPop);
    window.addEventListener('hashchange', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('hashchange', onPop);
    };
  }, []);

  // Startup Firestore connectivity check
  useEffect(() => {
    testConnection();
  }, []);

  // Auth readiness gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setUnauthorizedEmail(null);
      if (!nextUser) {
        setIsAdminAuthorized(false);
        setAuthReady(true);
        return;
      }

      if (nextUser.emailVerified && isAllowedAdminEmail(nextUser.email)) {
        setIsAdminAuthorized(true);
        setAuthReady(true);
        return;
      }

      // Check optional Firestore /admins/{uid} allowlist document
      try {
        const adminSnap = await getDoc(doc(db, 'admins', nextUser.uid));
        if (adminSnap.exists() && nextUser.emailVerified) {
          setIsAdminAuthorized(true);
        } else {
          setIsAdminAuthorized(false);
          setUnauthorizedEmail(
            nextUser.email
              ? nextUser.emailVerified
                ? nextUser.email
                : `${nextUser.email} (email not verified)`
              : nextUser.uid
          );
        }
      } catch {
        setIsAdminAuthorized(false);
        setUnauthorizedEmail(nextUser.email || nextUser.uid);
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  const refreshBookings = useCallback(async () => {
    setLoadingList(true);
    try {
      const list = await fetchAllBookings();
      setBookings(list);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load bookings.');
    } finally {
      setLoadingList(false);
    }
  }, [notify]);

  // Load bookings (and seed sample booking once if empty) after admin authentication
  useEffect(() => {
    if (!authReady || !isAdminAuthorized || !user || verifyRouteId) return;
    let cancelled = false;
    (async () => {
      if (!seededOnceRef.current) {
        seededOnceRef.current = true;
        await ensureSampleBookingSeeded(user.uid);
      }
      if (!cancelled) {
        await refreshBookings();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authReady, isAdminAuthorized, user, verifyRouteId, refreshBookings]);

  // Run off-screen PDF export / print job when queued
  useEffect(() => {
    if (!exportJob) return;
    let cancelled = false;

    const timer = window.setTimeout(async () => {
      try {
        if (exportJob.mode === 'print') {
          triggerPrintVoucher();
        } else if (offscreenRef.current) {
          await exportVoucherPagesToPdf(
            offscreenRef.current,
            `${exportJob.booking.voucherNumber}_${exportJob.booking.groupHeadName || 'Umrah_Voucher'}.pdf`
          );
          if (!cancelled) {
            notify(
              'success',
              lang === 'ur' ? 'A4 پی ڈی ایف ڈاؤن لوڈ ہو گئی۔' : 'A4 PDF downloaded successfully.'
            );
          }
        }
      } catch (err) {
        if (!cancelled) {
          notify('error', err instanceof Error ? err.message : 'Failed to export PDF.');
        }
      } finally {
        if (!cancelled) {
          setExportJob(null);
          setBusyBookingId(null);
        }
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [exportJob, lang, notify]);

  async function queueExport(booking: BookingFormState, mode: 'download' | 'print') {
    const verifyUrl = buildVerifyUrl(booking.verificationId);
    const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 240,
      color: { dark: '#064e3b', light: '#ffffff' },
    });
    setExportJob({ booking, qrDataUrl, mode });
  }

  async function handleStartNewVoucher() {
    setValidationIssues([]);
    let nextNo = 'YB-2026-0001';
    try {
      nextNo = await getNextVoucherNumberPreview();
    } catch {
      // Fallback preview number
    }
    setActiveForm(createEmptyBookingForm(lang, nextNo));
    setView('form');
    setMobileMenuOpen(false);
  }

  async function handleEditById(id: string) {
    setBusyBookingId(id);
    setValidationIssues([]);
    try {
      const detail = await fetchBookingDetail(id);
      setActiveForm(detail);
      setView('form');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load voucher.');
    } finally {
      setBusyBookingId(null);
    }
  }

  async function handlePreviewById(id: string) {
    setBusyBookingId(id);
    try {
      const detail = await fetchBookingDetail(id);
      setActiveForm(detail);
      setView('preview');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load voucher.');
    } finally {
      setBusyBookingId(null);
    }
  }

  async function handleDownloadById(id: string) {
    setBusyBookingId(id);
    try {
      const detail = await fetchBookingDetail(id);
      await queueExport(detail, 'download');
    } catch (err) {
      setBusyBookingId(null);
      notify('error', err instanceof Error ? err.message : 'Failed to prepare PDF.');
    }
  }

  async function handlePrintById(id: string) {
    setBusyBookingId(id);
    try {
      const detail = await fetchBookingDetail(id);
      await queueExport(detail, 'print');
    } catch (err) {
      setBusyBookingId(null);
      notify('error', err instanceof Error ? err.message : 'Failed to prepare print view.');
    }
  }

  async function handleDeleteBooking(booking: BookingRecord) {
    try {
      await deleteBooking(booking.id, booking.verificationId);
      setBookings((prev) => prev.filter((b) => b.id !== booking.id));
      if (activeForm.id === booking.id) {
        setActiveForm(createEmptyBookingForm(lang));
        setView('vouchers');
      }
      notify(
        'success',
        lang === 'ur' ? 'واؤچر حذف کر دیا گیا۔' : `Deleted voucher ${booking.voucherNumber}.`
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  }

  async function handleSyncVerifications() {
    if (syncingVerifications) return;
    setSyncingVerifications(true);
    setSyncProgress({ done: 0, total: bookings.length });
    try {
      const report = await syncAllVouchers((done, total) => {
        setSyncProgress({ done, total });
      });
      setSyncReport(report);
      await refreshBookings();
      if (report.failed > 0) {
        notify(
          'error',
          t(lang, 'syncPartialMsg').replace('{failed}', String(report.failed))
        );
      } else {
        notify(
          'success',
          t(lang, 'syncDoneMsg')
            .replace('{synced}', String(report.succeeded))
            .replace('{skipped}', String(report.skipped))
            .replace('{failed}', String(report.failed))
        );
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Verification sync failed.');
    } finally {
      setSyncingVerifications(false);
      setSyncProgress(null);
    }
  }

  async function handleSaveForm(): Promise<BookingFormState | null> {
    if (!user) return null;
    const issues = validateBookingForm(activeForm, lang);
    setValidationIssues(issues);
    if (issues.length > 0) {
      notify('error', issues[0].message);
      return null;
    }

    setSaving(true);
    try {
      const saved = await saveBooking(activeForm, user.uid);
      setActiveForm(saved);
      await refreshBookings();
      notify(
        'success',
        lang === 'ur'
          ? `واؤچر ${saved.voucherNumber} محفوظ ہو گیا۔`
          : `Voucher ${saved.voucherNumber} saved with QR verification link.`
      );
      return saved;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save booking.');
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleFormDownload() {
    setBusyBookingId(activeForm.id || 'draft');
    try {
      await queueExport(activeForm, 'download');
    } catch (err) {
      setBusyBookingId(null);
      notify('error', err instanceof Error ? err.message : 'PDF download failed.');
    }
  }

  async function handleFormPrint() {
    setBusyBookingId(activeForm.id || 'draft');
    try {
      await queueExport(activeForm, 'print');
    } catch (err) {
      setBusyBookingId(null);
      notify('error', err instanceof Error ? err.message : 'Print failed.');
    }
  }

  function handleOpenVerifyRoute(verificationId: string) {
    const path = `/verify/${encodeURIComponent(verificationId)}`;
    window.history.pushState({}, '', path);
    setVerifyRouteId(verificationId);
  }

  function handleLeaveVerifyRoute() {
    window.history.pushState({}, '', '/');
    setVerifyRouteId(null);
  }

  async function handleSignOut() {
    await signOut(auth);
    setBookings([]);
    setActiveForm(createEmptyBookingForm(lang));
    setView('dashboard');
  }

  // Public QR verification route (accessible without admin sign-in)
  if (verifyRouteId) {
    return (
      <VerifyPageView
        verificationId={verifyRouteId}
        lang={lang}
        onLanguageChange={setLang}
        onBackHome={handleLeaveVerifyRoute}
      />
    );
  }

  // Auth loading state
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <img
            src={AGENCY_INFO.logoUrl}
            alt={AGENCY_INFO.name}
            referrerPolicy="no-referrer"
            className="h-16 w-auto object-contain"
          />
          <p className="text-xs font-medium text-slate-500">Loading voucher desk…</p>
        </div>
      </div>
    );
  }

  // Single-admin login gate
  if (!user || !isAdminAuthorized) {
    return (
      <AuthGate
        lang={lang}
        onLanguageChange={setLang}
        unauthorizedEmail={unauthorizedEmail}
        onSignOutUnauthorized={handleSignOut}
      />
    );
  }

  const isRtl = lang === 'ur';
  const navItems: Array<{ id: AppView; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: t(lang, 'navDashboard'), icon: LayoutDashboard },
    { id: 'form', label: t(lang, 'navNewVoucher'), icon: FilePlus2 },
    { id: 'vouchers', label: t(lang, 'navAllVouchers'), icon: Files },
    { id: 'logs', label: t(lang, 'navAccessLogs'), icon: History },
  ];

  const handleNavClick = (id: AppView) => {
    if (id === 'form') {
      handleStartNewVoucher();
    } else {
      setView(id);
      setMobileMenuOpen(false);
    }
  };

  const viewTitle =
    view === 'dashboard'
      ? t(lang, 'navDashboard')
      : view === 'vouchers'
        ? t(lang, 'navAllVouchers')
        : view === 'logs'
          ? t(lang, 'navAccessLogs')
          : view === 'preview'
            ? t(lang, 'previewPdf')
            : activeForm.id
              ? t(lang, 'editBooking')
              : t(lang, 'navNewVoucher');

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col w-60 shrink-0 bg-white border-e border-slate-200 sticky top-0 h-screen">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-3">
          <img
            src={AGENCY_INFO.logoUrl}
            alt={AGENCY_INFO.name}
            referrerPolicy="no-referrer"
            className="h-10 w-auto object-contain shrink-0"
          />
          <div className="min-w-0">
            <div className="text-sm font-bold text-emerald-900 truncate">{t(lang, 'appName')}</div>
            <div className="text-xs text-slate-500 truncate">{t(lang, 'appSubtitle')}</div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = view === item.id || (item.id === 'form' && view === 'preview');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-800 text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="text-xs text-slate-500 space-y-0.5">
            <div className="font-semibold text-slate-800 truncate">
              {isRtl ? AGENCY_INFO.managingDirectorUr : AGENCY_INFO.managingDirector}
            </div>
            <div className="truncate">{user.email}</div>
            <div dir="ltr" className="font-mono tabular-nums text-slate-600">
              {AGENCY_INFO.contact}
            </div>
            <div dir="ltr" className="font-mono tabular-nums text-slate-600">
              {AGENCY_INFO.contactPk}
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            {t(lang, 'signOut')}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-64 max-w-[80vw] bg-white h-full flex flex-col border-e border-slate-200 z-10">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img
                  src={AGENCY_INFO.logoUrl}
                  alt={AGENCY_INFO.name}
                  referrerPolicy="no-referrer"
                  className="h-9 w-auto object-contain"
                />
                <span className="text-sm font-bold text-emerald-900">{t(lang, 'appName')}</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg ${
                      active ? 'bg-emerald-800 text-white' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                {t(lang, 'signOut')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="no-print h-14 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 flex items-center gap-2 truncate">
              <span className="hidden sm:inline font-medium text-slate-700">
                {t(lang, 'appName')}
              </span>
              <span className="hidden sm:inline text-slate-300">/</span>
              <span className="font-semibold text-slate-900 truncate">{viewTitle}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  lang === 'en' ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLang('ur')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  lang === 'ur' ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                اردو
              </button>
            </div>
          </div>
        </header>

        <main className={`flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto ${view !== 'preview' ? 'no-print' : ''}`}>
          {view === 'dashboard' && (
            <DashboardView
              lang={lang}
              bookings={bookings}
              loading={loadingList}
              busyBookingId={busyBookingId}
              onCreateNew={handleStartNewVoucher}
              onViewAll={() => setView('vouchers')}
              onEdit={handleEditById}
              onPreview={handlePreviewById}
              onDownload={handleDownloadById}
              onPrint={handlePrintById}
            />
          )}

          {view === 'vouchers' && (
            <VouchersListView
              lang={lang}
              bookings={bookings}
              loading={loadingList}
              busyBookingId={busyBookingId}
              syncing={syncingVerifications}
              syncProgress={syncProgress}
              syncReport={syncReport}
              onCloseSyncReport={() => setSyncReport(null)}
              onSyncVerifications={handleSyncVerifications}
              onCreateNew={handleStartNewVoucher}
              onEdit={handleEditById}
              onPreview={handlePreviewById}
              onDownload={handleDownloadById}
              onPrint={handlePrintById}
              onDelete={handleDeleteBooking}
            />
          )}

          {view === 'logs' && <AccessLogsView lang={lang} />}

          {view === 'form' && (
            <BookingFormView
              lang={lang}
              form={activeForm}
              saving={saving}
              exportingPdf={busyBookingId !== null && exportJob?.mode === 'download'}
              validationIssues={validationIssues}
              onChange={(next) => {
                setActiveForm(next);
                if (validationIssues.length > 0) setValidationIssues([]);
              }}
              onSave={async () => {
                await handleSaveForm();
              }}
              onPreview={() => setView('preview')}
              onGenerateAndDownload={handleFormDownload}
              onPrint={handleFormPrint}
              onSearchExisting={() => setView('vouchers')}
              onNotify={notify}
            />
          )}

          {view === 'preview' && (
            <VoucherA4Preview
              booking={activeForm}
              uiLang={lang}
              onBackToEdit={() => setView('form')}
              onBackToList={() => setView('vouchers')}
              onOpenVerifyRoute={handleOpenVerifyRoute}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Off-screen A4 render target for direct PDF download / print from list or form */}
      {exportJob && (
        <div
          className={exportJob.mode === 'print' ? 'print-only-root fixed -left-[9999px] top-0 print:static' : 'fixed -left-[9999px] top-0 pointer-events-none'}
          aria-hidden="true"
        >
          <div ref={offscreenRef}>
            <VoucherA4Sheets
              booking={exportJob.booking}
              voucherLang={exportJob.booking.language || lang}
              qrDataUrl={exportJob.qrDataUrl}
            />
          </div>
        </div>
      )}

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
