import React, { useEffect, useRef } from 'react';

const NATIVE_BANNER_SCRIPT_SRC =
  'https://bellnewyork.org/21/53e0c64ea862d60d5e7af9e59d9d0a66';
const NATIVE_BANNER_CONTAINER_ID = 'container-53e0c64ea862d60d5e7af9e59d9d0a66';

export const NativeBannerAd: React.FC<{ className?: string }> = ({
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const scriptHostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    const scriptHost = scriptHostRef.current;
    if (!container || !scriptHost) return;

    container.innerHTML = '';
    scriptHost.innerHTML = '';

    const script = document.createElement('script');
    script.async = true;
    script.setAttribute('fetchpriority', 'high');
    script.setAttribute('data-cfasync', 'false');
    script.src = NATIVE_BANNER_SCRIPT_SRC;
    scriptHost.appendChild(script);

    return () => {
      container.innerHTML = '';
      scriptHost.innerHTML = '';
    };
  }, []);

  return (
    <div className={`w-full flex justify-center ${className}`}>
      <div className="w-full max-w-[360px] sm:max-w-[420px] rounded-md bg-white border border-slate-200 p-1.5 overflow-hidden">
        <div
          id={NATIVE_BANNER_CONTAINER_ID}
          ref={containerRef}
          aria-label="Sponsored Native Banner"
          className="w-full min-h-[50px] max-h-[110px] overflow-hidden"
        />
        <div ref={scriptHostRef} className="hidden" aria-hidden="true" />
      </div>
    </div>
  );
};
