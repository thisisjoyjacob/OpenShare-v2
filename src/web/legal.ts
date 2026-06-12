// Lightweight legal pages. Adjust the placeholder addresses/dates before launch.
// These exist to (a) satisfy CF/registrar AUP and (b) give DMCA agents a target.
// Styling follows DESIGN.md via the shared theme (src/web/theme.ts).

import { THEME_CSS, FONT_LINKS } from './theme';

const LEGAL_CONTACT_EMAIL = 'support@dhumketu.space';
const LEGAL_OPERATOR = 'Dhumketu Ai Labs';
const LEGAL_LAST_UPDATED = '2026-05-15';

function wrap(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>${title} · freeshare</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
${FONT_LINKS}
<style>
${THEME_CSS}
main{max-width:680px;margin:48px auto;padding:0 20px}
h1{font-family:var(--mono);font-weight:800;font-size:26px;letter-spacing:-1px;margin:0 0 8px}
h2{font-family:var(--mono);font-weight:700;font-size:16px;letter-spacing:-0.3px;margin:30px 0 8px}
p,li{color:var(--ink)}
ul,ol{padding-left:22px}
li{margin:4px 0}
.updated{color:var(--muted);font-family:var(--mono);font-size:13px;margin-bottom:24px}
footer{text-align:left}
footer a{margin:0}
</style></head><body><main>${body}
<footer><a href="/">← freeshare.biz</a></footer>
</main></body></html>`;
}

export function renderTerms(): string {
  return wrap('Terms of Service', `
<h1>Terms of Service</h1>
<p class="updated">Last updated: ${LEGAL_LAST_UPDATED}</p>

<h2>1. Service</h2>
<p>freeshare.biz (the "Service") is a temporary file sharing service operated by ${LEGAL_OPERATOR}. Files are stored for a limited time (default 1 day, configurable up to 14 days) and are automatically deleted upon expiration.</p>

<h2>2. Acceptable use</h2>
<p>You may not upload, share, or facilitate the distribution of:</p>
<ul>
  <li>Child sexual abuse material (CSAM). Uploads are scanned automatically.</li>
  <li>Material that infringes copyright, trademark, or other intellectual-property rights.</li>
  <li>Malware, viruses, or files intended to harm computer systems.</li>
  <li>Material that promotes violence, terrorism, or unlawful activity.</li>
  <li>Personal information of others without consent (doxing).</li>
  <li>Content that violates any applicable law.</li>
</ul>

<h2>3. Limits</h2>
<ul>
  <li>Maximum file size: 500 MB.</li>
  <li>Maximum retention: 14 days.</li>
  <li>Rate limits apply per IP address.</li>
</ul>

<h2>4. No warranty</h2>
<p>The Service is provided "as is" without warranty of any kind. We do not guarantee availability, retention, or recovery of any uploaded file. Use the Service at your own risk and keep your own backups.</p>

<h2>5. Termination</h2>
<p>We may remove any file and block any user at our sole discretion, particularly in response to abuse reports or for violation of these terms.</p>

<h2>6. Liability</h2>
<p>To the maximum extent permitted by law, ${LEGAL_OPERATOR} is not liable for any direct, indirect, incidental, or consequential damages arising from use of the Service.</p>

<h2>7. Contact</h2>
<p>Questions: <a href="mailto:${LEGAL_CONTACT_EMAIL}">${LEGAL_CONTACT_EMAIL}</a></p>
  `);
}

export function renderPrivacy(): string {
  return wrap('Privacy Policy', `
<h1>Privacy Policy</h1>
<p class="updated">Last updated: ${LEGAL_LAST_UPDATED}</p>

<h2>What we collect</h2>
<ul>
  <li><strong>The file you upload.</strong> Stored encrypted at rest on Cloudflare R2 until expiration or one-shot download.</li>
  <li><strong>File metadata:</strong> original filename, content type, size, expiry, download count.</li>
  <li><strong>A 64-bit hash of your IP address</strong> (salted with a secret key), used for rate limiting and abuse mitigation. We do not store raw IP addresses.</li>
  <li><strong>User-Agent class</strong> (curl / browser / other) for usage analytics.</li>
  <li>If you set a password, only its PBKDF2 hash is stored.</li>
</ul>

<h2>What we do not collect</h2>
<ul>
  <li>No accounts, no email addresses, no tracking cookies.</li>
  <li>No raw IP addresses, no precise location.</li>
  <li>No third-party analytics other than aggregate Cloudflare metrics.</li>
</ul>

<h2>Retention</h2>
<p>Uploaded files are deleted from R2 storage automatically on expiration or after the maximum allowed downloads. Metadata rows are marked deleted but retained for up to 30 days for abuse-mitigation purposes, then purged.</p>

<h2>Sharing</h2>
<p>We do not sell or share user data with third parties. We may disclose information when required by law (subpoena, court order). All uploads are scanned by Cloudflare's CSAM Scanning Tool against NCMEC hash lists.</p>

<h2>Cookies</h2>
<p>We use cookies only to remember password unlocks (10 min TTL) and admin sessions (24 hr TTL). No tracking cookies, no third-party cookies.</p>

<h2>Contact</h2>
<p><a href="mailto:${LEGAL_CONTACT_EMAIL}">${LEGAL_CONTACT_EMAIL}</a></p>
  `);
}

export function renderDmca(): string {
  return wrap('DMCA / Takedown Policy', `
<h1>DMCA / Takedown Policy</h1>
<p class="updated">Last updated: ${LEGAL_LAST_UPDATED}</p>

<h2>Reporting infringement</h2>
<p>To report copyright infringement or other content violating our Terms of Service, send an email to <a href="mailto:${LEGAL_CONTACT_EMAIL}">${LEGAL_CONTACT_EMAIL}</a> with:</p>
<ol>
  <li>The URL of the file (e.g. <code>https://freeshare.biz/{id}</code>).</li>
  <li>A description of the work or material being infringed.</li>
  <li>Your contact details (name, email, mailing address).</li>
  <li>A statement that you have a good-faith belief that the use is not authorized.</li>
  <li>A statement, under penalty of perjury, that the information is accurate and you are authorized to act on behalf of the rights holder.</li>
  <li>Your physical or electronic signature.</li>
</ol>
<p>Reports made via the in-app abuse-report button are also reviewed.</p>

<h2>Response time</h2>
<p>Valid takedown requests are typically actioned within 24 hours. Note that files auto-expire within 1 day by default, so most reported content is removed by expiry before manual action is needed.</p>

<h2>Counter-notice</h2>
<p>If you believe a file was removed in error, you may submit a counter-notice to the same email with the same information.</p>

<h2>Repeat offenders</h2>
<p>We block IP ranges associated with repeat takedown requests.</p>
  `);
}
