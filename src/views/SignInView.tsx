import React from 'react';
import { MessageSquare, ArrowLeft, ArrowRight } from 'lucide-react';
import { AuthExperience } from '../components/AuthExperience';
import { BrandLogo } from '../components/BrandLogo';
import { useAuth } from '../context/AuthContext';
import { UserAvatar } from '../components/UserAvatar';
import { RoleBadge } from '../components/RoleBadge';
import type { NavigateOptions } from '../App';

interface SignInViewProps {
  onNavigate?: (tab: string, options?: NavigateOptions) => void;
  isGate?: boolean;
}

export const SignInView: React.FC<SignInViewProps> = ({
  onNavigate,
  isGate = false,
}) => {
  const { profile, isVerifiedUser, signOut } = useAuth();

  return (
    <div className="min-h-[calc(100dvh-4rem)] flex flex-col items-center justify-center py-10 px-4 sm:px-6 bg-slate-50">
      <div className="w-full max-w-md space-y-4">
        {!isGate && onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-zinc-950 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
        )}

        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="h-1 w-full bg-blue-700" />
          <div className="p-6 sm:p-8">
            <div className="flex items-center gap-3 pb-5 mb-5 border-b border-slate-200">
              <BrandLogo size={38} />
              <div>
                <h1 className="text-lg font-bold tracking-tight text-zinc-950">
                  Sign in
                </h1>
                <p className="text-xs text-slate-500">OBSIDIUSS HUB</p>
              </div>
            </div>

            {profile && isVerifiedUser && !isGate ? (
              <div className="space-y-5 text-center">
                <UserAvatar
                  src={profile.photoURL}
                  name={profile.displayName}
                  sizeClass="w-16 h-16 text-xl"
                  className="rounded-lg mx-auto border border-slate-200"
                />
                <div className="space-y-1">
                  <h2 className="text-lg font-bold text-zinc-950">
                    {profile.displayName}
                  </h2>
                  <div className="flex items-center justify-center gap-2 pt-0.5">
                    <RoleBadge role={profile.role} size="sm" />
                    <span className="text-xs text-slate-500 font-mono">{profile.email}</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate?.('dashboard')}
                    className="min-h-[40px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-md bg-zinc-950 text-white hover:bg-blue-700 text-xs font-semibold transition-colors"
                  >
                    <span>Profile</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate?.('chat')}
                    className="min-h-[40px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-md bg-white hover:bg-slate-50 border border-slate-200 text-zinc-900 text-xs font-semibold transition-colors"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-blue-700" />
                    <span>Chat</span>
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
              <AuthExperience
                onSuccess={() => onNavigate?.('home')}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
