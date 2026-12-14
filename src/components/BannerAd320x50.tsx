import React, { useEffect, useRef } from 'react';

const BANNER_320X50_SCRIPT_SRC =
  'https://bellnewyork.org/22/55c33d2960a70ec7e9fe4665a963f7d7';

export const BannerAd320x50: React.FC<{ className?: string }> = ({
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    container.innerHTML = '';

    // Set atOptions on window
    (window as Window & { atOptions?: Record<string, unknown> }).atOptions = {
      key: '55c33d2960a70ec7e9fe4665a963f7d7',
      format: 'iframe',
      height: 50,
      width: 320,
      params: {},
    };

    const script = document.createElement('script');
    script.setAttribute('data-cfasync', 'false');
    script.src = BANNER_320X50_SCRIPT_SRC;
    script.async = true;
    container.appendChild(script);

    return () => {
      container.innerHTML = '';
    };
  }, []);

  return (
    <div className={`w-full flex justify-center ${className}`}>
      <div
        ref={containerRef}
        aria-label="Advertisement 320x50"
        className="w-[320px] max-w-full h-[50px] bg-white border border-slate-200 rounded-md overflow-hidden flex items-center justify-center"
      />
    </div>
  );
};
