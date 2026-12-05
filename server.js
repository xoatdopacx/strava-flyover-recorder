const express = require('express');
const puppeteer = require('puppeteer');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');

// Ensure tools directory (ffmpeg, node) is on PATH
const toolsDir = path.join(process.env.HOME || os.homedir(), 'tools');
if (!process.env.PATH.includes(toolsDir)) {
    process.env.PATH = `${toolsDir}:${process.env.PATH}`;
}

const app = express();
const PORT = 3000;
const RECORDINGS_DIR = path.join(__dirname, 'recordings');

// Ensure recordings directory exists
fs.mkdirSync(RECORDINGS_DIR, { recursive: true });

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/recordings', express.static(RECORDINGS_DIR));

// Helper: Resolve any Strava link (including strava.app.link shortlinks)
async function resolveStravaActivity(inputUrl) {
    if (!inputUrl) throw new Error('Vui lòng nhập link Strava');
    let url = inputUrl.trim();

    // Direct activity ID (e.g. 19968965521)
    if (/^\d+$/.test(url)) {
        return {
            activityId: url,
            flyoverUrl: `https://www.strava.com/activities/${url}/flyover`
        };
    }

    // Check direct activities/12345 in URL
    let match = url.match(/activities\/(\d+)/);
    if (match) {
        return {
            activityId: match[1],
            flyoverUrl: `https://www.strava.com/activities/${match[1]}/flyover`
        };
    }

    // Resolve shortlink or redirects (e.g. strava.app.link/...)
    try {
        const res = await fetch(url, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
            },
            redirect: 'manual'
        });

        const location = res.headers.get('location');
        if (location) {
            match = location.match(/activities\/(\d+)/);
            if (match) {
                return {
                    activityId: match[1],
                    flyoverUrl: `https://www.strava.com/activities/${match[1]}/flyover`
                };
            }
        }

        // Fallback: follow redirect
        const resFollow = await fetch(url, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
            },
            redirect: 'follow'
        });
        match = resFollow.url.match(/activities\/(\d+)/);
        if (match) {
            return {
                activityId: match[1],
                flyoverUrl: `https://www.strava.com/activities/${match[1]}/flyover`
            };
        }
    } catch (e) {
        console.warn('Redirect fetch error:', e.message);
    }

    throw new Error('Không tìm thấy mã hoạt động Strava. Vui lòng kiểm tra lại link!');
}

// ===== SSE: Record Flyover (Ultra-smooth 60 FPS engine) =====
app.get('/api/record', async (req, res) => {
    const rawUrl = req.query.url;
    const duration = parseInt(req.query.duration) || 45;
    const speed = req.query.speed || '1x'; // '1x' or '2x'
    const targetFps = 60;

    // Setup SSE
    res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no',
    });

    const send = (type, data) => {
        try {
            res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
        } catch (e) { }
    };

    let browser = null;
    let ffmpegProc = null;

    try {
        // Step 1: Resolve URL
        send('progress', { step: 1, total: 6, message: 'Đang giải mã liên kết Strava...' });
        const { activityId, flyoverUrl } = await resolveStravaActivity(rawUrl);

        // Step 2: Launch browser
        send('progress', { step: 2, total: 6, message: 'Khởi động engine đồ họa WebGL 60 FPS (Full HD)...' });

        browser = await puppeteer.launch({
            headless: true,
            userDataDir: path.join(__dirname, '.chrome-cache'),
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--enable-webgl',
                '--ignore-gpu-blocklist',
                '--window-size=1920,1080',
            ],
        });

        const page = await browser.newPage();
        await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
        page.setDefaultTimeout(90000);

        await page.setUserAgent(
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
        );

        // Tiêm CSS ẩn toàn bộ header, banner, cookiebot và speed scrubber trên mọi lượt tải trang
        await page.evaluateOnNewDocument(() => {
            const style = document.createElement('style');
            style.id = '__clean_css__';
            style.textContent = `
                #global-header,
                section[class*="StickyBannerDesktop"],
                section[class*="StickyBannerMobile"],
                #CybotCookiebotDialog,
                #CybotCookiebotDialogBodyUnderlay,
                [data-testid="mre-flyover-speed-control"] {
                    display: none !important;
                }
            `;
            const checkHead = () => {
                if (document.head || document.documentElement) {
                    (document.head || document.documentElement).appendChild(style);
                } else {
                    requestAnimationFrame(checkHead);
                }
            };
            checkHead();
        });

        // Step 3: Pre-warm 3D satellite map tiles into cache
        send('progress', { step: 3, total: 6, message: `Mở và nạp trước bản đồ vệ tinh 3D hoạt động #${activityId}...` });

        await page.goto(flyoverUrl, {
            waitUntil: 'domcontentloaded',
            timeout: 60000,
        });

        // Wait for info panel
        await page.waitForSelector('.InfoPanel_infoPanel__4lzFy', { timeout: 40000 });

        // Chờ 6 giây để toàn bộ dữ liệu địa hình 3D và ảnh vệ tinh Mapbox được tải vào bộ nhớ đệm
        send('progress', { step: 3, total: 6, message: 'Đang lưu bộ đệm vệ tinh 3D và dữ liệu độ cao...' });
        await sleep(6000);

        // Tải lại trang: lúc này toàn bộ bản đồ 3D đã có sẵn trong cache
        send('progress', { step: 4, total: 6, message: 'Khởi động lộ trình từ vạch xuất phát 0.0 km...' });
        await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });

        // Chọn tốc độ nếu là 2x
        if (speed === '2x') {
            page.evaluate(() => {
                const speedBtn = document.querySelector('[data-testid="mre-flyover-speed-control-speed"]');
                if (speedBtn && speedBtn.innerText.trim() === '1x') {
                    speedBtn.click();
                }
            }).catch(() => {});
        }

        // Inject 60fps Compositor Heartbeat to prevent headless compositor sleep
        await page.evaluate(() => {
            const dummy = document.createElement('div');
            dummy.id = '__compositor_heartbeat__';
            dummy.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0.01;pointer-events:none;z-index:999999;';
            document.body.appendChild(dummy);
            let count = 0;
            function loop() {
                dummy.style.transform = `translateX(${count % 2}px)`;
                count++;
                requestAnimationFrame(loop);
            }
            requestAnimationFrame(loop);
        });

        // Pre-spawn FFmpeg and setup CDP streaming BEFORE map becomes visible
        const outputFile = `strava-flyover-${activityId}-${Date.now()}.mp4`;
        const outputPath = path.join(RECORDINGS_DIR, outputFile);
        const ffmpegBin = path.join(toolsDir, 'ffmpeg');

        ffmpegProc = spawn(ffmpegBin, [
            '-loglevel', 'warning',
            '-y',
            '-f', 'image2pipe',
            '-c:v', 'mjpeg',
            '-framerate', `${targetFps}`,
            '-i', 'pipe:0',
            '-c:v', 'libx264',
            '-pix_fmt', 'yuv420p',
            '-preset', 'veryfast',
            '-crf', '21',
            '-r', `${targetFps}`,
            outputPath
        ]);

        let isRecording = false;
        let frameCount = 0;
        let recordStartTime = null;
        let isStopped = false;

        const client = await page.createCDPSession();

        client.on('Page.screencastFrame', (event) => {
            if (isStopped) return;
            if (isRecording) {
                if (!recordStartTime) recordStartTime = Date.now();
                const elapsedSec = (Date.now() - recordStartTime) / 1000;

                // Frame rate pacer: ensure exactly targetFps (60 fps) are sent to ffmpeg
                if (frameCount <= elapsedSec * targetFps) {
                    frameCount++;
                    ffmpegProc.stdin.write(Buffer.from(event.data, 'base64'));
                }
            }
            client.send('Page.screencastFrameAck', { sessionId: event.sessionId }).catch(() => {});
        });

        await client.send('Page.startScreencast', {
            format: 'jpeg',
            quality: 90,
            maxWidth: 1920,
            maxHeight: 1080,
            everyNthFrame: 1
        });

        // Chờ đúng thời điểm spinner kết thúc và biến mất (opacity === 0)
        await page.waitForFunction(() => {
            const spinner = document.querySelector('.Spinner_spinner__pA5dm');
            if (!spinner) return false;
            return window.getComputedStyle(spinner).opacity === '0';
        }, { timeout: 30000 });

        // Bộ đệm 150ms để loại bỏ hoàn toàn khung hình mờ còn sót
        await sleep(150);

        // Mở cổng ghi hình tức thì với độ trễ 0ms!
        isRecording = true;

        // Step 5: Record loop
        send('progress', {
            step: 5, total: 6,
            message: `Đang quay video Flyover 3D (${duration}s @ 60 FPS)...`,
            duration: duration,
        });

        const durationMs = duration * 1000;
        const recordStart = Date.now();
        let recordedMs = 0;

        while (recordedMs < durationMs) {
            await sleep(1000);
            recordedMs = Date.now() - recordStart;
            const remaining = Math.max(0, Math.round((durationMs - recordedMs) / 1000));
            const pct = Math.min(100, Math.round((recordedMs / durationMs) * 100));

            send('progress', {
                step: 5, total: 6,
                message: `Đang quay 60 FPS: còn ${remaining}s (${frameCount} khung hình)...`,
                duration: duration,
                percent: pct,
                remaining
            });
        }

        // Stop screencast
        isStopped = true;
        try { await client.send('Page.stopScreencast'); } catch (e) {}

        // Close browser now to free CPU & RAM for ffmpeg
        await browser.close();
        browser = null;

        // Step 6: Finalize MP4
        send('progress', { step: 6, total: 6, message: 'Đang hoàn tất đóng gói file MP4 60 FPS...' });

        ffmpegProc.stdin.end();
        await new Promise((resolve, reject) => {
            ffmpegProc.on('close', (code) => {
                if (code === 0) resolve();
                else reject(new Error(`FFmpeg exited with code ${code}`));
            });
            ffmpegProc.on('error', reject);
        });
        ffmpegProc = null;

        const stats = fs.statSync(outputPath);
        const fileSizeMB = (stats.size / (1024 * 1024)).toFixed(1);

        send('done', {
            message: `Hoàn tất! Video MP4 60 FPS (${fileSizeMB} MB)`,
            downloadUrl: `/api/download/${outputFile}`,
            previewUrl: `/recordings/${outputFile}`,
            fileName: `strava-flyover-${activityId}-60fps.mp4`,
            fileSize: fileSizeMB,
            fileExt: 'mp4'
        });

    } catch (err) {
        console.error('Recording error:', err);
        send('error', { message: err.message || 'Lỗi không xác định khi ghi hình' });
    } finally {
        if (browser) {
            try { await browser.close(); } catch (e) { }
        }
        if (ffmpegProc && !ffmpegProc.killed) {
            try { ffmpegProc.kill(); } catch (e) { }
        }
        res.end();
    }
});

// ===== Download recorded video =====
app.get('/api/download/:filename', (req, res) => {
    const filename = path.basename(req.params.filename);
    const filePath = path.join(RECORDINGS_DIR, filename);

    if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'File không tồn tại hoặc đã hết hạn' });
    }

    const downloadName = req.query.name || filename;
    res.download(filePath, downloadName);
});

// ===== List recordings =====
app.get('/api/recordings', (req, res) => {
    try {
        const files = fs.readdirSync(RECORDINGS_DIR)
            .filter(f => f.endsWith('.mp4') || f.endsWith('.webm'))
            .map(f => {
                const stat = fs.statSync(path.join(RECORDINGS_DIR, f));
                return {
                    fileName: f,
                    url: `/recordings/${f}`,
                    downloadUrl: `/api/download/${f}`,
                    sizeMB: (stat.size / (1024 * 1024)).toFixed(1),
                    createdAt: stat.mtime
                };
            })
            .sort((a, b) => b.createdAt - a.createdAt);

        res.json({ recordings: files });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// ===== Health check =====
app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        uptime: process.uptime(),
        ffmpeg: fs.existsSync(path.join(toolsDir, 'ffmpeg'))
    });
});

function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
}

app.listen(PORT, () => {
    console.log(`
╔═══════════════════════════════════════════════════╗
║   🎬 Strava Flyover 60 FPS Ultra-Smooth Recorder  ║
║   Server đang chạy tại: http://localhost:${PORT}      ║
╚═══════════════════════════════════════════════════╝
    `);
});
