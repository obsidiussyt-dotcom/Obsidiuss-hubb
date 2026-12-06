import React from 'react';
import {
  MessageSquare,
  Film,
  Download,
  UserCheck,
  ArrowLeft,
  ArrowRight,
  Lock,
} from 'lucide-react';
import { AuthExperience } from '../components/AuthExperience';
import { BrandLogo } from '../components/BrandLogo';
import { useAuth } from '../context/AuthContext';
import { UserAvatar } from '../components/UserAvatar';
import { RoleBadge } from '../components/RoleBadge';
import type { NavigateOptions } from '../App';

interface SignInViewProps {
  onNavigate?: (tab: string, options?: NavigateOptions) => void;
  onOpenRules: () => void;
  isGate?: boolean;
}

export const SignInView: React.FC<SignInViewProps> = ({
  onNavigate,
  onOpenRules,
  isGate = false,
}) => {
  const { profile, isVerifiedUser, signOut } = useAuth();

  return (
    <div className="min-h-[100dvh] flex items-center py-8 sm:py-12 px-4 sm:px-6 lg:px-8 bg-slate-50">
      <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
        {/* Auth Card */}
        <div className="animate-fade-up order-1 lg:order-2 lg:col-span-6 rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden flex flex-col">
          <div className="h-1 w-full bg-blue-700" />
          <div className="p-6 sm:p-9 flex-1 flex flex-col justify-center">
            <div className="flex lg:hidden items-center gap-3 pb-5 mb-5 border-b border-slate-200">
              <BrandLogo size={40} />
              <div>
                <p className="text-base font-extrabold tracking-tight text-zinc-950">
                  OBSIDIUSS HUB
                </p>
                <p className="text-xs text-slate-500">Creator: Obsidiuss</p>
              </div>
            </div>

            {profile && isVerifiedUser && !isGate ? (
              <div className="space-y-6 text-center">
                <UserAvatar
                  src={profile.photoURL}
                  name={profile.displayName}
                  sizeClass="w-20 h-20 text-2xl"
                  className="rounded-xl mx-auto border border-slate-200"
                />
                <div className="space-y-1">
                  <h2 className="text-xl font-extrabold text-zinc-950">
                    Welcome back, {profile.displayName}
                  </h2>
                  <div className="flex items-center justify-center gap-2 pt-0.5">
                    <RoleBadge role={profile.role} size="sm" />
                    <span className="text-xs text-slate-500 font-mono">({profile.email})</span>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => onNavigate?.('dashboard')}
                    className="min-h-[44px] flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-zinc-950 text-white hover:bg-zinc-800 text-xs font-bold transition"
                  >
                    <span>Open Profile</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate?.('chat')}
                    className="min-h-[44px] flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-zinc-900 text-xs font-semibold transition"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-blue-700" />
                    <span>Live Chat</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => signOut()}
                  className="text-xs font-semibold text-rose-600 hover:text-rose-700 transition"
                >
                  Sign out
                </button>
              </div>
            ) : (
              <div className="space-y-5">
                <div>
                  <div className="flex items-center gap-2 text-xs font-bold text-blue-700 mb-1.5">
                    <Lock className="w-3.5 h-3.5" />
                    <span>{isGate ? 'Sign In or Register to Enter' : 'Member Access'}</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-zinc-950 tracking-tight">
                    Welcome to <span className="text-blue-700">OBSIDIUSS HUB</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Sign in with Google, Email OTP Link, or Email &amp; Password with full member
                    access.
                  </p>
                </div>

                <AuthExperience
                  onSuccess={() => onNavigate?.('home')}
                  onOpenRules={onOpenRules}
                />
              </div>
            )}
          </div>
        </div>

        {/* Showcase Column */}
        <div
          className="animate-fade-up order-2 lg:order-1 lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-6 sm:p-9 shadow-sm flex flex-col justify-between gap-6"
          style={{ animationDelay: '60ms' }}
        >
          <div className="space-y-5">
            {!isGate && onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-zinc-950 transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Overview</span>
              </button>
            )}

            <div className="hidden lg:flex items-center gap-3.5">
              <BrandLogo size={50} />
              <div>
                <p className="text-lg font-extrabold tracking-tight text-zinc-950">
                  OBSIDIUSS HUB
                </p>
                <p className="text-xs text-slate-500">
                  Creator: <span className="text-zinc-950 font-bold">Obsidiuss</span>
                </p>
              </div>
            </div>

            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-zinc-950 leading-[1.14] [text-wrap:balance]">
              Software, <span className="text-blue-700">Reels</span>, Live Chat &amp; Direct
              Messages.
            </h1>

            <p className="text-sm text-slate-600 leading-relaxed">
              Sign in with Google or verified Email OTP to enter OBSIDIUSS HUB — explore verified
              builds, watch vertical creator reels, chat live with members, and send private DMs.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-4 border-t border-slate-200">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="w-8 h-8 rounded-lg bg-zinc-950 text-white flex items-center justify-center">
                <MessageSquare className="w-4 h-4" />
              </div>
              <p className="text-xs font-bold text-zinc-950">Live Chat &amp; DMs</p>
              <p className="text-[11px] text-slate-500">Real-time rooms &amp; private inbox.</p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center">
                <Film className="w-4 h-4" />
              </div>
              <p className="text-xs font-bold text-zinc-950">Vertical Reels</p>
              <p className="text-[11px] text-slate-500">Short clips, likes &amp; comments.</p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="w-8 h-8 rounded-lg bg-zinc-950 text-white flex items-center justify-center">
                <Download className="w-4 h-4" />
              </div>
              <p className="text-xs font-bold text-zinc-950">Verified Releases</p>
              <p className="text-[11px] text-slate-500">Mods, apps &amp; user reviews.</p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center">
                <UserCheck className="w-4 h-4" />
              </div>
              <p className="text-xs font-bold text-zinc-950">Member Profile</p>
              <p className="text-[11px] text-slate-500">Avatar, bio &amp; activity log.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
