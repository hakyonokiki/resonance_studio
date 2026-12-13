import { ArrayBufferTarget, Muxer } from 'webm-muxer';
import { Analyzer, HOP, type AnalysisSettings } from './audio/dsp';
import { Renderer } from './engine/renderer';
import { aspects, type Preferences, type Project } from './state';

const RATE = 48000;
const AUDIO_BLOCK = RATE / 50;
const FRAME_BITRATE = 5_000_000;
const LIMIT = 160 * 1024 * 1024;

interface ExportOptions {
  project: Project;
  preferences: Preferences;
  analysis: AnalysisSettings;
  audio: AudioBuffer;
  image?: HTMLImageElement;
  logo?: HTMLImageElement;
  blackout: boolean;
  signal: AbortSignal;
  progress: (fraction: number) => void;
}

export function offlineAvailable() {
  return typeof VideoEncoder !== 'undefined' && typeof AudioEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';
}

async function stereo(source: AudioBuffer) {
  if (source.sampleRate === RATE && source.numberOfChannels === 2) return source;
  const context = new OfflineAudioContext(2, Math.ceil(source.duration * RATE), RATE);
  const buffer = context.createBufferSource();
  buffer.buffer = source;
  buffer.connect(context.destination);
  buffer.start();
  return await context.startRendering();
}

const tick = () => new Promise<void>(resolve => setTimeout(resolve, 0));

export async function renderWebm(options: ExportOptions) {
  if (!offlineAvailable()) throw new Error('Offline export requires a Chromium browser with WebCodecs.');
  const { project, preferences, analysis, signal, progress } = options;
  if (options.audio.duration > 480) throw new Error('Offline export supports audio up to eight minutes. Split a longer track before export.');
  const [width, height] = aspects[project.aspect];
  const fps = preferences.fps;
  const videoConfig: VideoEncoderConfig = {
    codec: 'vp8', width, height, framerate: fps, bitrate: FRAME_BITRATE,
    latencyMode: 'realtime', hardwareAcceleration: 'no-preference',
  };
  const audioConfig: AudioEncoderConfig = { codec: 'opus', sampleRate: RATE, numberOfChannels: 2, bitrate: 160_000 };
  const [videoSupport, audioSupport] = await Promise.all([
    VideoEncoder.isConfigSupported(videoConfig), AudioEncoder.isConfigSupported(audioConfig),
  ]);
  if (!videoSupport.supported || !audioSupport.supported) throw new Error('VP8 or Opus encoding is unavailable in this browser.');
  signal.throwIfAborted();
  const audio = await stereo(options.audio);
  signal.throwIfAborted();

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'V_VP8', width, height, frameRate: fps },
    audio: { codec: 'A_OPUS', sampleRate: RATE, numberOfChannels: 2 },
  });
  let encodedSize = 0;
  let failure: Error | undefined;
  const failed = (error: unknown) => { failure ??= error instanceof Error ? error : new Error(String(error)); };
  const add = (size: number, write: () => void) => {
    encodedSize += size;
    if (encodedSize > LIMIT) failed(new Error('The rendered file exceeded the 160 MB export buffer limit.'));
    if (!failure && !signal.aborted) {
      try { write(); }
      catch (reason) { failed(reason); }
    }
  };

  const visual = document.createElement('canvas');
  const renderer = new Renderer(visual, failed);
  renderer.lockResolution(true);
  if (options.image) renderer.setMedia(options.image);
  if (options.logo) renderer.setLogo(options.logo);
  renderer.setBlackout(options.blackout);
  const video = new VideoEncoder({
    output: (chunk, meta) => add(chunk.byteLength, () => muxer.addVideoChunk(chunk, meta)),
    error: failed,
  });
  const encoder = new AudioEncoder({
    output: (chunk, meta) => add(chunk.byteLength, () => muxer.addAudioChunk(chunk, meta)),
    error: failed,
  });
  const abort = () => {
    if (video.state !== 'closed') video.close();
    if (encoder.state !== 'closed') encoder.close();
  };
  signal.addEventListener('abort', abort, { once: true });
  const check = () => {
    signal.throwIfAborted();
    if (failure) throw failure;
  };

  try {
    video.configure(videoConfig);
    encoder.configure(audioConfig);
    const analyzer = new Analyzer(RATE, analysis);
    const left = audio.getChannelData(0);
    const right = audio.getChannelData(1);
    let analyzed = 0;
    let encoded = 0;
    const frameCount = Math.max(1, Math.ceil(audio.duration * fps - 1e-6));
    const audioSamples = new Float32Array(AUDIO_BLOCK * 2);
    function encodeAudio(until: number) {
      while (encoded < Math.min(until, audio.length)) {
        const length = Math.min(AUDIO_BLOCK, audio.length - encoded);
        audioSamples.set(left.subarray(encoded, encoded + length), 0);
        audioSamples.set(right.subarray(encoded, encoded + length), length);
        const block = new AudioData({
          format: 'f32-planar', sampleRate: RATE, numberOfFrames: length, numberOfChannels: 2,
          timestamp: Math.round(encoded / RATE * 1_000_000), data: audioSamples.subarray(0, length * 2),
        });
        try { encoder.encode(block); }
        finally { block.close(); }
        encoded += length;
      }
    }

    for (let index = 0; index < frameCount; index++) {
      check();
      const time = index / fps;
      const timestamp = Math.round(time * 1_000_000);
      const targetSample = Math.floor(time * RATE);
      while (analyzed + HOP <= targetSample && analyzed + HOP <= audio.length) {
        const end = analyzed + HOP;
        analyzer.push(left.subarray(analyzed, end), right.subarray(analyzed, end), end / RATE);
        analyzed = end;
      }
      renderer.render(1000 + time * 1000, project, preferences, analyzer.frame, RATE);
      check();
      const duration = Math.max(1, Math.round(Math.min(audio.duration, (index + 1) / fps) * 1_000_000) - timestamp);
      const frame = new VideoFrame(visual, { timestamp, duration });
      try { video.encode(frame, { keyFrame: index % (fps * 2) === 0 }); }
      finally { frame.close(); }
      encodeAudio(Math.round((index + 1) / fps * RATE));
      while (video.encodeQueueSize > 4 || encoder.encodeQueueSize > 12) {
        await tick();
        check();
      }
      if (index % 5 === 0) progress(index / frameCount);
      await tick();
    }

    encodeAudio(audio.length);
    await Promise.all([video.flush(), encoder.flush()]);
    check();
    muxer.finalize();
    progress(1);
    return new Blob([target.buffer], { type: 'video/webm' });
  } finally {
    signal.removeEventListener('abort', abort);
    abort();
    renderer.dispose();
    renderer.canvas.width = renderer.canvas.height = 1;
  }
}
