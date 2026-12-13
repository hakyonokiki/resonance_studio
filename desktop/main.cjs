const { app, BrowserWindow, desktopCapturer, ipcMain, net, protocol } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ORIGIN = 'resonance://studio';
const root = path.join(__dirname, '..', 'dist');
const csp = "default-src 'self'; base-uri 'none'; script-src 'self'; worker-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; media-src 'self' blob:; img-src 'self' blob: data:; object-src 'none'; frame-src 'none'";
let studio;
let loopback;

protocol.registerSchemesAsPrivileged([{
  scheme: 'resonance',
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true },
}]);

function isStudio(frame) {
  return frame?.url.startsWith(ORIGIN + '/');
}

function stopAudio() {
  const process = loopback;
  loopback = undefined;
  process?.kill();
}

function send(channel, payload) {
  if (studio && !studio.isDestroyed()) studio.webContents.send(channel, payload);
}

function captureLinux() {
  if (loopback) return;
  const child = spawn('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-f', 'pulse',
    '-sample_rate', '48000', '-channels', '2', '-fragment_size', '4096', '-i', '@DEFAULT_MONITOR@',
    '-vn', '-ac', '2', '-ar', '48000', '-f', 'f32le', 'pipe:1'], { stdio: ['ignore', 'pipe', 'pipe'] });
  loopback = child;
  let remainder = Buffer.alloc(0);
  child.stdout.on('data', data => {
    if (loopback !== child) return;
    const combined = remainder.length ? Buffer.concat([remainder, data]) : data;
    const end = combined.length - combined.length % 8;
    remainder = combined.subarray(end);
    if (end) send('resonance:pcm', new Uint8Array(combined.subarray(0, end)));
  });
  child.stderr.resume();
  child.on('error', () => {
    if (loopback !== child) return;
    loopback = undefined;
    send('resonance:system-error', 'System audio needs FFmpeg with PulseAudio support on your PATH.');
  });
  child.on('close', () => {
    if (loopback !== child) return;
    loopback = undefined;
    send('resonance:system-error', 'The PulseAudio/PipeWire monitor is unavailable. Check your default output device.');
  });
}

function installIpc() {
  ipcMain.handle('resonance:system-start', event => {
    if (!isStudio(event.senderFrame) || process.platform !== 'linux') throw new Error('System capture is unavailable.');
    captureLinux();
  });
  ipcMain.handle('resonance:system-stop', event => {
    if (!isStudio(event.senderFrame)) return;
    stopAudio();
  });
}

function createWindow() {
  studio = new BrowserWindow({
    width: 1440, height: 900, minWidth: 760, minHeight: 640,
    title: 'Resonance Studio', backgroundColor: '#101116', autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true,
      nodeIntegration: false, webSecurity: true, backgroundThrottling: false,
    },
  });
  const session = studio.webContents.session;
  session.setPermissionCheckHandler((_contents, permission, origin, details) => {
    return origin === ORIGIN && (permission === 'media' && details?.mediaType !== 'video' || permission === 'fullscreen');
  });
  session.setPermissionRequestHandler((contents, permission, callback, details) => {
    const allowed = contents.id === studio?.webContents.id && isStudio({ url: details.requestingUrl })
      && (permission === 'media' && details.mediaTypes?.every(type => type === 'audio') || permission === 'fullscreen');
    callback(Boolean(allowed));
  });
  if (process.platform === 'win32') {
    session.setDisplayMediaRequestHandler(async (request, callback) => {
      if (!request.userGesture || !request.audioRequested || !isStudio(request.frame)) {
        callback({});
        return;
      }
      try {
        const [screen] = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
        callback(screen ? { video: screen, audio: 'loopback' } : {});
      } catch {
        callback({});
      }
    });
  }
  studio.webContents.on('will-navigate', (event, url) => { if (!url.startsWith(ORIGIN + '/')) event.preventDefault(); });
  studio.webContents.setWindowOpenHandler(({ url, frameName }) =>
    url === 'about:blank' && frameName === 'resonance-output'
      ? { action: 'allow', overrideBrowserWindowOptions: { backgroundColor: '#000000', autoHideMenuBar: true,
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } } }
      : { action: 'deny' });
  studio.webContents.on('did-create-window', window => {
    window.webContents.on('will-navigate', event => event.preventDefault());
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  });
  studio.on('closed', () => { stopAudio(); studio = undefined; });
  void studio.loadURL(ORIGIN + '/index.html');
}

app.whenReady().then(() => {
  protocol.handle('resonance', async request => {
    const url = new URL(request.url);
    if (url.hostname !== 'studio' || request.method !== 'GET') return new Response('Not found', { status: 404 });
    let relative;
    try { relative = decodeURIComponent(url.pathname.slice(1)); }
    catch { return new Response('Bad path', { status: 400 }); }
    const filename = path.resolve(root, relative || 'index.html');
    if (!filename.startsWith(root + path.sep)) return new Response('Not found', { status: 404 });
    try {
      const response = await net.fetch(pathToFileURL(filename).href);
      const headers = new Headers(response.headers);
      headers.set('Content-Security-Policy', csp);
      return new Response(response.body, { status: response.status, headers });
    } catch { return new Response('Not found', { status: 404 }); }
  });
  installIpc();
  createWindow();
  app.on('activate', () => { if (!studio) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', stopAudio);
