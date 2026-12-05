// ===== Recording Script (injected into Strava Flyover page) =====
const RECORDING_SCRIPT = `(function(){
  /* === Strava Flyover Canvas Recorder === */
  if(window.__flyoverRecorder){alert('Recorder đã đang chạy!');return;}
  window.__flyoverRecorder=true;

  var canvas=document.querySelector('canvas#canvas')||document.querySelector('canvas');
  if(!canvas){alert('Không tìm thấy canvas! Hãy chắc chắn bạn đang ở trang Strava Flyover.');return;}

  var stream=canvas.captureStream(30);
  var mimeType='video/webm;codecs=vp9';
  if(!MediaRecorder.isTypeSupported(mimeType)){
    mimeType='video/webm;codecs=vp8';
    if(!MediaRecorder.isTypeSupported(mimeType)){
      mimeType='video/webm';
    }
  }
  var recorder=new MediaRecorder(stream,{mimeType:mimeType,videoBitsPerSecond:8000000});
  var chunks=[];

  recorder.ondataavailable=function(e){if(e.data.size>0)chunks.push(e.data);};
  recorder.onstop=function(){
    var blob=new Blob(chunks,{type:'video/webm'});
    var url=URL.createObjectURL(blob);
    var a=document.createElement('a');
    a.href=url;
    a.download='strava-flyover-'+Date.now()+'.webm';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function(){URL.revokeObjectURL(url);},5000);
    window.__flyoverRecorder=false;
  };

  /* === Create Overlay UI === */
  var overlay=document.createElement('div');
  overlay.id='flyover-rec-overlay';
  overlay.innerHTML=
    '<div style="position:fixed;top:20px;right:20px;z-index:999999;background:rgba(10,10,15,0.92);'+
    'backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);color:#f0f0f5;padding:20px 24px;'+
    'border-radius:16px;font-family:Inter,-apple-system,sans-serif;min-width:220px;'+
    'border:1px solid rgba(252,82,0,0.3);box-shadow:0 8px 32px rgba(0,0,0,0.5),0 0 40px rgba(252,82,0,0.1);">'+
      '<div style="display:flex;align-items:center;gap:10px;margin-bottom:14px;">'+
        '<div id="rec-dot" style="width:12px;height:12px;border-radius:50%;background:#ef4444;'+
        'animation:pulse-dot 1s ease infinite;box-shadow:0 0 8px rgba(239,68,68,0.5);"></div>'+
        '<span style="font-weight:700;font-size:15px;letter-spacing:0.5px;">\\u25CF REC</span>'+
        '<span id="rec-timer" style="margin-left:auto;font-size:20px;font-weight:600;'+
        'font-variant-numeric:tabular-nums;color:#ff8a4c;">00:00</span>'+
      '</div>'+
      '<div style="display:flex;gap:8px;">'+
        '<button id="rec-pause" style="flex:1;padding:10px;background:rgba(255,255,255,0.06);'+
        'border:1px solid rgba(255,255,255,0.1);border-radius:10px;color:#f0f0f5;font-size:13px;'+
        'font-weight:600;cursor:pointer;font-family:inherit;">\\u23F8 T\\u1EA1m d\\u1EEBng</button>'+
        '<button id="rec-stop" style="flex:1;padding:10px;background:linear-gradient(135deg,#fc5200,#ff6b2b);'+
        'border:none;border-radius:10px;color:white;font-size:13px;font-weight:700;cursor:pointer;'+
        'font-family:inherit;box-shadow:0 4px 16px rgba(252,82,0,0.3);">\\u23F9 D\\u1EEBng & T\\u1EA3i</button>'+
      '</div>'+
    '</div>'+
    '<style>@keyframes pulse-dot{0%,100%{opacity:1}50%{opacity:0.3}}</style>';
  document.body.appendChild(overlay);

  var seconds=0;
  var paused=false;
  var timerInterval=setInterval(function(){
    if(!paused){
      seconds++;
      var m=String(Math.floor(seconds/60)).padStart(2,'0');
      var s=String(seconds%60).padStart(2,'0');
      document.getElementById('rec-timer').textContent=m+':'+s;
    }
  },1000);

  document.getElementById('rec-pause').onclick=function(){
    if(!paused){
      recorder.pause();
      paused=true;
      this.textContent='\\u25B6 Ti\\u1EBFp t\\u1EE5c';
      document.getElementById('rec-dot').style.background='#fbbf24';
    }else{
      recorder.resume();
      paused=false;
      this.textContent='\\u23F8 T\\u1EA1m d\\u1EEBng';
      document.getElementById('rec-dot').style.background='#ef4444';
    }
  };

  document.getElementById('rec-stop').onclick=function(){
    recorder.stop();
    clearInterval(timerInterval);
    overlay.remove();
  };

  recorder.start(1000);
  console.log('[Flyover Recorder] \\u2705 \\u0110ang ghi h\\u00ECnh... FPS: 30, Codec: '+mimeType);
})();`;

// ===== Utility Functions =====
function extractActivityId(url) {
    // Handle various Strava URL formats
    const patterns = [
        /strava\.com\/activities\/(\d+)/,
        /strava\.app\.link\//,
    ];

    const match = url.match(patterns[0]);
    if (match) return match[1];

    // For strava.app.link, we need to follow the redirect
    if (patterns[1].test(url)) {
        return null; // Will be handled differently
    }

    return null;
}

function buildFlyoverUrl(activityId) {
    return `https://www.strava.com/activities/${activityId}/flyover`;
}

function buildBookmarkletHref() {
    return `javascript:${encodeURIComponent(RECORDING_SCRIPT)}`;
}

// ===== DOM Elements =====
const stravaUrlInput = document.getElementById('stravaUrl');
const btnParse = document.getElementById('btnParse');
const btnClear = document.getElementById('btnClear');
const errorMsg = document.getElementById('errorMsg');
const resultInfo = document.getElementById('resultInfo');
const step2 = document.getElementById('step2');
const tipsCard = document.getElementById('tipsCard');
const bookmarkletBtn = document.getElementById('bookmarkletBtn');
const btnOpenFlyover = document.getElementById('btnOpenFlyover');
const btnOpenFlyover2 = document.getElementById('btnOpenFlyover2');
const btnCopyScript = document.getElementById('btnCopyScript');
const copyText = document.getElementById('copyText');
const scriptCode = document.getElementById('scriptCode');
const tabs = document.querySelectorAll('.tab');
const tabContents = document.querySelectorAll('.method-content');
const particles = document.getElementById('particles');

let currentFlyoverUrl = '';
let currentActivityId = '';

// ===== Initialize =====
function init() {
    // Set bookmarklet href
    bookmarkletBtn.href = buildBookmarkletHref();
    bookmarkletBtn.addEventListener('click', (e) => {
        e.preventDefault();
        alert('Hãy KÉO nút này lên thanh bookmark (đừng click)!\n\nKéo thả = drag & drop nút lên bookmark bar phía trên.');
    });

    // Set script code content
    scriptCode.textContent = RECORDING_SCRIPT;

    // Create background particles
    createParticles();

    // Event listeners
    btnParse.addEventListener('click', handleParse);
    stravaUrlInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') handleParse();
    });
    btnClear.addEventListener('click', () => {
        stravaUrlInput.value = '';
        stravaUrlInput.focus();
        hideError();
        hideResult();
    });

    btnOpenFlyover.addEventListener('click', () => openFlyover());
    btnOpenFlyover2.addEventListener('click', () => openFlyover());
    btnCopyScript.addEventListener('click', handleCopyScript);

    // Tab switching
    tabs.forEach(tab => {
        tab.addEventListener('click', () => switchTab(tab.dataset.tab));
    });

    // Auto-paste from clipboard on focus (if permission granted)
    stravaUrlInput.addEventListener('focus', async () => {
        if (stravaUrlInput.value) return;
        try {
            const clipText = await navigator.clipboard.readText();
            if (clipText && clipText.includes('strava')) {
                stravaUrlInput.value = clipText;
            }
        } catch (e) {
            // Clipboard permission denied — that's fine
        }
    });
}

// ===== Handle URL Parse =====
function handleParse() {
    const url = stravaUrlInput.value.trim();
    hideError();
    hideResult();

    if (!url) {
        showError('Vui lòng dán link Strava vào ô trên');
        return;
    }

    // Check if it's a strava.app.link (short link)
    if (url.includes('strava.app.link')) {
        showError('Link ngắn (strava.app.link) — vui lòng mở link trên trình duyệt trước, rồi copy URL đầy đủ từ thanh địa chỉ (dạng strava.com/activities/...)');
        return;
    }

    const activityId = extractActivityId(url);
    if (!activityId) {
        showError('Không tìm thấy Activity ID. URL cần có dạng: https://www.strava.com/activities/123456789');
        return;
    }

    currentActivityId = activityId;
    currentFlyoverUrl = buildFlyoverUrl(activityId);

    // Show success
    showResult(`✅ Activity ID: <strong>${activityId}</strong> — Flyover URL đã sẵn sàng`);

    // Show step 2 and tips
    step2.classList.remove('hidden');
    tipsCard.classList.remove('hidden');

    // Scroll to step 2
    setTimeout(() => {
        step2.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 200);
}

// ===== Open Flyover =====
function openFlyover() {
    if (!currentFlyoverUrl) {
        alert('Chưa có URL Flyover. Hãy dán link Strava trước.');
        return;
    }
    window.open(currentFlyoverUrl, '_blank');
}

// ===== Copy Script =====
async function handleCopyScript() {
    try {
        await navigator.clipboard.writeText(RECORDING_SCRIPT);
        copyText.textContent = '✓ Đã copy!';
        btnCopyScript.classList.add('copied');
        setTimeout(() => {
            copyText.textContent = 'Copy';
            btnCopyScript.classList.remove('copied');
        }, 2500);
    } catch (e) {
        // Fallback
        const textarea = document.createElement('textarea');
        textarea.value = RECORDING_SCRIPT;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        copyText.textContent = '✓ Đã copy!';
        btnCopyScript.classList.add('copied');
        setTimeout(() => {
            copyText.textContent = 'Copy';
            btnCopyScript.classList.remove('copied');
        }, 2500);
    }
}

// ===== Tab Switching =====
function switchTab(tabName) {
    tabs.forEach(t => t.classList.toggle('active', t.dataset.tab === tabName));
    tabContents.forEach(c => c.classList.toggle('active', c.id === `tab-${tabName}`));
}

// ===== Error / Result Messages =====
function showError(msg) {
    errorMsg.textContent = msg;
    errorMsg.classList.add('show');
}

function hideError() {
    errorMsg.textContent = '';
    errorMsg.classList.remove('show');
}

function showResult(html) {
    resultInfo.innerHTML = html;
    resultInfo.classList.add('show');
}

function hideResult() {
    resultInfo.innerHTML = '';
    resultInfo.classList.remove('show');
}

// ===== Background Particles =====
function createParticles() {
    const colors = [
        'rgba(252, 82, 0, 0.15)',
        'rgba(255, 138, 76, 0.1)',
        'rgba(252, 82, 0, 0.08)',
        'rgba(255, 200, 150, 0.06)',
    ];

    for (let i = 0; i < 30; i++) {
        const particle = document.createElement('div');
        particle.classList.add('particle');

        const size = Math.random() * 4 + 1;
        const left = Math.random() * 100;
        const duration = Math.random() * 20 + 15;
        const delay = Math.random() * 15;
        const color = colors[Math.floor(Math.random() * colors.length)];

        particle.style.cssText = `
            width: ${size}px;
            height: ${size}px;
            left: ${left}%;
            background: ${color};
            animation-duration: ${duration}s;
            animation-delay: ${delay}s;
            box-shadow: 0 0 ${size * 3}px ${color};
        `;

        particles.appendChild(particle);
    }
}

// ===== Initialize on DOM Ready =====
document.addEventListener('DOMContentLoaded', init);
