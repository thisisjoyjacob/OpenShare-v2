// Single source of truth for the freeshare design system.
// See DESIGN.md. Dark-first; light is opt-in via the OS (prefers-color-scheme).
// Every HTML surface (home, legal, download, admin) imports THEME_CSS + FONT_LINKS
// so the palette / type can never drift between pages.

// Google Fonts: JetBrains Mono (brand/display/mono) + Geist (body prose).
export const FONT_LINKS = `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;700;800&family=Geist:wght@400;500;600&display=swap" rel="stylesheet">`;

// Design tokens + reset + shared component styles. Inlined into every page's <style>.
export const THEME_CSS = `
:root{
  --bg:#111110;--surface:#1a1a18;--surface-2:#222220;
  --ink:#ededec;--muted:#8a8a85;--border:#2a2a27;
  --accent:#ffa033;--accent-text:#ffb454;--accent-ink:#111110;
  --error:#ff5c5c;--success:#5ec26a;--info:#6aa6ff;
  --mono:"JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,monospace;
  --sans:"Geist",-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;
  --radius:2px;
}
@media (prefers-color-scheme:light){:root{
  --bg:#faf9f6;--surface:#f0eee8;--surface-2:#e8e5dd;
  --ink:#1a1a18;--muted:#6b6a64;--border:#e0ddd4;
  --accent:#d97316;--accent-text:#b75e0f;--accent-ink:#ffffff;
  --error:#c81e1e;--success:#1f8a3b;--info:#1d6fd6;
}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;font:16px/1.6 var(--sans);color:var(--ink);background:var(--bg);-webkit-font-smoothing:antialiased}
a{color:var(--accent-text);text-underline-offset:2px}
.mono{font-family:var(--mono)}
/* wordmark + signature blinking block cursor */
.brand{font-family:var(--mono);font-weight:800;letter-spacing:-0.5px;color:var(--ink)}
.cur{color:var(--accent);animation:fs-blink 1.1s steps(1) infinite}
@keyframes fs-blink{50%{opacity:0}}
@media (prefers-reduced-motion:reduce){.cur{animation:none}}
/* primary action */
.btn{display:inline-block;font-family:var(--mono);font-weight:700;font-size:14px;
  background:var(--accent);color:var(--accent-ink);padding:11px 20px;border:1px solid var(--accent);
  border-radius:var(--radius);text-decoration:none;cursor:pointer;text-align:center}
.btn:hover:not(:disabled){filter:brightness(1.08)}
.btn:disabled{background:var(--surface-2);border-color:var(--border);color:var(--muted);cursor:not-allowed;filter:none}
.btn-secondary{background:transparent;color:var(--ink);border-color:var(--border)}
.btn-secondary:hover{border-color:var(--accent)}
/* inputs */
input[type=text],input[type=password],input[type=number],select{
  width:100%;font-family:var(--mono);font-size:14px;background:var(--bg);color:var(--ink);
  border:1px solid var(--border);border-radius:var(--radius);padding:10px 12px}
input:focus,select:focus{outline:none;border-color:var(--accent)}
code{font-family:var(--mono);font-size:0.92em;background:var(--surface);color:var(--ink);
  padding:2px 6px;border-radius:var(--radius)}
/* field label, terminal style */
.fld{display:block;font-family:var(--mono);font-size:11px;text-transform:uppercase;
  letter-spacing:1px;color:var(--muted);margin:0 0 6px}
/* ephemerality pill */
.expire-pill{display:inline-block;font-family:var(--mono);font-size:11px;color:var(--accent-text);
  border:1px solid color-mix(in srgb,var(--accent) 45%,transparent);
  background:color-mix(in srgb,var(--accent) 10%,transparent);border-radius:var(--radius);padding:3px 8px}
footer{margin-top:48px;text-align:center;color:var(--muted);font-family:var(--mono);font-size:12px}
footer a{color:var(--muted);margin:0 8px}
footer a:hover{color:var(--accent-text)}
`;
