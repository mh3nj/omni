import React from 'react';

export const OMNI_LOGOMARK_PATH =
  'M600.001,0C268.631,0,.003,150,.003,600s268.628,600,599.998,600,599.996-149.999,599.996-600S931.37,0,600.001,0ZM992.508,857.922c-14.553,26.364-44.268,40.466-74.07,36.137-354.168-51.445-558.972-254.781-612.345-612.109-4.435-29.696,9.359-59.57,35.653-74.062,73.057-40.268,162.116-57.169,258.254-57.169,248.129,0,449.278,112.321,449.278,449.28,0,107.767-20.641,192.467-56.771,257.922Z';

interface OmniLogoProps {
  className?: string;
  color?: string;
  title?: string;
}

/**
 * Pure Omni SVG logomark that automatically reacts to the active theme's
 * `--accent` CSS variable (or an explicit `color` prop).
 */
export const OmniLogo: React.FC<OmniLogoProps> = ({
  className = 'w-8 h-8',
  color = 'var(--accent)',
  title = 'Omni',
}) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 1200 1200"
    className={className}
    style={{ color }}
    role="img"
    aria-label={title}
  >
    <path d={OMNI_LOGOMARK_PATH} fill="currentColor" />
  </svg>
);

export function buildOmniLogoSvgString(fillHex: string): string {
  const safeHex = /^#[0-9a-fA-F]{3,8}$/.test(fillHex) ? fillHex : '#1f9d78';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1200"><path d="${OMNI_LOGOMARK_PATH}" fill="${safeHex}"/></svg>`;
}
