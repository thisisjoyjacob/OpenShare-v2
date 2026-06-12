# Design System — freeshare

## Product Context
- **What this is:** Temporary file sharing on Cloudflare — curl-friendly, auto-expiring, one-shot download by default.
- **Who it's for:** Developers and terminal users who want to move a file fast without an account.
- **Space/industry:** Developer file hosts. Peers: bashupload.com, transfer.sh, 0x0.st, oshi.at, temp.sh. (Not WeTransfer — different audience.)
- **Project type:** Single-purpose web app + curl API, served entirely by the Worker.

## Aesthetic Direction
- **Direction:** Refined Terminal / Industrial-utilitarian — "the terminal, art-directed."
- **Decoration level:** Minimal. One signature motif: a blinking monospace block cursor `▋`.
- **Mood:** Fast, precise, honest, a little bit hacker — but designed by someone with taste. The category has never made the terminal aesthetic genuinely beautiful; that's the opening.
- **Reference feel:** charm.sh, Warp, val.town — not WeTransfer.
- **Reference sites:** (worked from design knowledge; no live competitive research run)

## Typography
- **Display/Hero/Wordmark:** JetBrains Mono (700–800) — the monospace wordmark IS the brand. Unmistakable signal of who this is for.
- **Body / legal prose:** Geist (400–500) — readable proportional sans so terms/privacy/DMCA stay legible.
- **UI/Labels:** JetBrains Mono (uppercase, letter-spacing ~1px, 11–13px) for field labels and meta.
- **Data/Tables:** JetBrains Mono with `font-variant-numeric: tabular-nums` (file sizes, download counts, expiry countdowns).
- **Code/curl/links:** JetBrains Mono.
- **Loading:** Google Fonts —
  `https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;700;800&family=Geist:wght@400;500;600&display=swap`
  (or self-host via Bunny Fonts for zero third-party requests — preferred long-term).
- **Scale (px):** wordmark/h1 `clamp(40,8vw,68)` · heading 24 · subhead 20 · body 16 · small 14 · meta 11–13. Display tracking `-1.5px to -2px`; mono body tracking normal.

## Color
- **Approach:** Restrained — monochrome canvas + ONE signal color. **Dark-first** (default theme is dark; light is opt-in).
- **Signal color rationale (core principle):** Files self-destruct, so the accent signals **ephemerality/caution**, not trust/permanence. Amber, not blue. Color tied to product meaning.

### Dark (default)
- `--bg` **#111110** · `--surface` **#1a1a18** · `--surface-2` **#222220**
- `--ink` **#ededec** · `--muted` **#8a8a85** · `--border` **#2a2a27**
- `--accent` **#ffa033** (fills, cursor, primary action) · `--accent-text` **#ffb454** (links/amber text on dark)
- `--success` **#5ec26a** · `--error` **#ff5c5c** · `--info` **#6aa6ff**

### Light (opt-in, warm paper)
- `--bg` **#faf9f6** · `--surface` **#f0eee8** · `--surface-2` **#e8e5dd**
- `--ink` **#1a1a18** · `--muted` **#6b6a64** · `--border` **#e0ddd4**
- `--accent` **#d97316** (accessible deep amber for fills) · `--accent-text` **#b75e0f** (amber text/links on light)
- `--success` **#1f8a3b** · `--error` **#c81e1e** · `--info` **#1d6fd6**

- **Dark mode strategy:** dark is the source-of-truth design; light redesigns surfaces to warm paper and uses a deeper, higher-contrast amber so accent text stays AA-legible on light backgrounds.

## Spacing
- **Base unit:** 4px.
- **Density:** comfortable (dense-but-airy — it's a single action).
- **Scale:** 2xs(4) xs(8) sm(12) md(16) lg(24) xl(32) 2xl(48) 3xl(64).

## Layout
- **Approach:** Grid-disciplined, narrow single column. First viewport reads like a poster (wordmark + curl one-liner as headline), drop zone as the second beat.
- **Grid:** single column, content-centered.
- **Max content width:** ~640px for the app; ~760px for marketing/legal reading width.
- **Border radius:** near-sharp — **2px** default (`sm`), **0** acceptable for full-bleed bars. Terminal hard edges; never bubbly uniform radius (AI-slop tell).

## Motion
- **Approach:** Minimal-functional + one signature.
- **Signature:** blinking block cursor `▋` on the wordmark (1.1s steps blink); **ASCII progress bar** `[████████░░░░] 60%` for uploads instead of a smooth fill — the upload reads like a terminal job.
- **Easing:** enter `ease-out` · exit `ease-in` · move `ease-in-out`.
- **Duration:** micro 50–100ms · short 150–250ms · medium 250–400ms · long 400–700ms.

## Anti-slop guardrails (never ship)
- No purple/violet gradients; the only accent is amber.
- No bubbly uniform border-radius — stay near-sharp (≤2px).
- No 3-column icon-in-colored-circle feature grids; no centered-everything stock-hero.
- No trust-blue as the primary accent (contradicts the ephemerality thesis).

## Decisions Log
| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-06-12 | Initial design system created | Created by /design-consultation; worked from design knowledge (no live research, no outside voices), single proposal accepted. |
| 2026-06-12 | Accent = amber #ffa033, not blue | Core principle: a service whose premise is impermanence should signal ephemerality/caution, not permanence/trust. |
| 2026-06-12 | Monospace wordmark (JetBrains Mono) | Terminal-native identity; unambiguous audience signal. Geist reserved for readable body/legal prose. |
| 2026-06-12 | Dark-first, near-sharp (2px) corners, ASCII progress bar | Feels like a real terminal; memorable, anti-slop, low-cost delight. |
| 2026-06-12 | Default expiry shortened to 1 day | Reinforces the ephemerality identity (server default + UI). |
