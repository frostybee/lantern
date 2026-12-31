// The icons of the components, from Lucide (https://lucide.dev), ISC licence. See NOTICE.
// Only LANTERNO is not from there: it is Lanterno's own.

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
// The name as it is drawn in brand/wordmark-light.svg, in the color of the text around it. The foot of
// the L is its light. One unit is one pixel at a height of 14 pixels. Change the two together.
export const LANTERNO =
  '<svg viewBox="0 0 82.7 14"><path d="M0 0h3v14H0z" fill="currentColor"/><path d="M3 9.8h6.4L12 14H3z" fill="#FFB020"/>' +
  '<path d="M20.5 9a3.7 3.7 0 1 0-7.4 0a3.7 3.7 0 1 0 7.4 0M20.5 4V14M25.5 4V14M25.5 9a3.7 3.7 0 0 1 7.4 0V14M37.4 1V9.8a2.9 2.9 0 0 0 2.9 2.9h.2M35.3 5.3H40.5' +
  'M43.5 9H50.9A3.7 3.7 0 1 0 49.8 11.6M55.3 4V14M55.3 9a3.7 3.7 0 0 1 3.7-3.7h.5M62.2 4V14M62.2 9a3.7 3.7 0 0 1 7.4 0V14M81.4 9a3.7 3.7 0 1 0-7.4 0a3.7 3.7 0 1 0 7.4 0" fill="none" stroke="currentColor" stroke-width="2.6"/></svg>';
export const LIST = svg(
  '<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/>',
);
