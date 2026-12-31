import React, { useState } from 'react';
import { ArrowRight, Lock, Mail, CheckCircle2, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { friendlyFirebaseError } from '../lib/validation';
import { KaizeLogo } from './KaizeLogo';

const HERO_IMG = '/src/assets/images/kaize_auth_hero_1798627451279.jpg';

type Mode = 'login' | 'signup' | 'reset';

export const AuthScreen: React.FC = () => {
  const { signInWithGoogle, signInWithApple, signInWithEmail, signUpWithEmail, sendResetPassword } =
    useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!email.trim()) {
      setError('Please enter your email address.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'reset') {
        await sendResetPassword(email);
        setInfo('Password reset link sent. Check your inbox and spam folder.');
      } else if (mode === 'signup') {
        if (password.length < 6) {
          setError('Password must be at least 6 characters.');
          setBusy(false);
          return;
        }
        await signUpWithEmail(email, password);
        setInfo('Account created. Check your inbox to verify your email address.');
      } else {
        await signInWithEmail(email, password);
      }
    } catch (err) {
      setError(friendlyFirebaseError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleProvider = async (provider: 'google' | 'apple') => {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (provider === 'google') await signInWithGoogle();
      else await signInWithApple();
    } catch (err) {
      setError(friendlyFirebaseError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-[#F5F5F7] grid lg:grid-cols-12">
      {/* Left: Editorial Studio Control Room */}
      <div className="relative lg:col-span-7 min-h-[300px] lg:min-h-screen overflow-hidden flex flex-col justify-between p-6 sm:p-10 lg:p-14 bg-[#0D0D10]">
        {!imgFailed && (
          <img
            src={HERO_IMG}
            alt="KAIZE STUDIOS analog mixing console and acoustic control room"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-75"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0A0A0C] via-[#0A0A0C]/65 to-[#0A0A0C]/45"
        />

        <div className="relative z-10 flex items-center">
          <KaizeLogo size="lg" />
        </div>

        <div className="relative z-10 max-w-xl mt-12 lg:mt-0 space-y-5">
          <h1 className="font-display text-3xl sm:text-5xl font-bold leading-[1.08] tracking-tight text-balance">
            Record, mix, collaborate, and release in one studio.
          </h1>
          <p className="text-sm sm:text-base text-[#C4C4CC] leading-relaxed max-w-lg">
            A multitrack digital audio workstation paired with a real artist and producer community. Zero fake streams, zero placeholder accounts.
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#9E9EA8] pt-1">
            <span>Multitrack Recording</span>
            <span aria-hidden="true">·</span>
            <span>14 Live DSP Effects</span>
            <span aria-hidden="true">·</span>
            <span>WAV &amp; MP3 Export</span>
            <span aria-hidden="true">·</span>
            <span>Cloud Collaboration</span>
          </div>
        </div>
      </div>

      {/* Right: Authentication Panel */}
      <div className="lg:col-span-5 flex items-center justify-center p-6 sm:p-10 lg:p-12 bg-[#0E0E12] border-t lg:border-t-0 lg:border-l border-[#22222A]">
        <div className="w-full max-w-sm space-y-6">
          <div className="space-y-1.5">
            <h2 className="font-display text-2xl font-semibold tracking-tight">
              {mode === 'login'
                ? 'Sign in to your studio'
                : mode === 'signup'
                ? 'Create your account'
                : 'Reset your password'}
            </h2>
            <p className="text-sm text-[#8E8E99]">
              {mode === 'login'
                ? 'Access your projects, tracks, and community feed.'
                : mode === 'signup'
                ? 'Claim your unique username as an artist or producer.'
                : 'Enter your email and we will send a recovery link.'}
            </p>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200 leading-relaxed">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {info && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 leading-relaxed">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{info}</span>
            </div>
          )}

          {mode !== 'reset' && (
            <>
              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleProvider('google')}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#F5F5F7] hover:bg-white text-[#0A0A0C] text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                  </svg>
                  Continue with Google
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleProvider('apple')}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#1A1A22] hover:bg-[#24242E] border border-[#2F2F3B] text-[#F5F5F7] text-sm font-medium flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                    <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
                  </svg>
                  Continue with Apple
                </button>
              </div>

              <div className="flex items-center gap-3 text-xs text-[#6B6B76]">
                <div className="h-px flex-1 bg-[#24242C]" />
                <span>or email</span>
                <div className="h-px flex-1 bg-[#24242C]" />
              </div>
            </>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-xs font-medium text-[#A1A1AA]">
                Email address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#6B6B76] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@studio.com"
                  className="w-full min-h-[44px] pl-10 pr-3 py-2.5 bg-[#14141A] border border-[#282832] focus:border-orange-500 rounded-lg text-sm text-[#F5F5F7] placeholder:text-[#5E5E68] outline-none transition-colors"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="auth-password" className="block text-xs font-medium text-[#A1A1AA]">
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setError(null);
                        setInfo(null);
                      }}
                      className="text-xs text-orange-400 hover:text-orange-300 cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#6B6B76] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-password"
                    type="password"
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'Minimum 6 characters' : 'Enter password'}
                    className="w-full min-h-[44px] pl-10 pr-3 py-2.5 bg-[#14141A] border border-[#282832] focus:border-orange-500 rounded-lg text-sm text-[#F5F5F7] placeholder:text-[#5E5E68] outline-none transition-colors"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {busy
                ? 'Please wait...'
                : mode === 'login'
                ? 'Log in'
                : mode === 'signup'
                ? 'Create account'
                : 'Send reset link'}
              {!busy && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>

          <div className="text-center text-xs text-[#8E8E99] pt-1">
            {mode === 'login' ? (
              <>
                New to KAIZE STUDIOS?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setError(null);
                    setInfo(null);
                  }}
                  className="text-orange-400 hover:text-orange-300 font-medium cursor-pointer"
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                    setInfo(null);
                  }}
                  className="text-orange-400 hover:text-orange-300 font-medium cursor-pointer"
                >
                  Log in
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
