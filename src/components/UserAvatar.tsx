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
  online = true,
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

  return (
    <div className="relative inline-block shrink-0">
      {src && !imgError ? (
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className={`${sizeClass} object-cover ${className}`}
        />
      ) : (
        <div
          aria-label={name}
          className={`${sizeClass} bg-zinc-950 border border-zinc-800 flex items-center justify-center font-bold text-white select-none ${className}`}
        >
          {initials}
        </div>
      )}
      <span
        className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white ${
          online ? 'bg-emerald-500' : 'bg-slate-400'
        }`}
        title={online ? 'Online' : 'Offline'}
      />
    </div>
  );
};
