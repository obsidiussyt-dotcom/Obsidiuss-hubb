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
        rx="14"
        fill="#0a0a0a"
        stroke="#1d4ed8"
        strokeWidth="2.5"
      />
      <path
        d="M32 11L50 21.5V42.5L32 53L14 42.5V21.5L32 11Z"
        fill="#0f172a"
        stroke="#2563eb"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <polygon points="32,16 20,32 32,27" fill="#ffffff" />
      <polygon points="32,16 44,32 32,27" fill="#2563eb" />
      <polygon points="20,32 32,48 32,37" fill="#1d4ed8" />
      <polygon points="44,32 32,48 32,37" fill="#0a0a0a" stroke="#2563eb" strokeWidth="0.75" />
      <polygon points="32,25 37.5,32 32,39 26.5,32" fill="#ffffff" />
      <polygon points="32,28.5 34.5,32 32,35.5 29.5,32" fill="#1d4ed8" />
    </svg>
  );
};
