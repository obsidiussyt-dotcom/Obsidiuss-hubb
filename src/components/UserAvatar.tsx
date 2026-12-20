import React from 'react';

interface UserAvatarProps {
  src?: string | null;
  name?: string;
  sizeClass?: string;
  className?: string;
  online?: boolean;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  src,
  name = 'User',
  sizeClass = 'w-8 h-8 text-xs',
  className = '',
  online,
}) => {
  const [imgError, setImgError] = React.useState(false);

  React.useEffect(() => {
    setImgError(false);
  }, [src]);

  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'O';

  const safeSrc = (() => {
    const val = (src || '').trim();
    if (!val) return '';
    if (val.startsWith('/files/') || val.startsWith('/assets/')) return val;
    try {
      const parsed = new URL(val);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
    } catch {
      return '';
    }
    return '';
  })();

  return (
    <div className="relative inline-block shrink-0">
      {safeSrc && !imgError ? (
        <img
          src={safeSrc}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className={`${sizeClass} object-cover border border-slate-200 bg-slate-100 ${className}`}
        />
      ) : (
        <div
          aria-label={name}
          className={`${sizeClass} bg-zinc-950 border border-zinc-800 flex items-center justify-center font-bold text-white select-none ${className}`}
        >
          {initials}
        </div>
      )}
      {typeof online === 'boolean' && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white ${
            online ? 'bg-emerald-600' : 'bg-slate-400'
          }`}
          title={online ? 'Online' : 'Offline'}
        />
      )}
    </div>
  );
};
