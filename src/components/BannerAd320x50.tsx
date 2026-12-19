import React, { useEffect, useRef } from 'react';

const BANNER_320X50_KEY = '55c33d2960a70ec7e9fe4665a963f7d7';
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

    const atOptions = {
      key: BANNER_320X50_KEY,
      format: 'iframe',
      height: 50,
      width: 320,
      params: {},
    };

    // Define atOptions globally before script insertion
    (window as Window & { atOptions?: Record<string, unknown> }).atOptions = atOptions;

    const optionsScript = document.createElement('script');
    optionsScript.type = 'text/javascript';
    optionsScript.text = `window.atOptions = ${JSON.stringify(atOptions)};`;
    container.appendChild(optionsScript);

    const script = document.createElement('script');
    script.type = 'text/javascript';
    script.setAttribute('data-cfasync', 'false');
    script.async = false;
    script.src = BANNER_320X50_SCRIPT_SRC;
    container.appendChild(script);

    return () => {
      container.innerHTML = '';
    };
  }, []);

  return (
    <div className={`w-full flex justify-center overflow-visible ${className}`}>
      <div
        ref={containerRef}
        aria-label="Advertisement 320x50"
        className="w-[320px] max-w-full min-h-[50px] bg-white border border-slate-200 rounded-md overflow-visible flex items-center justify-center"
      />
    </div>
  );
};
