// The icons of the components, from Lucide (https://lucide.dev), ISC licence. See NOTICE.
// Only LANTERNO is not from there: it is Lanterno's own logo.

const stroke =
  'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"';
const svg = (body: string) => `<svg viewBox="0 0 24 24" ${stroke}>${body}</svg>`;

export const SEARCH = svg('<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>');
export const SEARCH_X = svg(
  '<path d="m13.5 8.5-5 5"/><path d="m8.5 8.5 5 5"/><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
);
export const CLOSE = svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>');
export const HISTORY = svg(
  '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
);
export const PAGE = svg(
  '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/>',
);
export const HASH = svg(
  '<path d="M4 9h16"/><path d="M4 15h16"/><path d="M10 3 8 21"/><path d="M16 3l-2 18"/>',
);
export const CHEVRON_RIGHT = svg('<path d="m9 18 6-6-6-6"/>');
export const CHEVRON_DOWN = svg('<path d="m6 9 6 6 6-6"/>');
export const ARROW_UP = svg('<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>');
export const ARROW_DOWN = svg('<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>');
export const COLUMNS = svg(
  '<rect x="3" y="3" width="7" height="18" rx="1"/><rect x="14" y="3" width="7" height="18" rx="1"/>',
);
// The lit L: its foot is the light, and a marked word. Every edge of it is on a pixel at 16 pixels.
export const LANTERNO =
  '<svg viewBox="0 0 16 16"><rect width="16" height="16" rx="3.5" fill="#14172E"/>' +
  '<path d="M4 3h3v10H4z" fill="#fff"/><path d="M7 10h6v3H7z" fill="#FFB020"/></svg>';
export const LIST = svg(
  '<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/>',
);
