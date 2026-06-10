/** Minimal inline-SVG icon set for the Clicker Noir UI. */
import type { CSSProperties } from 'react';

export type IconName =
  | 'logo'
  | 'explorer'
  | 'search'
  | 'git'
  | 'memory'
  | 'agents'
  | 'extensions'
  | 'settings'
  | 'user'
  | 'close'
  | 'chevron-right'
  | 'chevron-down'
  | 'file'
  | 'file-plus'
  | 'folder'
  | 'folder-open'
  | 'folder-plus'
  | 'refresh'
  | 'terminal'
  | 'minimize'
  | 'maximize'
  | 'restore'
  | 'plus'
  | 'play'
  | 'stop'
  | 'restart'
  | 'code'
  | 'google'
  | 'sparkle'
  | 'lock'
  | 'check'
  | 'split'
  | 'bell'
  | 'bell-off'
  | 'trash'
  | 'models';

const PATHS: Record<IconName, JSX.Element> = {
  logo: (
    <>
      <defs>
        <linearGradient id="ck-logo-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#C7CDD6" />
          <stop offset="100%" stopColor="#3A4049" />
        </linearGradient>
        <linearGradient id="ck-logo-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFE7A8" />
          <stop offset="100%" stopColor="#B98A2A" />
        </linearGradient>
      </defs>
      <path
        d="M5 5 L7 2.4 L8.4 5 L10 1.6 L11.6 5 L13 2.4 L15 5 L14.5 6.4 L5.5 6.4 Z"
        fill="url(#ck-logo-gold)"
      />
      <path
        d="M6 7.4 L6 15.6 L8 13.8 L9.1 16.6 L10.5 16 L9.4 13.4 L11.9 13.2 Z"
        fill="url(#ck-logo-grad)"
        stroke="#0B0D10"
        strokeWidth="0.5"
        strokeLinejoin="round"
      />
    </>
  ),
  explorer: (
    <path
      d="M3 4h5l1.5 2H17v9a1 1 0 01-1 1H4a1 1 0 01-1-1V4z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
    />
  ),
  search: (
    <>
      <circle cx="9" cy="9" r="5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M13 13l4 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </>
  ),
  git: (
    <>
      <circle cx="6" cy="5" r="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="6" cy="15" r="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="14" cy="10" r="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M6 7v6M8 10h4M6 13a6 6 0 016-3" stroke="currentColor" strokeWidth="1.4" fill="none" />
    </>
  ),
  memory: (
    <>
      <rect x="4" y="4" width="12" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M7 4V2M10 4V2M13 4V2M7 18v-2M10 18v-2M13 18v-2M4 7H2M4 10H2M4 13H2M18 7h-2M18 10h-2M18 13h-2" stroke="currentColor" strokeWidth="1.2" />
      <rect x="8" y="8" width="4" height="4" fill="currentColor" />
    </>
  ),
  agents: (
    <>
      <rect x="4" y="6" width="12" height="9" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="8" cy="10.5" r="1" fill="currentColor" />
      <circle cx="12" cy="10.5" r="1" fill="currentColor" />
      <path d="M10 3v3M7 15v2M13 15v2" stroke="currentColor" strokeWidth="1.4" />
    </>
  ),
  extensions: (
    <path
      d="M8 3h4v3h3v4h-3v3H8v-3H5V6h3V3z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
    />
  ),
  settings: (
    <>
      <circle cx="10" cy="10" r="2.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path
        d="M10 2l1 2.2 2.4-.6.6 2.4L16 8l-1 2 1 2-2 .6-.6 2.4-2.4-.6L10 18l-1-2.2-2.4.6L6 14 4 12l1-2-1-2 2-.6L6.6 5 9 5.6 10 2z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.1"
      />
    </>
  ),
  user: (
    <>
      <circle cx="10" cy="7" r="3" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M4 17a6 6 0 0112 0" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </>
  ),
  close: <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />,
  'chevron-right': <path d="M8 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />,
  'chevron-down': <path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />,
  file: (
    <path
      d="M6 3h5l4 4v10a1 1 0 01-1 1H6a1 1 0 01-1-1V4a1 1 0 011-1z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
    />
  ),
  folder: (
    <path
      d="M3 5h4l1.5 2H17v8a1 1 0 01-1 1H4a1 1 0 01-1-1V5z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
    />
  ),
  'folder-open': (
    <path
      d="M3 5h4l1.5 2H17v2H6l-2 7H3V5z M5 16l2-7h12l-2 7H5z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinejoin="round"
    />
  ),
  'file-plus': (
    <>
      <path
        d="M6 3h5l4 4v10a1 1 0 01-1 1H6a1 1 0 01-1-1V4a1 1 0 011-1z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
      />
      <path d="M10 10v6M7 13h6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </>
  ),
  'folder-plus': (
    <>
      <path
        d="M3 5h4l1.5 2H17v8a1 1 0 01-1 1H4a1 1 0 01-1-1V5z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
      />
      <path d="M10 10v4M8 12h4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </>
  ),
  refresh: (
    <path
      d="M4 8a6 6 0 0110-3l2-2v6h-6l3-2.6a4 4 0 10-7 3.4M16 12a6 6 0 01-10 3l-2 2v-6h6l-3 2.6A4 4 0 0014 9.6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  play: <path d="M6 4l10 6-10 6V4z" fill="currentColor" />,
  stop: <rect x="5" y="5" width="10" height="10" rx="1" fill="currentColor" />,
  restart: (
    <path
      d="M4 5v4h4M4 9a6 6 0 1110 4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
    />
  ),
  code: (
    <path
      d="M7 6l-4 4 4 4M13 6l4 4-4 4M11 4l-2 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  terminal: (
    <>
      <rect x="3" y="4" width="14" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <path d="M6 8l3 2-3 2M11 12h3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  minimize: <path d="M4 10h12" stroke="currentColor" strokeWidth="1.2" />,
  maximize: <rect x="4" y="4" width="12" height="12" rx="1" fill="none" stroke="currentColor" strokeWidth="1.2" />,
  restore: (
    <>
      <rect x="6" y="6" width="9" height="9" rx="1" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <path d="M6 8V5h9v9h-3" fill="none" stroke="currentColor" strokeWidth="1.2" />
    </>
  ),
  plus: <path d="M10 4v12M4 10h12" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />,
  google: (
    <>
      <path d="M17.6 10.2c0-.6-.05-1.2-.16-1.8H10v3.4h4.3a3.7 3.7 0 01-1.6 2.4v2h2.6c1.5-1.4 2.3-3.5 2.3-6z" fill="#4285F4" />
      <path d="M10 18c2.2 0 4-.7 5.3-2l-2.6-2c-.7.5-1.6.8-2.7.8-2.1 0-3.9-1.4-4.5-3.3H2.8v2.1A8 8 0 0010 18z" fill="#34A853" />
      <path d="M5.5 11.5a4.8 4.8 0 010-3V6.4H2.8a8 8 0 000 7.2l2.7-2.1z" fill="#FBBC05" />
      <path d="M10 5.4c1.2 0 2.2.4 3 1.2l2.3-2.3A8 8 0 002.8 6.4l2.7 2.1C6.1 6.8 7.9 5.4 10 5.4z" fill="#EA4335" />
    </>
  ),
  sparkle: (
    <path
      d="M10 3l1.6 4.4L16 9l-4.4 1.6L10 15l-1.6-4.4L4 9l4.4-1.6L10 3z"
      fill="currentColor"
    />
  ),
  lock: (
    <>
      <rect x="5" y="9" width="10" height="7" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <path d="M7 9V7a3 3 0 016 0v2" fill="none" stroke="currentColor" strokeWidth="1.3" />
    </>
  ),
  check: <path d="M4 10l4 4 8-8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />,
  split: (
    <>
      <rect x="3" y="4" width="14" height="12" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <path d="M10 4v12" stroke="currentColor" strokeWidth="1.3" />
    </>
  ),
  bell: (
    <>
      <path d="M6 9a4 4 0 018 0c0 3 1 4 1.5 5h-11C5 13 6 12 6 9z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M8.5 16a1.5 1.5 0 003 0" fill="none" stroke="currentColor" strokeWidth="1.3" />
    </>
  ),
  'bell-off': (
    <>
      <path d="M6 9a4 4 0 018 0c0 3 1 4 1.5 5h-11C5 13 6 12 6 9z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M3 3l14 14" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </>
  ),
  trash: (
    <>
      <path d="M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round" />
    </>
  ),
  models: (
    <>
      <path d="M10 3L3 7l7 4 7-4-7-4z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M3 10l7 4 7-4" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M3 13l7 4 7-4" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    </>
  ),
};

export function Icon({
  name,
  size = 18,
  style,
  className,
}: {
  name: IconName;
  size?: number;
  style?: CSSProperties;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      className={className}
      style={{ display: 'block', flexShrink: 0, ...style }}
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}
