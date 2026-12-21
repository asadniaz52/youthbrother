import React, { useState } from 'react';
import {
  signInWithEmailAndPassword,
  signInWithPopup,
  User,
} from 'firebase/auth';
import { Lock, LogIn, ShieldAlert } from 'lucide-react';
import { AGENCY_INFO } from '../constants/agency';
import { t } from '../i18n/translations';
import { auth, googleProvider } from '../lib/firebase';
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
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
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
        ? 'فائر بیس کنسول میں Email/Password لاگ ان ابھی آن نہیں ہے۔ فوری رسائی کے لیے گوگل سائن ان استعمال کریں۔'
        : 'Email/Password sign-in is not yet enabled in Firebase Console. Use Continue with Google now, or enable Email/Password under Firebase Authentication.';
    }
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found'
    ) {
      return lang === 'ur' ? 'ای میل یا پاس ورڈ درست نہیں ہے۔' : 'Invalid email or password.';
    }
    return err instanceof Error ? err.message : 'Sign-in failed.';
  }

  async function handleEmailSignIn(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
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

  async function handleGoogleSignIn() {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setErrorMsg(formatAuthError(err));
      }
    } finally {
      setSubmitting(false);
    }
  }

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
                  <p className="text-xs text-red-800 mt-1">
                    {unauthorizedEmail}
                  </p>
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
                disabled={submitting}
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
                disabled={submitting}
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <LogIn className="w-4 h-4" />
              {submitting ? '…' : t(lang, 'signInBtn')}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="flex-1 h-px bg-slate-200" />
            <span className="text-xs text-slate-400">{t(lang, 'orDivider')}</span>
            <div className="flex-1 h-px bg-slate-200" />
          </div>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18A11 11 0 0 0 1 12c0 1.77.43 3.45 1.18 4.93l3.66-2.84z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            {t(lang, 'googleSignInBtn')}
          </button>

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
        <span dir="ltr" className="font-mono tabular-nums">
          {AGENCY_INFO.contact}
        </span>{' '}
        · {lang === 'ur' ? AGENCY_INFO.officeUr : AGENCY_INFO.office}
      </footer>
    </div>
  );
}
