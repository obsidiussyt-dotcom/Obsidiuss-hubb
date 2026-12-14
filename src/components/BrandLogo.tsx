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
    <img
      src="/assets/aistudio/channels4_profile_184c16ee.jpg"
      alt="Obsidiuss Hub Logo"
      width={size}
      height={size}
      className={`rounded-md object-cover shrink-0 ${className}`}
      referrerPolicy="no-referrer"
    />
  );
};
