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
        <div className="animate-fade-up order-1 lg:order-2 lg:col-span-6 rounded-lg border border-slate-200 bg-white overflow-hidden flex flex-col">
          <div className="h-1 w-full bg-blue-700" />
          <div className="p-6 sm:p-9 flex-1 flex flex-col justify-center">
            <div className="flex lg:hidden items-center gap-3 pb-5 mb-5 border-b border-slate-200">
              <BrandLogo size={40} />
              <div>
                <p className="text-base font-bold tracking-tight text-zinc-950">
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
                  className="rounded-lg mx-auto border border-slate-200"
                />
                <div className="space-y-1">
                  <h2 className="text-xl font-bold text-zinc-950">
                    {profile.displayName}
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
                    className="min-h-[44px] flex items-center justify-center gap-2 py-2.5 px-4 rounded-md bg-zinc-950 text-white hover:bg-zinc-800 text-xs font-semibold transition-colors"
                  >
                    <span>Open Profile</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate?.('chat')}
                    className="min-h-[44px] flex items-center justify-center gap-2 py-2.5 px-4 rounded-md bg-white hover:bg-slate-50 border border-slate-200 text-zinc-900 text-xs font-semibold transition-colors"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-blue-700" />
                    <span>Live Chat</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => signOut()}
                  className="text-xs font-semibold text-rose-600 hover:text-rose-700 transition-colors"
                >
                  Sign out
                </button>
              </div>
            ) : (
              <div className="space-y-5">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-blue-700 mb-1.5">
                    <Lock className="w-3.5 h-3.5" />
                    <span>{isGate ? 'Sign in or register to continue' : 'Member account'}</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-zinc-950 tracking-tight">
                    Sign in to <span className="text-blue-700">OBSIDIUSS HUB</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Use Google, Email OTP, or Email &amp; Password to access your account.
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
          className="animate-fade-up order-2 lg:order-1 lg:col-span-6 rounded-lg border border-slate-200 bg-white p-6 sm:p-9 flex flex-col justify-between gap-6"
          style={{ animationDelay: '60ms' }}
        >
          <div className="space-y-5">
            {!isGate && onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-zinc-950 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Overview</span>
              </button>
            )}

            <div className="hidden lg:flex items-center gap-3.5">
              <BrandLogo size={50} />
              <div>
                <p className="text-lg font-bold tracking-tight text-zinc-950">
                  OBSIDIUSS HUB
                </p>
                <p className="text-xs text-slate-500">
                  Creator: <span className="text-zinc-950 font-semibold">Obsidiuss</span>
                </p>
              </div>
            </div>

            <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-zinc-950 leading-[1.14] [text-wrap:balance]">
              Software, <span className="text-blue-700">Reels</span>, Live Chat &amp; Direct
              Messages.
            </h1>

            <p className="text-sm text-slate-600 leading-relaxed">
              Sign in with Google or Email OTP to download packages, watch reels, chat with members, and send direct messages.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-4 border-t border-slate-200">
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="w-8 h-8 rounded-md bg-zinc-950 text-white flex items-center justify-center">
                <MessageSquare className="w-4 h-4" />
              </div>
              <p className="text-xs font-bold text-zinc-950">Live Chat &amp; DMs</p>
              <p className="text-xs text-slate-500">Channels and private inbox.</p>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="w-8 h-8 rounded-md bg-blue-700 text-white flex items-center justify-center">
                <Film className="w-4 h-4" />
              </div>
              <p className="text-xs font-bold text-zinc-950">Vertical Reels</p>
              <p className="text-xs text-slate-500">Short clips, likes &amp; comments.</p>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="w-8 h-8 rounded-md bg-zinc-950 text-white flex items-center justify-center">
                <Download className="w-4 h-4" />
              </div>
              <p className="text-xs font-bold text-zinc-950">Verified Releases</p>
              <p className="text-xs text-slate-500">Mods, apps &amp; user reviews.</p>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="w-8 h-8 rounded-md bg-blue-700 text-white flex items-center justify-center">
                <UserCheck className="w-4 h-4" />
              </div>
              <p className="text-xs font-bold text-zinc-950">Member Profile</p>
              <p className="text-xs text-slate-500">Avatar, bio &amp; activity log.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
