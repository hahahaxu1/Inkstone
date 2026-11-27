import type { SVGProps } from 'react';

export type IconName =
  | 'folder' | 'file' | 'search' | 'outline' | 'history' | 'settings' | 'plus'
  | 'close' | 'minimize' | 'maximize' | 'more' | 'source' | 'moon' | 'sun'
  | 'check' | 'link' | 'image' | 'export' | 'focus' | 'typewriter' | 'refresh'
  | 'open' | 'save' | 'trash' | 'chevronRight' | 'chevronDown' | 'panel' | 'recovery'
  | 'bold' | 'italic' | 'underline' | 'strike' | 'code' | 'highlight' | 'heading'
  | 'quote' | 'bulletList' | 'orderedList' | 'taskList' | 'table' | 'formula'
  | 'diagram' | 'undo' | 'redo' | 'searchReplace' | 'edit' | 'preview' | 'lock' | 'pin';

interface IconProps extends SVGProps<SVGSVGElement> {
  name: IconName;
  size?: number;
}

export function Icon({ name, size = 18, ...props }: IconProps) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 20 20',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.45,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    ...props
  };

  switch (name) {
    case 'folder': return <svg {...common}><path d="M2.75 5.5h5l1.5 1.75h8v8.5h-14.5z"/><path d="M2.75 5.5v-1.75h5l1.5 1.75"/></svg>;
    case 'file': return <svg {...common}><path d="M5.5 2.75h6l3 3v11.5h-9z"/><path d="M11.5 2.75v3h3"/></svg>;
    case 'search': return <svg {...common}><circle cx="8.75" cy="8.75" r="5"/><path d="m12.5 12.5 4 4"/></svg>;
    case 'outline': return <svg {...common}><path d="M4 5h12M7 10h9M7 15h9"/><path d="M4 9.5v1M4 14.5v1"/></svg>;
    case 'history': return <svg {...common}><path d="M4 6.5V3.75M4 6.5h2.75"/><path d="M4.5 6.25A7 7 0 1 1 3 11"/><path d="M10 6.75V10l2.5 1.5"/></svg>;
    case 'settings': return <svg {...common}><circle cx="10" cy="10" r="2.5"/><path d="M10 2.75v2M10 15.25v2M2.75 10h2M15.25 10h2M4.85 4.85l1.4 1.4M13.75 13.75l1.4 1.4M15.15 4.85l-1.4 1.4M6.25 13.75l-1.4 1.4"/></svg>;
    case 'plus': return <svg {...common}><path d="M10 4v12M4 10h12"/></svg>;
    case 'close': return <svg {...common}><path d="m5 5 10 10M15 5 5 15"/></svg>;
    case 'minimize': return <svg {...common}><path d="M5 10h10"/></svg>;
    case 'maximize': return <svg {...common}><rect x="5" y="5" width="10" height="10"/></svg>;
    case 'more': return <svg {...common} fill="currentColor" stroke="none"><circle cx="5" cy="10" r=".9"/><circle cx="10" cy="10" r=".9"/><circle cx="15" cy="10" r=".9"/></svg>;
    case 'source': return <svg {...common}><path d="m7 5-4 5 4 5M13 5l4 5-4 5M11.5 3.5l-3 13"/></svg>;
    case 'moon': return <svg {...common}><path d="M15.75 12.25A6.5 6.5 0 0 1 7.75 4.2a6.5 6.5 0 1 0 8 8.05Z"/></svg>;
    case 'sun': return <svg {...common}><circle cx="10" cy="10" r="3"/><path d="M10 2v2M10 16v2M2 10h2M16 10h2M4.35 4.35l1.4 1.4M14.25 14.25l1.4 1.4M15.65 4.35l-1.4 1.4M5.75 14.25l-1.4 1.4"/></svg>;
    case 'check': return <svg {...common}><path d="m4.5 10.25 3.5 3.5 7.5-8"/></svg>;
    case 'link': return <svg {...common}><path d="M8.25 11.75 11.75 8.25M7 14.5H5.5a3.5 3.5 0 1 1 0-7H7M13 5.5h1.5a3.5 3.5 0 1 1 0 7H13"/></svg>;
    case 'image': return <svg {...common}><rect x="3" y="4" width="14" height="12" rx="1.5"/><circle cx="7" cy="8" r="1.25"/><path d="m4.5 14 4-4 3 3 2-2 2 3"/></svg>;
    case 'export': return <svg {...common}><path d="M10 12.75V3.5M6.5 7l3.5-3.5L13.5 7"/><path d="M4 10.5v5.25h12V10.5"/></svg>;
    case 'focus': return <svg {...common}><path d="M7 3.5H3.5V7M13 3.5h3.5V7M7 16.5H3.5V13M13 16.5h3.5V13"/></svg>;
    case 'typewriter': return <svg {...common}><path d="M4 5h12M4 9h8M4 13h12M4 17h8"/><path d="M14.5 7.5v3"/></svg>;
    case 'refresh': return <svg {...common}><path d="M16 7a6.5 6.5 0 1 0 .25 5.5"/><path d="M16 3.5V7h-3.5"/></svg>;
    case 'open': return <svg {...common}><path d="M3 6.5h5l1.5 1.75H17l-2 7.75H4.5z"/><path d="M3 6.5V4.75h5l1.5 1.75"/></svg>;
    case 'save': return <svg {...common}><path d="M4 3.5h10l2 2v11H4z"/><path d="M7 3.5v4h6v-4M7 16.5v-5h6v5"/></svg>;
    case 'trash': return <svg {...common}><path d="M4.5 6h11M8 3.5h4M6 6l.75 10.5h6.5L14 6M8.25 9v4.5M11.75 9v4.5"/></svg>;
    case 'chevronRight': return <svg {...common}><path d="M7.5 4.5 13 10l-5.5 5.5"/></svg>;
    case 'chevronDown': return <svg {...common}><path d="m4.5 7.5 5.5 5.5 5.5-5.5"/></svg>;
    case 'panel': return <svg {...common}><rect x="3" y="4" width="14" height="12" rx="1.5"/><path d="M8 4v12"/></svg>;
    case 'recovery': return <svg {...common}><path d="M4.5 6.25V3.5M4.5 6.25h2.75"/><path d="M4.75 6A6.5 6.5 0 1 1 3.5 11"/><path d="M10 6.5V10l2.5 1.5"/></svg>;
    case 'bold': return <svg {...common}><path d="M6 3.75h4.25a3 3 0 0 1 0 6H6zM6 9.75h4.9a3.25 3.25 0 0 1 0 6.5H6z"/></svg>;
    case 'italic': return <svg {...common}><path d="M8.25 3.75h6M5.75 16.25h6M11.75 3.75 8.25 16.25"/></svg>;
    case 'underline': return <svg {...common}><path d="M6 3.5v5.25a4 4 0 0 0 8 0V3.5M5 16.5h10"/></svg>;
    case 'strike': return <svg {...common}><path d="M5 9.75h10M6.5 6.25a3.5 3.5 0 0 1 3.4-2.5h1.2a3.2 3.2 0 0 1 2.7 1.5M13.5 13.5a3.5 3.5 0 0 1-3.4 2.75H9a3.2 3.2 0 0 1-2.7-1.5"/></svg>;
    case 'code': return <svg {...common}><path d="m7 5.5-4 4.5 4 4.5M13 5.5l4 4.5-4 4.5"/></svg>;
    case 'highlight': return <svg {...common}><path d="m6 12 6.75-6.75a1.75 1.75 0 0 1 2.5 2.5L8.5 14.5H6zM5 16.5h10M13.5 7.5l-1-1"/></svg>;
    case 'heading': return <svg {...common}><path d="M4 4v12M13 4v12M4 10h9M16 8.5c.5-.75 1-1 1.75-1 1.1 0 1.75.75 1.75 1.8V16"/></svg>;
    case 'quote': return <svg {...common}><path d="M5 5.5h5v5H6.5v2A2.5 2.5 0 0 1 4 15M12 5.5h5v5h-3.5v2A2.5 2.5 0 0 1 11 15"/></svg>;
    case 'bulletList': return <svg {...common}><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="10" r="1"/><circle cx="4.5" cy="14" r="1"/><path d="M8 6h8M8 10h8M8 14h8"/></svg>;
    case 'orderedList': return <svg {...common}><path d="M3.5 5.5h1v3M3.25 13c.3-.5.7-.75 1.25-.75.8 0 1.25.45 1.25 1.15 0 .55-.3.95-.9 1.35l-1.6 1h2.5"/><path d="M8 6h8M8 10h8M8 14h8"/></svg>;
    case 'taskList': return <svg {...common}><rect x="3.25" y="4.75" width="3.5" height="3.5" rx=".6"/><path d="m4.1 6.5.9.9 1.45-1.8M9 6.5h7.5M3.25 12.5h3.5M9 12.5h7.5M3.25 16.5h3.5M9 16.5h7.5"/></svg>;
    case 'table': return <svg {...common}><rect x="3" y="4" width="14" height="12" rx="1.25"/><path d="M3 8h14M3 12h14M8.5 4v12M13 4v12"/></svg>;
    case 'formula': return <svg {...common}><path d="M14.5 4.5H7.75l4.5 5.5-4.5 5.5h6.75M5 7.5h-.5a1.5 1.5 0 0 0-1.5 1.5v1"/></svg>;
    case 'diagram': return <svg {...common}><rect x="3" y="3.5" width="5" height="4" rx="1"/><rect x="12" y="12.5" width="5" height="4" rx="1"/><path d="M5.5 7.5v3h9v2"/></svg>;
    case 'undo': return <svg {...common}><path d="M7 5 3.5 8.5 7 12M3.75 8.5h7.75a4.5 4.5 0 0 1 0 9H9"/></svg>;
    case 'redo': return <svg {...common}><path d="m13 5 3.5 3.5L13 12M16.25 8.5H8.5a4.5 4.5 0 0 0 0 9H11"/></svg>;
    case 'searchReplace': return <svg {...common}><circle cx="7" cy="7" r="3.5"/><path d="m9.5 9.5 3 3M12 16.5h5M14 14.5l2 2-2 2"/></svg>;
    case 'edit': return <svg {...common}><path d="m5 14.5 1-3.75L13.75 3a1.5 1.5 0 0 1 2.1 0l1.15 1.15a1.5 1.5 0 0 1 0 2.1L9.25 14 5 14.5Z"/><path d="m12.5 4.25 3.25 3.25M4 17h12"/></svg>;
    case 'preview': return <svg {...common}><path d="M2.75 10s2.5-4.25 7.25-4.25S17.25 10 17.25 10 14.75 14.25 10 14.25 2.75 10 2.75 10Z"/><circle cx="10" cy="10" r="2.25"/></svg>;
    case 'lock': return <svg {...common}><rect x="4.25" y="8.25" width="11.5" height="8.5" rx="1.5"/><path d="M6.75 8.25V6.5a3.25 3.25 0 0 1 6.5 0v1.75M10 11.25v2.5"/></svg>;
    case 'pin': return <svg {...common}><path d="m7 3.5 6 6M11.5 2.5l6 6M10 10l-5.5 5.5M4.5 15.5l-1.5 1.5M8.5 5.5l6 6-3 3-6-6z"/></svg>;
  }
}


