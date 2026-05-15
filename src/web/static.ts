// Static endpoints: robots.txt, favicon. Inlined to avoid an asset binding.

export const ROBOTS_TXT = `User-agent: *
Disallow: /
# File URLs are unenumerable; we also do not want them indexed.
`;

// 1KB inline SVG favicon. A blue cloud-arrow.
export const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="12" fill="#0066cc"/>
  <path d="M16 38c-4 0-7-3-7-7s3-7 7-7c1-6 6-10 12-10 7 0 12 5 13 12 4 0 7 3 7 7s-3 8-7 8H30v6h-4v-6H16z" fill="white"/>
  <path d="M28 30v8h-4l6 8 6-8h-4v-8h-4z" fill="white" transform="translate(0,4)"/>
</svg>`;
