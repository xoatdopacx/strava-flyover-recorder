// ===== DOM Elements =====
const urlInput = document.getElementById('urlInput');
const btnClear = document.getElementById('btnClear');
const btnRecord = document.getElementById('btnRecord');
const durationSelect = document.getElementById('duration');
const speedSelect = document.getElementById('speed');
const errorMsg = document.getElementById('errorMsg');

const inputCard = document.getElementById('inputCard');
const progressCard = document.getElementById('progressCard');
const doneCard = document.getElementById('doneCard');
const errCard = document.getElementById('errCard');

const stepsContainer = document.getElementById('steps');
const timerBar = document.getElementById('timerBar');
const timerFill = document.getElementById('timerFill');

const btnCancel = document.getElementById('btnCancel');
const btnDownload = document.getElementById('btnDownload');
const btnAgain = document.getElementById('btnAgain');
const btnRetry = document.getElementById('btnRetry');
const doneDetail = document.getElementById('doneDetail');
const errDetail = document.getElementById('errDetail');
const videoPreview = document.getElementById('videoPreview');

let eventSource = null;
let timerInterval = null;

// ===== Initialization =====
document.addEventListener('DOMContentLoaded', () => {
    createParticles();

    btnRecord.addEventListener('click', startRecording);
    btnClear.addEventListener('click', () => {
        urlInput.value = '';
        urlInput.focus();
        hideError();
    });
    btnCancel.addEventListener('click', cancelRecording);
    btnAgain.addEventListener('click', resetUI);
    btnRetry.addEventListener('click', resetUI);

    urlInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') startRecording();
    });

    // Auto-read clipboard if user clicks on input and it's empty
    urlInput.addEventListener('focus', async () => {
        if (urlInput.value) return;
        try {
            const text = await navigator.clipboard.readText();
            if (text && (text.includes('strava.com') || text.includes('strava.app.link'))) {
                urlInput.value = text.trim();
            }
        } catch (e) { /* ignore */ }
    });
});

// ===== Start Recording =====
function startRecording() {
    const url = urlInput.value.trim();
    hideError();

    if (!url) {
        showError('Vui lòng dán link Strava (ví dụ: https://strava.app.link/... hoặc https://www.strava.com/activities/...)');
        urlInput.focus();
        return;
    }

    // Basic format check
    if (!url.includes('strava') && !/^\d+$/.test(url)) {
        showError('Link không hợp lệ. Vui lòng kiểm tra lại link hoạt động Strava.');
        return;
    }

    const duration = durationSelect.value;
    const speed = speedSelect ? speedSelect.value : '1x';

    // Switch view to progress
    inputCard.classList.add('hidden');
    doneCard.classList.add('hidden');
    errCard.classList.add('hidden');
    progressCard.classList.remove('hidden');

    resetSteps();

    // Start Server-Sent Events stream
    const params = new URLSearchParams({ url, duration, speed });
    eventSource = new EventSource(`/api/record?${params.toString()}`);

    eventSource.onmessage = (event) => {
        try {
            const data = JSON.parse(event.data);

            switch (data.type) {
                case 'progress':
                    updateStep(data.step, data.message, data.duration);
                    break;
                case 'done':
                    onRecordingDone(data);
                    break;
                case 'error':
                    onRecordingError(data.message);
                    break;
            }
        } catch (e) {
            console.error('Error parsing SSE event:', e);
        }
    };

    eventSource.onerror = (err) => {
        console.warn('SSE stream closed or error occurred');
        cleanup();
    };
}

// ===== Update Step Progress =====
function updateStep(stepNum, message, duration) {
    const steps = stepsContainer.querySelectorAll('.step');

    steps.forEach((step) => {
        const num = parseInt(step.dataset.step);
        const status = step.querySelector('.step-status');

        if (num < stepNum) {
            step.classList.remove('active');
            step.classList.add('done');
            status.textContent = '✓ Hoàn tất';
        } else if (num === stepNum) {
            step.classList.add('active');
            step.classList.remove('done');
            status.textContent = message || 'Đang xử lý...';

            // If this is step 5 (recording in progress), start countdown timer
            if (num === 5 && duration) {
                startTimer(duration);
            }
        } else {
            step.classList.remove('active', 'done');
            status.textContent = 'Đang chờ...';
        }
    });
}

// ===== Live Timer for Step 5 =====
function startTimer(totalSeconds) {
    timerBar.classList.remove('hidden');
    timerFill.style.width = '0%';

    let elapsed = 0;
    clearInterval(timerInterval);

    timerInterval = setInterval(() => {
        elapsed++;
        const pct = Math.min((elapsed / totalSeconds) * 100, 100);
        timerFill.style.width = pct + '%';

        const step5Status = stepsContainer.querySelector('[data-step="5"] .step-status');
        if (step5Status) {
            const remaining = Math.max(totalSeconds - elapsed, 0);
            step5Status.textContent = `Đang quay Flyover... còn ${remaining}s`;
        }

        if (elapsed >= totalSeconds) {
            clearInterval(timerInterval);
        }
    }, 1000);
}

// ===== Recording Completed =====
function onRecordingDone(data) {
    cleanup();

    // Mark all steps as complete
    updateStep(7, '', null);

    setTimeout(() => {
        progressCard.classList.add('hidden');
        doneCard.classList.remove('hidden');

        doneDetail.textContent = `${data.message} &bull; File: ${data.fileName}`;

        // Set download link
        const downloadUrl = data.downloadUrl + '?name=' + encodeURIComponent(data.fileName);
        btnDownload.href = downloadUrl;
        btnDownload.download = data.fileName;

        // Set video preview
        if (data.previewUrl && videoPreview) {
            videoPreview.src = data.previewUrl;
            videoPreview.load();
            videoPreview.play().catch(() => {});
        }

        // Auto trigger download after brief pause
        setTimeout(() => {
            btnDownload.click();
        }, 800);
    }, 600);
}

// ===== Recording Error =====
function onRecordingError(message) {
    cleanup();
    progressCard.classList.add('hidden');
    errCard.classList.remove('hidden');
    errDetail.textContent = message || 'Không thể ghi hình video. Vui lòng thử lại sau.';
}

// ===== Cancel Recording =====
function cancelRecording() {
    cleanup();
    resetUI();
}

// ===== Cleanup SSE & Timers =====
function cleanup() {
    if (eventSource) {
        eventSource.close();
        eventSource = null;
    }
    clearInterval(timerInterval);
}

// ===== Reset UI State =====
function resetUI() {
    cleanup();
    if (videoPreview) {
        videoPreview.pause();
        videoPreview.removeAttribute('src');
    }
    progressCard.classList.add('hidden');
    doneCard.classList.add('hidden');
    errCard.classList.add('hidden');
    inputCard.classList.remove('hidden');
    resetSteps();
    timerBar.classList.add('hidden');
    timerFill.style.width = '0%';
}

function resetSteps() {
    stepsContainer.querySelectorAll('.step').forEach(step => {
        step.classList.remove('active', 'done');
        step.querySelector('.step-status').textContent = 'Đang chờ...';
    });
}

// ===== Notifications & Error Display =====
function showError(msg) {
    errorMsg.textContent = msg;
    errorMsg.classList.add('show');
}

function hideError() {
    errorMsg.textContent = '';
    errorMsg.classList.remove('show');
}

// ===== Ambient Background Particles =====
function createParticles() {
    const container = document.getElementById('particles');
    if (!container) return;

    const count = 20;
    for (let i = 0; i < count; i++) {
        const p = document.createElement('div');
        p.classList.add('particle');
        const size = Math.random() * 3 + 1;
        const opacity = Math.random() * 0.15 + 0.05;
        p.style.width = `${size}px`;
        p.style.height = `${size}px`;
        p.style.left = `${Math.random() * 100}%`;
        p.style.background = `rgba(252, 82, 0, ${opacity})`;
        p.style.animationDuration = `${Math.random() * 20 + 15}s`;
        p.style.animationDelay = `${Math.random() * 10}s`;
        container.appendChild(p);
    }
}
