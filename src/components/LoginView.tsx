import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { LOGIN_HERO_URL } from '../lib/firebase';
import { t } from '../lib/i18n';
import type { Language } from '../types';

interface LoginViewProps {
  lang: Language;
  onToggleLang: (lang: Language) => void;
  onSignIn: () => Promise<void>;
  error: string | null;
}

export function LoginView({ lang, onToggleLang, onSignIn, error }: LoginViewProps) {
  const [busy, setBusy] = useState(false);

  const handleLogin = async () => {
    setBusy(true);
    try {
      await onSignIn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] grid grid-cols-1 lg:grid-cols-12 items-stretch">
      {/* Left Architectural Visual Panel */}
      <div className="relative hidden lg:flex lg:col-span-7 overflow-hidden bg-slate-900">
        <img
          src={LOGIN_HERO_URL}
          alt="Enterprise IT hardware room"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-85"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-slate-950/20" />
        <div className="absolute inset-x-0 bottom-0 p-12 text-white">
          <p className="text-xs font-medium tracking-wide text-slate-300">
            Enterprise IT Operations
          </p>
          <h2 className="mt-2 text-3xl font-semibold leading-tight max-w-xl [text-wrap:balance]">
            {lang === 'km'
              ? 'គ្រប់គ្រងស្តុកឧបករណ៍ IT ប្រកបដោយតម្លាភាព និងសុវត្ថិភាព'
              : 'Precision control over every IT asset, license, and stock movement.'}
          </h2>
          <div className="mt-8 grid grid-cols-3 gap-6 max-w-lg border-t border-white/15 pt-6 text-xs text-slate-300">
            <div>
              <div className="text-base font-semibold text-white">Inventory</div>
              <div className="mt-1">Assets · Consumables · Licenses</div>
            </div>
            <div>
              <div className="text-base font-semibold text-white">Workflows</div>
              <div className="mt-1">Stock In · Out · Transfer · Count</div>
            </div>
            <div>
              <div className="text-base font-semibold text-white">Governance</div>
              <div className="mt-1">RBAC · Approvals · Audit Log</div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Sign-In Column */}
      <div className="lg:col-span-5 flex flex-col justify-between p-8 sm:p-12 bg-white border-l border-slate-200">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <span className="text-sm font-semibold text-slate-900 truncate whitespace-nowrap">
              {t(lang, 'appName')}
            </span>
          </div>

          <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => onToggleLang('km')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                lang === 'km' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ខ្មែរ
            </button>
            <button
              type="button"
              onClick={() => onToggleLang('en')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                lang === 'en' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              EN
            </button>
          </div>
        </div>

        <div className="max-w-sm w-full mx-auto py-12">
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight [text-wrap:balance]">
            {t(lang, 'loginTitle')}
          </h1>
          <p className="mt-3 text-sm text-slate-600 leading-relaxed">
            {t(lang, 'loginDesc')}
          </p>

          {error && (
            <div className="mt-6 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleLogin}
            disabled={busy}
            className="mt-8 w-full h-11 px-4 flex items-center justify-center gap-3 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#FFFFFF"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
              />
            </svg>
            <span>{busy ? t(lang, 'signingIn') : t(lang, 'signInGoogle')}</span>
          </button>

          <p className="mt-5 text-xs text-slate-500 leading-relaxed">
            {lang === 'km'
              ? 'សិទ្ធិប្រើប្រាស់ត្រូវបានកំណត់តាមតួនាទី (Admin, Manager, Technician, Staff) ដោយស្វ័យប្រវត្តិក្រោយពេលចូលប្រព័ន្ធ។'
              : 'Access permissions are enforced automatically by your assigned role (Admin, Manager, Technician, or Staff).'}
          </p>
        </div>

        <div className="text-xs text-slate-400">
          {t(lang, 'appSubtitle')}
        </div>
      </div>
    </div>
  );
}
