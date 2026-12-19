import React, { useEffect, useRef } from 'react';

const BANNER_SCRIPT_SRC = 'https://bellnewyork.org/14/dca25bf613e6d9c6135dc2af35a0ee69';

export const BannerAd728x90: React.FC<{ className?: string }> = ({ className = '' }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    container.innerHTML = '';
    const script = document.createElement('script');
    script.setAttribute('data-cfasync', 'false');
    script.src = BANNER_SCRIPT_SRC;
    script.async = true;
    container.appendChild(script);

    return () => {
      container.innerHTML = '';
    };
  }, []);

  return (
    <div className={`w-full flex justify-center overflow-visible ${className}`}>
      <div
        ref={containerRef}
        aria-label="Advertisement 728x90"
        className="w-full max-w-[728px] min-h-[90px] bg-white border border-slate-200 rounded-md overflow-visible flex items-center justify-center"
      />
    </div>
  );
};
