import React, { useState, useEffect } from 'react';
import {
  X,
  Mail,
  Lock,
  User as UserIcon,
  Eye,
  EyeOff,
  LogIn,
  LogOut,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { UserAvatar } from './UserAvatar';

interface SupabaseAuthModalProps {
  onOpenProfile?: () => void;
}

export const SupabaseAuthModal: React.FC<SupabaseAuthModalProps> = ({ onOpenProfile }) => {
  const {
    user,
    isConfigured,
    displayName,
    email: userEmail,
    avatarUrl,
    authModalOpen,
    closeAuthModal,
    authModalTab,
    setAuthModalTab,
    signInWithEmail,
    signUpWithEmail,
    sendMagicLink,
    signInWithOAuth,
    updateProfileName,
    signOut,
  } = useAuth();
  const { showToast } = useToast();

  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [profileNameInput, setProfileNameInput] = useState(displayName);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    setProfileNameInput(displayName);
  }, [displayName]);

  useEffect(() => {
    if (!authModalOpen) return;
    setErrorMsg(null);
    setInfoMsg(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAuthModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModalOpen, closeAuthModal]);

  if (!authModalOpen) return null;

  const inputCls =
    'w-full px-3 py-2 rounded-md bg-slate-50 border border-slate-200 text-zinc-950 text-xs placeholder-slate-400 focus:bg-white focus:outline-none focus:border-blue-700';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!isConfigured) {
      setErrorMsg('Supabase Auth is not configured in environment variables.');
      return;
    }

    setSubmitting(true);
    try {
      if (authModalTab === 'signin') {
        await signInWithEmail(emailInput, passwordInput);
        showToast('Signed in successfully.', 'success');
        setPasswordInput('');
        closeAuthModal();
      } else if (authModalTab === 'signup') {
        if (passwordInput.length < 6) {
          setErrorMsg('Password must be at least 6 characters.');
          setSubmitting(false);
          return;
        }
        const res = await signUpWithEmail(emailInput, passwordInput, nameInput);
        setPasswordInput('');
        if (res.needsEmailConfirmation) {
          setInfoMsg(
            `Account created! Check ${emailInput.trim()} for your confirmation link to finish signing in.`
          );
        } else {
          showToast('Account created and signed in.', 'success');
          closeAuthModal();
        }
      } else {
        await sendMagicLink(emailInput);
        setInfoMsg(`Magic sign-in link sent to ${emailInput.trim()}. Check your inbox.`);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOAuth = async (provider: 'google' | 'github') => {
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      await signInWithOAuth(provider);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : `Unable to start ${provider} sign-in. Enable ${provider} under Supabase Auth Providers.`
      );
      setSubmitting(false);
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      await updateProfileName(profileNameInput);
      showToast('Display name updated.', 'success');
      setInfoMsg('Display name saved to your account.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update display name.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    setSubmitting(true);
    try {
      await signOut();
      showToast('Signed out.', 'info');
      closeAuthModal();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-[2px]"
      onClick={closeAuthModal}
      role="dialog"
      aria-modal="true"
      aria-labelledby="supabase-auth-modal-title"
    >
      <div
        className="animate-modal-pop w-full max-w-md rounded-lg bg-white border border-slate-200 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-zinc-950 text-white flex items-center justify-center">
              <LogIn className="w-4 h-4" />
            </div>
            <div>
              <h2 id="supabase-auth-modal-title" className="text-sm font-bold text-zinc-950">
                {user ? 'Your Account' : 'Obsidiuss Member Sign In'}
              </h2>
              <p className="text-[11px] text-slate-500">
                {user ? 'Signed in with Supabase Auth' : 'Sign in or create an account via Supabase'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            className="p-1.5 rounded-md text-slate-500 hover:text-zinc-950 hover:bg-slate-200/70 transition-colors"
            aria-label="Close sign in dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-md bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          {infoMsg && (
            <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {user ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3 p-3 rounded-md bg-slate-50 border border-slate-200">
                <UserAvatar name={displayName} src={avatarUrl} sizeClass="w-10 h-10 text-xs" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-zinc-950 truncate">{displayName}</p>
                  <p className="text-xs text-slate-500 truncate">{userEmail}</p>
                </div>
              </div>

              <form onSubmit={handleUpdateProfile} className="space-y-2.5">
                <label className="block text-xs font-semibold text-zinc-900">
                  Community Display Name
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={profileNameInput}
                    onChange={(e) => setProfileNameInput(e.target.value)}
                    placeholder="Your display name"
                    className={inputCls}
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors shrink-0 disabled:opacity-50"
                  >
                    Save
                  </button>
                </div>
              </form>

              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                {onOpenProfile ? (
                  <button
                    type="button"
                    onClick={() => {
                      closeAuthModal();
                      onOpenProfile();
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-slate-200 bg-white hover:border-zinc-950 text-zinc-950 text-xs font-semibold transition-colors"
                  >
                    <UserIcon className="w-3.5 h-3.5 text-blue-700" />
                    <span>My Profile</span>
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-md bg-slate-100">
                {[
                  { id: 'signin' as const, label: 'Sign In' },
                  { id: 'signup' as const, label: 'Create Account' },
                  { id: 'magic' as const, label: 'Magic Link' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setAuthModalTab(tab.id);
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className={`py-1.5 px-2 rounded text-xs font-semibold transition-colors ${
                      authModalTab === tab.id
                        ? 'bg-white text-zinc-950 shadow-sm'
                        : 'text-slate-600 hover:text-zinc-950'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <form onSubmit={handleSubmit} className="space-y-3">
                {authModalTab === 'signup' && (
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-zinc-900">
                      Display Name
                    </label>
                    <div className="relative">
                      <UserIcon className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        maxLength={40}
                        value={nameInput}
                        onChange={(e) => setNameInput(e.target.value)}
                        placeholder="e.g. Alex"
                        className={`${inputCls} pl-8`}
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-zinc-900">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      autoFocus
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="you@example.com"
                      className={`${inputCls} pl-8`}
                    />
                  </div>
                </div>

                {authModalTab !== 'magic' && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-semibold text-zinc-900">
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-zinc-950"
                      >
                        {showPassword ? (
                          <EyeOff className="w-3 h-3" />
                        ) : (
                          <Eye className="w-3 h-3" />
                        )}
                        <span>{showPassword ? 'Hide' : 'Show'}</span>
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={passwordInput}
                        onChange={(e) => setPasswordInput(e.target.value)}
                        placeholder={
                          authModalTab === 'signup' ? 'Min 6 characters' : 'Enter your password'
                        }
                        className={`${inputCls} pl-8`}
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[40px] px-4 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {authModalTab === 'magic' && <Sparkles className="w-3.5 h-3.5" />}
                  <span>
                    {submitting
                      ? 'Please wait...'
                      : authModalTab === 'signin'
                      ? 'Sign In'
                      : authModalTab === 'signup'
                      ? 'Create Account'
                      : 'Send Magic Link'}
                  </span>
                </button>
              </form>

              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-[11px]">
                  <span className="bg-white px-2 text-slate-400">or continue with</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleOAuth('google')}
                  className="min-h-[38px] px-3 py-2 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-zinc-900 transition-colors disabled:opacity-50"
                >
                  Google
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleOAuth('github')}
                  className="min-h-[38px] px-3 py-2 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-zinc-900 transition-colors disabled:opacity-50"
                >
                  GitHub
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
