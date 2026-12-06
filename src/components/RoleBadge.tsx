import React from 'react';
import { Crown, Shield, ShieldCheck, Star, User, Code2 } from 'lucide-react';

export type RoleType = 'Creator' | 'Admin' | 'VIP' | 'Moderator' | 'Member' | string;

interface RoleBadgeProps {
  role?: RoleType;
  size?: 'xs' | 'sm' | 'md';
  showIcon?: boolean;
  className?: string;
}

export const RoleBadge: React.FC<RoleBadgeProps> = ({
  role = 'Member',
  size = 'sm',
  showIcon = true,
  className = '',
}) => {
  const norm = (role || 'Member').trim().toLowerCase();

  const getConfig = () => {
    switch (norm) {
      case 'creator':
      case 'owner':
        return {
          label: 'Creator',
          icon: Crown,
          container: 'bg-zinc-950 text-white border-zinc-950 font-bold',
          iconColor: 'text-blue-400',
        };
      case 'admin':
      case 'administrator':
        return {
          label: 'Admin',
          icon: Shield,
          container: 'bg-blue-700 text-white border-blue-700 font-bold',
          iconColor: 'text-white',
        };
      case 'moderator':
      case 'mod':
        return {
          label: 'Moderator',
          icon: ShieldCheck,
          container: 'bg-blue-50 text-blue-800 border-blue-200 font-bold',
          iconColor: 'text-blue-700',
        };
      case 'developer':
      case 'dev':
        return {
          label: 'Developer',
          icon: Code2,
          container: 'bg-zinc-900 text-white border-zinc-900 font-semibold',
          iconColor: 'text-blue-300',
        };
      case 'vip':
      case 'booster':
        return {
          label: 'VIP',
          icon: Star,
          container: 'bg-blue-600 text-white border-blue-600 font-bold',
          iconColor: 'text-white',
        };
      case 'member':
      default:
        return {
          label: 'Member',
          icon: User,
          container: 'bg-slate-100 text-zinc-800 border-slate-200 font-medium',
          iconColor: 'text-slate-600',
        };
    }
  };

  const config = getConfig();
  const Icon = config.icon;

  const sizeStyle =
    size === 'xs'
      ? 'text-[10px] px-1.5 py-0.5 gap-1'
      : size === 'md'
      ? 'text-xs px-2.5 py-1 gap-1.5'
      : 'text-[11px] px-2 py-0.5 gap-1.5';

  return (
    <span
      className={`inline-flex items-center tracking-tight border rounded-md uppercase ${config.container} ${sizeStyle} ${className}`}
    >
      {showIcon && <Icon className={`w-3 h-3 shrink-0 ${config.iconColor}`} />}
      <span>{config.label}</span>
    </span>
  );
};
