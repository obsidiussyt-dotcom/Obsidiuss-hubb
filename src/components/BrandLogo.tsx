import React from 'react';

interface BrandLogoProps {
  size?: number;
  className?: string;
  animate?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 36,
  className = '',
}) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <rect
        x="4"
        y="4"
        width="56"
        height="56"
        rx="8"
        fill="#0a0a0a"
      />
      <polygon points="32,14 16,32 32,26" fill="#ffffff" />
      <polygon points="32,14 48,32 32,26" fill="#1d4ed8" />
      <polygon points="16,32 32,50 32,38" fill="#1d4ed8" />
      <polygon points="48,32 32,50 32,38" fill="#ffffff" opacity="0.2" />
      <polygon points="32,25 38,32 32,39 26,32" fill="#ffffff" />
      <polygon points="32,28.5 34.5,32 32,35.5 29.5,32" fill="#1d4ed8" />
    </svg>
  );
};
