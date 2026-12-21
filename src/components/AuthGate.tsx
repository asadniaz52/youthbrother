import React, { useState } from 'react';
import {
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  User,
} from 'firebase/auth';
import { KeyRound, Lock, LogIn, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { AGENCY_INFO } from '../constants/agency';
import { t } from '../i18n/translations';
import { auth } from '../lib/firebase';
import { AppLanguage } from '../types/booking';

interface AuthGateProps {
  lang: AppLanguage;
  onLanguageChange: (lang: AppLanguage) => void;
  unauthorizedEmail: string | null;
  onSignOutUnauthorized: () => void;
  onSignedIn?: (user: User) => void;
}

export function AuthGate({
  lang,
  onLanguageChange,
  unauthorizedEmail,
  onSignOutUnauthorized,
}: AuthGateProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);

  const isRtl = lang === 'ur';

  const currentHostname =
    typeof window !== 'undefined' && window.location.hostname
      ? window.location.hostname
      : 'youthbrothers.vercel.app';

  function formatAuthError(err: unknown): string {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code)
        : '';

    if (code === 'auth/unauthorized-domain') {
      return lang === 'ur'
        ? `یہ ڈومین (${currentHostname}) فائر بیس میں مجاز نہیں ہے۔ Firebase Console → Authentication → Settings → Authorized domains میں "${currentHostname}" شامل کریں (پروجیکٹ: gen-lang-client-0283543665) اور صفحہ ریفریش کریں۔`
        : `Domain "${currentHostname}" is not authorized in Firebase yet. Open Firebase Console (project gen-lang-client-0283543665) → Authentication → Settings → Authorized domains, click Add domain, enter "${currentHostname}", save, and refresh.`;
    }
    if (code === 'auth/operation-not-allowed') {
      return lang === 'ur'
        ? 'فائر بیس کنسول میں Email/Password لاگ ان ابھی آن نہیں ہے۔ براہ کرم Firebase Authentication میں Email/Password فعال کریں۔'
        : 'Email/Password sign-in is not enabled in Firebase Console yet. Enable Email/Password under Firebase Authentication → Sign-in method.';
    }
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found'
    ) {
      return lang === 'ur' ? 'ای میل یا پاس ورڈ درست نہیں ہے۔' : 'Invalid email or password.';
    }
    if (code === 'auth/invalid-email') {
      return lang === 'ur' ? 'براہ کرم درست ای میل ایڈریس درج کریں۔' : 'Please enter a valid email address.';
    }
    if (code === 'auth/too-many-requests') {
      return lang === 'ur'
        ? 'بہت زیادہ کوششیں ہوئیں۔ براہ کرم کچھ دیر بعد دوبارہ کوشش کریں۔'
        : 'Too many attempts. Please wait a moment and try again.';
    }
    return err instanceof Error ? err.message : 'Sign-in failed.';
  }

  async function handleEmailSignIn(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!email.trim() || !password) {
      setErrorMsg(lang === 'ur' ? 'براہ کرم ای میل اور پاس ورڈ درج کریں۔' : 'Please enter both email and password.');
      return;
    }
    setSubmitting(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err: unknown) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePasswordReset() {
    setErrorMsg(null);
    setSuccessMsg(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMsg(t(lang, 'enterEmailForReset'));
      return;
    }
    setResetting(true);
    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
      setSuccessMsg(t(lang, 'resetSentMsg').replace('{email}', trimmedEmail));
    } catch (err: unknown) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setResetting(false);
    }
  }

  const busy = submitting || resetting;

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="min-h-screen bg-slate-50 flex flex-col justify-between">
      <div className="flex justify-end p-5">
        <div className="inline-flex items-center p-1 bg-white border border-slate-200 rounded-lg">
          <button
            type="button"
            onClick={() => onLanguageChange('en')}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              lang === 'en' ? 'bg-emerald-800 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            English
          </button>
          <button
            type="button"
            onClick={() => onLanguageChange('ur')}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              lang === 'ur' ? 'bg-emerald-800 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            اردو
          </button>
        </div>
      </div>

      <main className="flex-1 flex items-center justify-center px-4 pb-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8">
          <div className="flex flex-col items-center text-center mb-6">
            {!logoFailed ? (
              <img
                src={AGENCY_INFO.logoUrl}
                alt={AGENCY_INFO.name}
                referrerPolicy="no-referrer"
                onError={() => setLogoFailed(true)}
                className="h-24 w-auto object-contain mb-3"
              />
            ) : (
              <div className="h-16 px-4 flex items-center justify-center bg-emerald-800 text-white font-bold rounded-lg mb-3">
                {AGENCY_INFO.name}
              </div>
            )}
            <h1 className="text-xl font-bold text-slate-900">{t(lang, 'loginTitle')}</h1>
            <p className="text-sm text-slate-600 mt-1">{t(lang, 'loginSubtitle')}</p>
          </div>

          {unauthorizedEmail && (
            <div className="mb-5 p-4 rounded-lg border border-red-200 bg-red-50 text-sm text-red-900">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    {lang === 'ur' ? 'یہ اکاؤنٹ ایڈمن کے طور پر مجاز نہیں ہے' : 'Unauthorized account'}
                  </p>
                  <p className="text-xs text-red-800 mt-1">{unauthorizedEmail}</p>
                  <button
                    type="button"
                    onClick={onSignOutUnauthorized}
                    className="mt-2 text-xs font-semibold underline text-red-900 hover:text-red-700"
                  >
                    {t(lang, 'signOut')}
                  </button>
                </div>
              </div>
            </div>
          )}

          {errorMsg && (
            <div role="alert" className="mb-4 p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800 leading-relaxed">
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div role="status" className="mb-4 p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-900 leading-relaxed flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleEmailSignIn} className="space-y-4">
            <div>
              <label htmlFor="admin-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t(lang, 'emailLabel')}
              </label>
              <input
                id="admin-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nadeembnp@gmail.com"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                disabled={busy}
              />
            </div>

            <div>
              <label htmlFor="admin-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t(lang, 'passwordLabel')}
              </label>
              <input
                id="admin-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                disabled={busy}
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <LogIn className="w-4 h-4" />
              {submitting ? '…' : t(lang, 'signInBtn')}
            </button>

            <button
              type="button"
              onClick={handlePasswordReset}
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-emerald-900 bg-white border border-slate-300 hover:bg-emerald-50 hover:border-emerald-300 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <KeyRound className="w-4 h-4" />
              {resetting ? t(lang, 'resetSending') : t(lang, 'forgotPassword')}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-slate-100 text-xs text-slate-500 space-y-2">
            <div className="flex items-center gap-1.5 text-slate-600 font-medium">
              <Lock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>{t(lang, 'noAccountsNote')}</span>
            </div>
            <p className="leading-relaxed text-slate-500">{t(lang, 'authSetupBody')}</p>
          </div>
        </div>
      </main>

      <footer className="py-4 px-6 text-center text-xs text-slate-500 border-t border-slate-200 bg-white">
        {lang === 'ur' ? AGENCY_INFO.nameUr : AGENCY_INFO.name} · {t(lang, 'mdLabel')}:{' '}
        {lang === 'ur' ? AGENCY_INFO.managingDirectorUr : AGENCY_INFO.managingDirector} ·{' '}
        {t(lang, 'saudiContact')}:{' '}
        <span dir="ltr" className="font-mono tabular-nums">
          {AGENCY_INFO.contact}
        </span>{' '}
        · {t(lang, 'pakistanContact')}:{' '}
        <span dir="ltr" className="font-mono tabular-nums">
          {AGENCY_INFO.contactPk}
        </span>{' '}
        · {lang === 'ur' ? AGENCY_INFO.officeUr : AGENCY_INFO.office}
      </footer>
    </div>
  );
}
