import React, { useEffect } from 'react';

const POPUNDER_SCRIPT_SRC =
  'https://accountut.com/1/75aef573dd3c5c0c630fcc358579406d';
const POPUNDER_SCRIPT_ID = 'obsidiuss-popunder-ad-script';

interface PopunderAdProps {
  enabled: boolean;
}

export const PopunderAd: React.FC<PopunderAdProps> = ({ enabled }) => {
  useEffect(() => {
    const existing = document.getElementById(POPUNDER_SCRIPT_ID);

    if (!enabled) {
      if (existing) existing.remove();
      return;
    }

    if (existing) return;

    const script = document.createElement('script');
    script.id = POPUNDER_SCRIPT_ID;
    script.setAttribute('data-cfasync', 'false');
    script.async = true;
    script.src = POPUNDER_SCRIPT_SRC;
    document.body.appendChild(script);

    return () => {
      const node = document.getElementById(POPUNDER_SCRIPT_ID);
      if (node) node.remove();
    };
  }, [enabled]);

  return null;
};
