// Self-contained homepage: drag-drop UI + XHR PUT upload + success state.
// Served by the Worker itself, so no Pages deployment needed.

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
<meta name="description" content="Temporary file sharing. Curl-friendly. Up to ${maxMb}MB. Auto-expires in 3 days. Free.">
<meta property="og:title" content="freeshare">
<meta property="og:description" content="Curl-friendly temporary file sharing.">
<style>
:root{--ink:#1a1a1a;--mute:#6b7280;--bg:#fff;--accent:#0066cc;--accent-hover:#0052a3;--card:#f7f7f8;--border:#e5e7eb;--success:#0a8a2c;--danger:#c81e1e}
*{box-sizing:border-box}
body{margin:0;font:15px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;color:var(--ink);background:var(--bg)}
main{max-width:560px;margin:48px auto;padding:0 20px}
header{margin-bottom:24px}
header h1{font-size:28px;margin:0 0 4px;letter-spacing:-0.5px}
header p{margin:0;color:var(--mute);font-size:14px}
.drop{border:2px dashed var(--border);border-radius:10px;padding:36px 20px;text-align:center;cursor:pointer;background:var(--card);transition:border-color .15s,background .15s}
.drop:hover,.drop.drag{border-color:var(--accent);background:#eff6ff}
.drop p{margin:0;color:var(--mute);font-size:14px}
.drop p.big{font-size:16px;color:var(--ink);margin-bottom:4px}
.drop input[type=file]{display:none}
.file-info{display:flex;justify-content:space-between;align-items:center;background:var(--card);border-radius:8px;padding:10px 14px;margin-top:12px;font-size:14px}
.file-info .name{font-weight:500;word-break:break-all;max-width:75%}
.file-info .size{color:var(--mute);font-size:13px;white-space:nowrap}
.options{margin-top:16px}
.options summary{cursor:pointer;color:var(--mute);font-size:13px;user-select:none}
.options summary:hover{color:var(--ink)}
.options-body{margin-top:12px;display:grid;gap:10px}
.options-body label{display:block;font-size:13px;color:var(--mute);margin-bottom:4px}
.options-body select,.options-body input[type=number],.options-body input[type=password]{width:100%;padding:8px 10px;border:1px solid var(--border);border-radius:6px;font-size:14px;background:#fff}
.btn{display:inline-block;background:var(--accent);color:#fff;padding:11px 22px;border-radius:6px;text-decoration:none;font-weight:500;border:none;cursor:pointer;font-size:15px;width:100%;margin-top:16px}
.btn:hover:not(:disabled){background:var(--accent-hover)}
.btn:disabled{background:#9ca3af;cursor:not-allowed}
.progress{display:none;margin-top:16px}
.progress.show{display:block}
.progress-bar{height:6px;background:var(--card);border-radius:3px;overflow:hidden}
.progress-bar-fill{height:100%;background:var(--accent);transition:width .2s}
.progress-text{margin-top:6px;color:var(--mute);font-size:13px;text-align:center}
.success{display:none;margin-top:24px;padding:18px;background:var(--card);border-radius:8px}
.success.show{display:block}
.success h2{margin:0 0 12px;font-size:16px;color:var(--success)}
.success .field{margin-bottom:12px}
.success .field label{display:block;font-size:12px;color:var(--mute);margin-bottom:4px}
.success .field-row{display:flex;gap:6px}
.success input[readonly]{flex:1;padding:8px 10px;border:1px solid var(--border);border-radius:5px;font:13px ui-monospace,SF Mono,monospace;background:#fff;min-width:0}
.success .copy{padding:8px 12px;border:1px solid var(--border);background:#fff;border-radius:5px;cursor:pointer;font-size:13px}
.success .copy:hover{background:var(--card)}
.success .copy.copied{background:var(--success);color:#fff;border-color:var(--success)}
.error{display:none;margin-top:16px;padding:12px 14px;background:#fef2f2;color:var(--danger);border-radius:6px;font-size:14px;border:1px solid #fecaca}
.error.show{display:block}
.curl-info{margin-top:32px;padding:16px;background:var(--card);border-radius:8px;font-size:13px;color:var(--mute)}
.curl-info code{display:block;background:#fff;padding:10px 12px;border-radius:5px;font:13px ui-monospace,SF Mono,monospace;color:var(--ink);margin-top:8px;overflow-x:auto;white-space:nowrap}
footer{margin-top:48px;text-align:center;color:var(--mute);font-size:12px}
footer a{color:var(--mute);margin:0 8px}
</style>
${turnstileScript}
</head>
<body>
<main>
  <header>
    <h1>freeshare</h1>
    <p>temporary file sharing · up to ${maxMb}MB · expires in 3 days · one-shot download by default</p>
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
            <option value="24h">24 hours</option>
            <option value="3d" selected>3 days (default)</option>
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
    <div class="progress-bar"><div class="progress-bar-fill" id="progressFill" style="width:0%"></div></div>
    <div class="progress-text" id="progressText">uploading…</div>
  </div>

  <div class="error" id="error"></div>

  <div class="success" id="success">
    <h2>uploaded ✓</h2>
    <div class="field">
      <label>share link</label>
      <div class="field-row">
        <input type="text" id="successUrl" readonly>
        <button class="copy" data-target="successUrl">copy</button>
      </div>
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
  var progressFill = document.getElementById('progressFill');
  var progressText = document.getElementById('progressText');
  var errorBox = document.getElementById('error');
  var success = document.getElementById('success');
  var form = document.getElementById('uploadForm');
  var turnstileToken = null;

  window.onTurnstile = function(t){ turnstileToken = t; };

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
    errorBox.classList.remove('show');

    var xhr = new XMLHttpRequest();
    xhr.upload.onprogress = function(e){
      if(!e.lengthComputable) return;
      var pct = (e.loaded / e.total) * 100;
      progressFill.style.width = pct.toFixed(1) + '%';
      progressText.textContent = 'uploading ' + pct.toFixed(0) + '%';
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
    progressFill.style.width = '0%';
  }

  function showSuccess(data){
    document.getElementById('successUrl').value = data.url;
    document.getElementById('successCurl').value = 'curl -O ' + data.url + '/raw';
    document.getElementById('successDelete').value = 'curl -X DELETE -H "X-Owner-Token: ' + data.owner_token + '" ' + data.url;
    form.style.display = 'none';
    progress.classList.remove('show');
    success.classList.add('show');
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
