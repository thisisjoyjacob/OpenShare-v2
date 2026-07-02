// Self-contained homepage: drag-drop UI + XHR PUT upload + success state.
// Served by the Worker itself, so no Pages deployment needed.
// Styling follows DESIGN.md via the shared theme (src/web/theme.ts).

import { THEME_CSS, FONT_LINKS } from './theme';

export function renderHomePage(
  baseUrl: string,
  turnstileSiteKey: string | undefined,
  maxBytes: number,
): string {
  // Single source of truth for the size limit: derived from the server's
  // MAX_UPLOAD_BYTES so the client check can never drift from the real cap.
  const maxMb = Math.floor(maxBytes / (1024 * 1024));
  const turnstileScript = turnstileSiteKey
    ? '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>'
    : '';
  const turnstileWidget = turnstileSiteKey
    ? `<div class="cf-turnstile" data-sitekey="${turnstileSiteKey}" data-callback="onTurnstile"></div>`
    : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>freeshare — temporary file sharing</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="Temporary file sharing. Curl-friendly. Up to ${maxMb}MB. Auto-expires in 1 day. Free.">
<meta property="og:title" content="freeshare">
<meta property="og:description" content="Curl-friendly temporary file sharing.">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
${FONT_LINKS}
<style>
${THEME_CSS}
main{max-width:560px;margin:56px auto;padding:0 20px}
header{margin-bottom:28px}
header h1{font-family:var(--mono);font-weight:800;font-size:34px;margin:0 0 8px;letter-spacing:-1.5px}
header p{margin:0;color:var(--muted);font-size:13px;font-family:var(--mono)}
.drop{display:block;border:2px dashed var(--border);border-radius:var(--radius);padding:38px 20px;text-align:center;cursor:pointer;background:var(--surface);transition:border-color .15s,background .15s}
.drop:hover,.drop.drag{border-color:var(--accent);background:var(--surface-2)}
.drop p{margin:0;color:var(--muted);font-size:13px}
.drop p.big{font-family:var(--mono);font-weight:700;font-size:16px;color:var(--ink);margin-bottom:4px}
.drop input[type=file]{display:none}
.file-info{display:flex;justify-content:space-between;align-items:center;background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:10px 14px;margin-top:12px;font-size:14px}
.file-info .name{font-family:var(--mono);font-weight:500;word-break:break-all;max-width:75%}
.file-info .size{color:var(--muted);font-family:var(--mono);font-size:13px;white-space:nowrap;font-variant-numeric:tabular-nums}
.options{margin-top:16px}
.options summary{cursor:pointer;color:var(--muted);font-size:12px;font-family:var(--mono);text-transform:uppercase;letter-spacing:1px;user-select:none}
.options summary:hover{color:var(--ink)}
.options-body{margin-top:14px;display:grid;gap:12px}
.options-body label{display:block;font-family:var(--mono);font-size:11px;text-transform:uppercase;letter-spacing:1px;color:var(--muted);margin-bottom:5px}
.btn{width:100%;margin-top:18px;padding:12px 22px;font-size:15px}
.progress{display:none;margin-top:18px}
.progress.show{display:block}
.asciibar{font-family:var(--mono);font-size:15px;letter-spacing:1px;line-height:1.2;word-break:break-all}
.asciibar .done{color:var(--accent)}
.asciibar .todo{color:var(--border)}
.progress-text{margin-top:8px;color:var(--muted);font-family:var(--mono);font-size:12px;font-variant-numeric:tabular-nums}
.success{display:none;margin-top:24px}
.success.show{display:block}
.success h2{margin:0 0 16px;font-family:var(--mono);font-size:15px;color:var(--success);display:flex;align-items:center;gap:8px}
.success .field{margin-bottom:14px}
.success .field label{display:block;font-family:var(--mono);font-size:11px;text-transform:uppercase;letter-spacing:1px;color:var(--muted);margin-bottom:5px}
.success .field-row{display:flex;gap:6px}
.success input[readonly]{flex:1;min-width:0}
.success .copy{font-family:var(--mono);font-size:12px;padding:0 14px;border:1px solid var(--border);background:var(--bg);color:var(--ink);border-radius:var(--radius);cursor:pointer;white-space:nowrap}
.success .copy:hover{border-color:var(--accent)}
.success .copy.copied{background:var(--success);color:var(--accent-ink);border-color:var(--success)}
.error{display:none;margin-top:16px;padding:11px 14px;border-radius:var(--radius);font-size:14px;color:var(--error);border:1px solid color-mix(in srgb,var(--error) 40%,transparent);background:color-mix(in srgb,var(--error) 12%,transparent)}
.error.show{display:block}
.qr-wrap{display:inline-block;background:#fff;padding:10px;border-radius:var(--radius);border:1px solid var(--border);line-height:0}
.qr-wrap svg{display:block;width:132px;height:132px}
.qr-hint{margin-top:8px;color:var(--muted);font-size:12px;font-family:var(--mono)}
.curl-info{margin-top:32px;padding:16px;background:var(--surface);border:1px solid var(--border);border-left:3px solid var(--accent);border-radius:var(--radius);font-size:13px;color:var(--muted);font-family:var(--mono)}
.curl-info code{display:block;background:var(--bg);padding:10px 12px;border-radius:var(--radius);color:var(--ink);margin-top:8px;overflow-x:auto;white-space:nowrap}
</style>
${turnstileScript}
<script src="/qr.js"></script>
</head>
<body>
<main>
  <header>
    <h1 class="brand">freeshare<span class="cur">▋</span></h1>
    <p>temporary file sharing · up to ${maxMb}MB · <span class="expire-pill">expires in 1 day</span> · one-shot download by default</p>
  </header>

  <form id="uploadForm" onsubmit="return false">
    <label class="drop" id="drop">
      <input type="file" id="file">
      <p class="big">drop a file here</p>
      <p>or click to choose</p>
    </label>
    <div class="file-info" id="fileInfo" style="display:none">
      <span class="name" id="fileName"></span>
      <span class="size" id="fileSize"></span>
    </div>

    <details class="options">
      <summary>options</summary>
      <div class="options-body">
        <div>
          <label for="expires">expires after</label>
          <select id="expires">
            <option value="1h">1 hour</option>
            <option value="24h" selected>1 day (default)</option>
            <option value="3d">3 days</option>
            <option value="7d">7 days</option>
            <option value="14d">14 days (max)</option>
          </select>
        </div>
        <div>
          <label for="downloads">max downloads</label>
          <select id="downloads">
            <option value="1" selected>1 (one-shot, default)</option>
            <option value="5">5</option>
            <option value="10">10</option>
            <option value="100">100</option>
          </select>
        </div>
        <div>
          <label for="password">password (optional)</label>
          <input type="password" id="password" autocomplete="off" placeholder="leave blank for no password">
        </div>
      </div>
    </details>

    ${turnstileWidget}

    <button type="submit" class="btn" id="uploadBtn" disabled>upload</button>
  </form>

  <div class="progress" id="progress">
    <div class="asciibar" id="progressBar"></div>
    <div class="progress-text" id="progressText">uploading…</div>
  </div>

  <div class="error" id="error"></div>

  <div class="success" id="success">
    <h2><span class="mono">✓</span> uploaded — live for 24h</h2>
    <div class="field">
      <label>share link</label>
      <div class="field-row">
        <input type="text" id="successUrl" readonly>
        <button class="copy" data-target="successUrl">copy</button>
      </div>
    </div>
    <div class="field">
      <label>qr code</label>
      <div class="qr-wrap" id="qrWrap"></div>
      <p class="qr-hint">scan with a phone camera to open the share link</p>
    </div>
    <div class="field">
      <label>curl command</label>
      <div class="field-row">
        <input type="text" id="successCurl" readonly>
        <button class="copy" data-target="successCurl">copy</button>
      </div>
    </div>
    <div class="field">
      <label>delete link (keep this safe — only way to remove early)</label>
      <div class="field-row">
        <input type="text" id="successDelete" readonly>
        <button class="copy" data-target="successDelete">copy</button>
      </div>
    </div>
    <button class="btn" onclick="location.reload()">upload another</button>
  </div>

  <div class="curl-info">
    or upload via terminal:
    <code>curl ${baseUrl} -T your_file.zip</code>
  </div>

  <footer>
    <a href="/legal/terms">terms</a>
    <a href="/legal/privacy">privacy</a>
    <a href="/legal/dmca">dmca</a>
  </footer>
</main>

<script>
(function(){
  var drop = document.getElementById('drop');
  var fileInput = document.getElementById('file');
  var fileInfo = document.getElementById('fileInfo');
  var fileName = document.getElementById('fileName');
  var fileSize = document.getElementById('fileSize');
  var uploadBtn = document.getElementById('uploadBtn');
  var progress = document.getElementById('progress');
  var progressBar = document.getElementById('progressBar');
  var progressText = document.getElementById('progressText');
  var errorBox = document.getElementById('error');
  var success = document.getElementById('success');
  var form = document.getElementById('uploadForm');
  var turnstileToken = null;

  window.onTurnstile = function(t){ turnstileToken = t; };

  // ASCII progress bar — renders the upload like a terminal job: [████░░░░] 60%
  var BAR_WIDTH = 24;
  function renderBar(pct){
    var filled = Math.max(0, Math.min(BAR_WIDTH, Math.round(pct / 100 * BAR_WIDTH)));
    var done = new Array(filled + 1).join('█');
    var todo = new Array(BAR_WIDTH - filled + 1).join('░');
    progressBar.innerHTML = '<span class="done">' + done + '</span><span class="todo">' + todo + '</span> ' + Math.round(pct) + '%';
  }

  function fmtBytes(n){
    if(n<1024)return n+' B';
    if(n<1048576)return (n/1024).toFixed(1)+' KB';
    if(n<1073741824)return (n/1048576).toFixed(1)+' MB';
    return (n/1073741824).toFixed(2)+' GB';
  }

  var MAX_BYTES = ${maxBytes};
  var MAX_MB = ${maxMb};
  function selectFile(file){
    if(!file)return;
    if(file.size > MAX_BYTES){
      showError('file exceeds ' + MAX_MB + 'MB limit');
      fileInput.value='';
      return;
    }
    fileName.textContent = file.name;
    fileSize.textContent = fmtBytes(file.size);
    fileInfo.style.display='flex';
    uploadBtn.disabled = false;
    errorBox.classList.remove('show');
  }

  function showError(msg){
    errorBox.textContent = msg;
    errorBox.classList.add('show');
  }

  fileInput.addEventListener('change', function(){ selectFile(fileInput.files[0]); });

  ['dragenter','dragover'].forEach(function(ev){
    drop.addEventListener(ev, function(e){ e.preventDefault(); drop.classList.add('drag'); });
  });
  ['dragleave','drop'].forEach(function(ev){
    drop.addEventListener(ev, function(e){ e.preventDefault(); drop.classList.remove('drag'); });
  });
  drop.addEventListener('drop', function(e){
    var f = e.dataTransfer.files[0];
    if(f){ fileInput.files = e.dataTransfer.files; selectFile(f); }
  });

  form.addEventListener('submit', function(){
    var file = fileInput.files[0];
    if(!file) return;
    var hasTurnstile = ${turnstileSiteKey ? 'true' : 'false'};
    if(hasTurnstile && !turnstileToken){
      showError('please complete the captcha');
      return;
    }
    uploadBtn.disabled = true;
    progress.classList.add('show');
    renderBar(0);
    errorBox.classList.remove('show');

    var xhr = new XMLHttpRequest();
    xhr.upload.onprogress = function(e){
      if(!e.lengthComputable) return;
      var pct = (e.loaded / e.total) * 100;
      renderBar(pct);
      progressText.textContent = 'uploading ' + fmtBytes(e.loaded) + ' / ' + fmtBytes(e.total);
    };
    xhr.onload = function(){
      if(xhr.status >= 200 && xhr.status < 300){
        try{
          var data = JSON.parse(xhr.responseText);
          showSuccess(data);
        } catch(e){ showError('unexpected server response'); resetUI(); }
      } else {
        try{
          var err = JSON.parse(xhr.responseText);
          showError(err.error || ('upload failed: ' + xhr.status));
        } catch(e){ showError('upload failed: ' + xhr.status); }
        resetUI();
      }
    };
    xhr.onerror = function(){ showError('network error'); resetUI(); };
    xhr.open('PUT', '/' + encodeURIComponent(file.name));
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.setRequestHeader('Accept', 'application/json');
    var expires = document.getElementById('expires').value;
    var downloads = document.getElementById('downloads').value;
    var password = document.getElementById('password').value;
    xhr.setRequestHeader('X-Expires', expires);
    xhr.setRequestHeader('X-Max-Downloads', downloads);
    if(password) xhr.setRequestHeader('X-Password', password);
    if(turnstileToken) xhr.setRequestHeader('X-Turnstile-Token', turnstileToken);
    xhr.send(file);
  });

  function resetUI(){
    uploadBtn.disabled = false;
    progress.classList.remove('show');
    renderBar(0);
  }

  function showSuccess(data){
    document.getElementById('successUrl').value = data.url;
    document.getElementById('successCurl').value = 'curl -O ' + data.url + '/raw';
    document.getElementById('successDelete').value = 'curl -X DELETE -H "X-Owner-Token: ' + data.owner_token + '" ' + data.url;
    renderQr('qrWrap', data.url);
    form.style.display = 'none';
    progress.classList.remove('show');
    success.classList.add('show');
  }

  // Renders a QR code pointing at the landing page (not the raw download),
  // so scanning never silently burns a one-shot download credit.
  function renderQr(elId, text){
    var el = document.getElementById(elId);
    if(!el || typeof qrcode !== 'function') return;
    var qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    el.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0 });
  }

  Array.prototype.forEach.call(document.querySelectorAll('.copy'), function(btn){
    btn.addEventListener('click', function(){
      var target = document.getElementById(btn.dataset.target);
      target.select();
      navigator.clipboard.writeText(target.value).then(function(){
        btn.classList.add('copied');
        var orig = btn.textContent;
        btn.textContent = 'copied';
        setTimeout(function(){ btn.textContent = orig; btn.classList.remove('copied'); }, 1500);
      });
    });
  });
})();
</script>
</body>
</html>`;
}
