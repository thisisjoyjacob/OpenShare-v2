// Static endpoints: robots.txt, favicon, QR library. Inlined to avoid an asset binding.

export { QRCODE_JS } from './qrcode-lib';

export const ROBOTS_TXT = `User-agent: *
Disallow: /
# File URLs are unenumerable; we also do not want them indexed.
`;

// Inline SVG favicon. Terminal prompt: amber chevron + blinking block cursor
// on a near-black tile. Matches DESIGN.md (mono + amber-for-ephemerality).
export const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="6" fill="#111110"/>
  <path d="M16 22 L28 32 L16 42" fill="none" stroke="#ffa033" stroke-width="5" stroke-linecap="square" stroke-linejoin="miter"/>
  <rect x="34" y="36" width="14" height="6" fill="#ffa033"/>
</svg>`;
