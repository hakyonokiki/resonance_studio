import { addLiveDuration } from './webm';
import type { Palette } from './engine/catalog';
import type { VisualMedia } from './engine/renderer';

export type Asset<T extends VisualMedia = VisualMedia> = { element: T; name: string; release: () => void };
const images = /\.(png|jpe?g|webp|svg|avif|gif)$/i;
const videos = /\.(mp4|webm|mov|ogv|m4v)$/i;

function validateSvg(source: string) {
  const xml = new DOMParser().parseFromString(source, 'image/svg+xml');
  if (xml.querySelector('parsererror, script, foreignObject, iframe, style, animate, set, animateTransform') ||
      xml.doctype || xml.documentElement.localName !== 'svg') throw new Error('Choose a static SVG without embedded scripts, stylesheets or external files.');
  for (const element of xml.querySelectorAll('*')) {
    for (const item of element.attributes) {
      if (/^on/i.test(item.localName) || item.localName === 'href' && !item.value.startsWith('#') ||
          /url\(\s*['"]?[^#\s'"]/i.test(item.value)) throw new Error('SVG references must stay inside the file.');
    }
  }
}

export async function loadAsset(file: File, type: 'scene'): Promise<Asset>;
export async function loadAsset(file: File, type: 'logo'): Promise<Asset<HTMLImageElement>>;
export async function loadAsset(file: File, type: 'scene' | 'logo'): Promise<Asset> {
  const video = type === 'scene' && videos.test(file.name);
  if (!video && !images.test(file.name)) throw new Error('Choose a supported image or, for a scene, an MP4 or WebM video.');
  if (file.size > (video ? 150 : 25) * 1024 * 1024) throw new Error('Choose a smaller media file (25 MB for images or 150 MB for video).');
  const svg = /\.svg$/i.test(file.name);
  let payload: Blob = file;
  if (svg) {
    if (file.size > 2 * 1024 * 1024) throw new Error('SVG files must be smaller than 2 MB.');
    const content = await file.text();
    validateSvg(content);
    payload = new Blob([content], { type: 'image/svg+xml' });
  }
  const url = URL.createObjectURL(payload);
  const element = video ? document.createElement('video') : new Image();
  const release = () => {
    if (element instanceof HTMLVideoElement) element.pause();
    element.removeAttribute('src');
    if (element instanceof HTMLVideoElement) element.load();
    URL.revokeObjectURL(url);
  };
  try {
    if (element instanceof HTMLVideoElement) {
      element.muted = true;
      element.loop = true;
      element.playsInline = true;
      element.preload = 'auto';
      await new Promise<void>((resolve, reject) => {
        element.onloadeddata = () => resolve();
        element.onerror = () => reject(new Error('This browser could not decode the video.'));
        element.src = url;
      });
      if (Math.max(element.videoWidth, element.videoHeight) > 4096) throw new Error('Use media up to 4096 pixels per side.');
      void element.play().catch(() => undefined);
    } else {
      element.src = url;
      await element.decode();
      if (Math.max(element.naturalWidth, element.naturalHeight) > 4096) throw new Error('Use media up to 4096 pixels per side.');
    }
    return { element, name: file.name, release };
  } catch (error) {
    release();
    throw error;
  }
}

export function extractPalette(asset: VisualMedia): Palette {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 42;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(asset, 0, 0, 42, 42);
  const { data } = ctx.getImageData(0, 0, 42, 42);
  const pixels: number[][] = [];
  const light = ([red, green, blue]: number[]) => red * .2126 + green * .7152 + blue * .0722;
  for (let index = 0; index < data.length; index += 4) {
    if (data[index + 3] > 128) pixels.push(Array.from(data.subarray(index, index + 3)));
  }
  if (!pixels.length) throw new Error('No opaque colors were found in this media.');
  pixels.sort((a, b) => light(a) - light(b));
  const means = Array.from({ length: 5 }, (_, index) => pixels[Math.floor((pixels.length - 1) * ((index + .5) / 5))]);
  const distance = (a: number[], b: number[]) =>
    (a[0] - b[0]) ** 2 * .29 + (a[1] - b[1]) ** 2 * .54 + (a[2] - b[2]) ** 2 * .17;
  for (let iteration = 0; iteration < 9; iteration++) {
    const groups = means.map(() => [0, 0, 0, 0]);
    for (const pixel of pixels) {
      let best = 0;
      for (let candidate = 1; candidate < 5; candidate++) {
        if (distance(pixel, means[candidate]) < distance(pixel, means[best])) best = candidate;
      }
      const group = groups[best];
      for (let channel = 0; channel < 3; channel++) group[channel] += pixel[channel];
      group[3]++;
    }
    groups.forEach((group, index) => {
      if (group[3]) means[index] = group.slice(0, 3).map(sum => sum / group[3]);
    });
  }
  means.sort((a, b) => light(a) - light(b));
  return { id: 'custom', name: 'Extracted palette', colors: means.map(rgb =>
    '#' + rgb.map(channel => Math.round(channel).toString(16).padStart(2, '0')).join('')) as Palette['colors'] };
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15_000);
}

export function still(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob);
    else reject(new Error('The still image could not be saved.'));
  }, 'image/png'));
}

const RECORD_LIMIT = 256 * 1024 * 1024;
const RECORD_FORMATS = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm'];

export class Capture {
  readonly startTime = performance.now();
  private recorder: MediaRecorder;
  private stream: MediaStream;
  private chunks: Blob[] = [];
  private bytes = 0;
  private cancelled = false;
  private stoppedAt = 0;
  private surface = document.createElement('canvas');
  private composite: CanvasRenderingContext2D;

  constructor(canvas: HTMLCanvasElement, audio: MediaStream, fps: number, dimensions: readonly [number, number],
    finish: (blob: Blob, capped: boolean) => void, failure: (message: string) => void) {
    if (!canvas.captureStream || !window.MediaRecorder) throw new Error('Recording is unavailable in this browser.');
    const mimeType = RECORD_FORMATS.find(type => MediaRecorder.isTypeSupported(type));
    if (!mimeType) throw new Error('This browser cannot record WebM. Open the studio in Chromium or Firefox.');
    this.surface.width = dimensions[0];
    this.surface.height = dimensions[1];
    this.composite = this.surface.getContext('2d', { alpha: false })!;
    this.update(canvas);
    const video = this.surface.captureStream(fps);
    this.stream = new MediaStream([...video.getVideoTracks(), ...audio.getAudioTracks().map(track => track.clone())]);
    try {
      this.recorder = new MediaRecorder(this.stream, { mimeType, videoBitsPerSecond: fps === 60 ? 10_000_000 : 6_000_000,
        audioBitsPerSecond: 160_000 });
      this.recorder.ondataavailable = ({ data }) => {
        if (!data.size || this.cancelled) return;
        this.chunks.push(data);
        this.bytes += data.size;
        if (this.bytes >= RECORD_LIMIT) this.stop();
      };
      this.recorder.onerror = () => {
        this.cancelled = true;
        this.stop();
        failure('The browser encoder stopped. Try 30 FPS or a different browser.');
      };
      this.recorder.onstop = async () => {
        this.stream.getTracks().forEach(track => track.stop());
        if (this.cancelled) return;
        const duration = (this.stoppedAt || performance.now()) - this.startTime;
        const blob = new Blob(this.chunks, { type: 'video/webm' });
        this.chunks.length = 0;
        if (!blob.size) {
          failure('The encoder returned an empty recording.');
          return;
        }
        let finalized = blob;
        try { finalized = await addLiveDuration(blob, duration); }
        catch { /* The unmodified WebM remains readable by compatible players. */ }
        finish(finalized, this.bytes >= RECORD_LIMIT);
      };
      this.recorder.start(1000);
    } catch (error) {
      this.stream.getTracks().forEach(track => track.stop());
      throw error;
    }
  }

  update(source: HTMLCanvasElement) {
    this.composite.drawImage(source, 0, 0, this.surface.width, this.surface.height);
  }

  stop() {
    if (this.recorder.state !== 'inactive') {
      this.stoppedAt = performance.now();
      this.recorder.stop();
    }
  }

  cancel() {
    this.cancelled = true;
    this.chunks.length = 0;
    this.stop();
    this.stream.getTracks().forEach(track => track.stop());
  }
}

export function openOutput(canvas: HTMLCanvasElement, onBlackout: () => void) {
  if (!canvas.captureStream) throw new Error('Clean output is unavailable in this browser.');
  const popup = window.open('', 'resonance-output', 'popup,width=1000,height=650');
  if (!popup) throw new Error('Allow pop-ups to open the clean output window.');
  const document = popup.document;
  document.title = 'Resonance Studio · Output';
  document.body.replaceChildren();
  document.body.style.cssText = 'background:#000;margin:0;display:grid;place-items:center;height:100dvh;overflow:hidden';
  const video = document.createElement('video');
  video.style.cssText = 'display:block;width:100%;height:100%;object-fit:contain;cursor:none';
  video.autoplay = true;
  video.muted = true;
  video.playsInline = true;
  const stream = canvas.captureStream(60);
  video.srcObject = stream;
  document.body.append(video);
  popup.onkeydown = event => {
    if (event.key === 'Escape') popup.close();
    if (event.key.toLowerCase() === 'b') onBlackout();
    if (event.key.toLowerCase() === 'f') void video.requestFullscreen?.().catch(() => undefined);
  };
  video.ondblclick = () => void video.requestFullscreen?.().catch(() => undefined);
  popup.onpagehide = () => stream.getTracks().forEach(track => track.stop());
  void video.play().catch(() => undefined);
  return popup;
}
