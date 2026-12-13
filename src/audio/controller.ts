import workletUrl from './capture.worklet.js?url';
import { ANALYSIS_DEFAULTS, silence, type AnalysisSettings, type AudioFrame } from './dsp';
import { DEMO_DURATION, DEMO_TITLE, makeDemo } from './demo';

export type Source = 'demo' | 'file' | 'mic' | 'display' | 'system';
export type AudioSession = {
  source: Source;
  title: string;
  duration: number;
  playing: boolean;
  loading: boolean;
  loop: boolean;
  volume: number;
  error: string;
};

const MAX_AUDIO_BYTES = 160 * 1024 * 1024;

export function waveformPeaks(buffer: AudioBuffer, count = 220) {
  const result = new Float32Array(count);
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  const block = Math.max(1, Math.floor(buffer.length / count));
  for (let bin = 0; bin < count; bin++) {
    for (let index = bin * block; index < Math.min(buffer.length, (bin + 1) * block); index += 8) {
      result[bin] = Math.max(result[bin], Math.abs(left[index]), Math.abs(right[index]));
    }
  }
  return result;
}

export class AudioController {
  settings = { ...ANALYSIS_DEFAULTS };
  frame: AudioFrame = silence();
  dropped = 0;
  epoch = 0;
  waveform: Float32Array | undefined;
  private context?: AudioContext;
  private worker?: Worker;
  private processor?: AudioWorkletNode;
  private monitor?: GainNode;
  private recording?: MediaStreamAudioDestinationNode;
  private loadGraph?: Promise<void>;
  private buffer?: AudioBuffer;
  private player?: AudioBufferSourceNode;
  private stream?: MediaStream;
  private liveNode?: MediaStreamAudioSourceNode;
  private releaseDesktop?: () => void;
  private startTime = 0;
  private offset = 0;
  private request = 0;
  private listeners = new Set<() => void>();
  private state: AudioSession = {
    source: 'demo', title: DEMO_TITLE, duration: DEMO_DURATION,
    playing: false, loading: false, loop: true, volume: .72, error: '',
  };

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  snapshot = () => this.state;
  get sampleRate() { return this.context?.sampleRate ?? 0; }
  get recordingStream() { return this.recording?.stream; }
  prepareRecording = async () => {
    await this.ensureGraph();
    await this.context!.resume();
    return this.recording!.stream;
  };
  get position() {
    if (!this.player || !this.context || !this.state.duration) return this.offset;
    const time = this.context.currentTime - this.startTime + this.offset;
    return this.state.loop ? time % this.state.duration : Math.min(this.state.duration, time);
  }

  private publish(update: Partial<AudioSession>) {
    this.state = { ...this.state, ...update };
    for (const listener of this.listeners) listener();
  }

  private ensureGraph() {
    if (!this.loadGraph) {
      this.loadGraph = this.buildGraph().catch(error => {
        this.loadGraph = undefined;
        throw error;
      });
    }
    void this.context?.resume().catch(() => undefined);
    return this.loadGraph;
  }

  private async buildGraph() {
    const context = new AudioContext({ latencyHint: 'interactive' });
    this.context = context;
    try {
      await context.audioWorklet.addModule(workletUrl);
      const processor = new AudioWorkletNode(context, 'resonance-pcm', { outputChannelCount: [2] });
      const worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' });
      const { port1, port2 } = new MessageChannel();
      processor.port.postMessage({ port: port1 }, [port1]);
      worker.postMessage({ port: port2, sampleRate: context.sampleRate, settings: this.settings }, [port2]);
      worker.onmessage = ({ data }: MessageEvent<{ frame: AudioFrame; epoch: number; dropped: number }>) => {
        if (data.epoch !== this.epoch) return;
        this.frame = data.frame;
        this.dropped = data.dropped;
      };
      worker.onerror = () => this.publish({ error: 'The audio analysis worker stopped. Reload the studio to retry.' });
      processor.onprocessorerror = () => this.publish({ error: 'The audio processor stopped. Reload the studio to retry.' });
      const monitor = context.createGain();
      const recording = context.createMediaStreamDestination();
      processor.connect(monitor).connect(context.destination);
      processor.connect(recording);
      this.worker = worker;
      this.processor = processor;
      this.monitor = monitor;
      this.recording = recording;
      this.setMonitor();
    } catch (error) {
      await context.close();
      this.context = undefined;
      throw error;
    }
  }

  private setMonitor() {
    const live = this.state.source === 'mic' || this.state.source === 'display' || this.state.source === 'system';
    if (this.context && this.monitor) {
      this.monitor.gain.setTargetAtTime(live ? 0 : this.state.volume, this.context.currentTime, .02);
    }
  }

  setAnalysis = (settings: AnalysisSettings) => {
    this.settings = settings;
    this.worker?.postMessage({ settings });
  };

  private clearAnalysis() {
    this.frame = silence();
    this.epoch++;
    this.processor?.port.postMessage({ epoch: this.epoch });
  }

  private disconnect() {
    if (this.player) {
      this.player.onended = null;
      this.player.stop();
      this.player.disconnect();
      this.player = undefined;
    }
    this.releaseDesktop?.();
    this.releaseDesktop = undefined;
    this.liveNode?.disconnect();
    this.liveNode = undefined;
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = undefined;
    this.clearAnalysis();
  }

  getBufferedSource = () => {
    if (this.state.source === 'file' && this.buffer) return this.buffer;
    if (this.state.source === 'demo') return this.buffer ?? this.getDemoBuffer(new OfflineAudioContext(2, 1, 48000));
    throw new Error('Choose a local audio file or the built-in demo for offline export.');
  };

  private getDemoBuffer(context: BaseAudioContext = this.context!) {
    const buffer = context.createBuffer(2, DEMO_DURATION * context.sampleRate, context.sampleRate);
    const { left, right } = makeDemo(context.sampleRate);
    buffer.copyToChannel(left, 0);
    buffer.copyToChannel(right, 1);
    return buffer;
  }

  pickDemo = async () => {
    ++this.request;
    this.disconnect();
    this.offset = 0;
    this.buffer = undefined;
    this.waveform = undefined;
    this.publish({ source: 'demo', title: DEMO_TITLE, duration: DEMO_DURATION, playing: false, loading: false, error: '' });
    this.setMonitor();
    await this.play();
  };

  pickFile = async (file: File) => {
    if (file.size > MAX_AUDIO_BYTES) {
      this.publish({ error: 'Choose an audio file smaller than 160 MB.' });
      return;
    }
    const request = ++this.request;
    this.publish({ loading: true, error: '' });
    try {
      await this.ensureGraph();
      const buffer = await this.context!.decodeAudioData(await file.arrayBuffer());
      if (request !== this.request) return;
      this.disconnect();
      this.buffer = buffer;
      this.waveform = waveformPeaks(buffer);
      this.offset = 0;
      this.publish({ source: 'file', title: file.name, duration: buffer.duration, playing: false, loading: false });
      this.setMonitor();
      await this.play();
    } catch {
      if (request === this.request) {
        this.publish({ loading: false, error: 'This audio file could not be decoded. Try WAV, MP3, FLAC, or Ogg.' });
      }
    }
  };

  pickLive = async (source: 'mic' | 'display') => {
    const request = ++this.request;
    this.publish({ loading: true, error: '' });
    let stream: MediaStream | undefined;
    try {
      const devices = navigator.mediaDevices;
      if (!devices) throw new Error('Audio sharing requires HTTPS or localhost.');
      if (source === 'mic' && !devices.getUserMedia) throw new Error('Microphone capture is unavailable.');
      if (source === 'display' && !devices.getDisplayMedia) throw new Error('Switch to a browser with shared-tab audio.');
      stream = source === 'mic'
        ? await devices.getUserMedia({ audio: { echoCancellation: false, autoGainControl: false, noiseSuppression: false } })
        : await devices.getDisplayMedia({ video: true, audio: true });
      if (request !== this.request) return;
      const audioTrack = stream.getAudioTracks()[0];
      if (!audioTrack) throw new Error('The shared source carries no audio. Share a tab and enable its audio checkbox.');
      await this.ensureGraph();
      if (request !== this.request) return;
      await this.context!.resume();
      if (request !== this.request) return;
      this.disconnect();
      this.stream = stream;
      this.liveNode = this.context!.createMediaStreamSource(new MediaStream([audioTrack]));
      this.liveNode.connect(this.processor!);
      this.offset = 0;
      this.buffer = undefined;
      this.waveform = undefined;
      this.publish({ source, title: audioTrack.label || (source === 'mic' ? 'Microphone' : 'Shared audio'),
        playing: true, duration: 0, loading: false });
      this.setMonitor();
      const end = () => {
        if (this.stream !== stream) return;
        this.disconnect();
        this.publish({ playing: false, error: 'The audio source ended. Choose it again to reconnect.' });
      };
      for (const track of stream.getTracks()) track.addEventListener('ended', end, { once: true });
    } catch (error) {
      if (request === this.request) {
        const denied = error instanceof DOMException && ['NotAllowedError', 'AbortError'].includes(error.name);
        this.publish({ loading: false, error: denied ? 'Audio sharing was cancelled or permission was denied.'
          : error instanceof Error ? error.message : 'Unable to open the audio source.' });
      }
    } finally {
      if (this.stream !== stream) stream?.getTracks().forEach(track => track.stop());
    }
  };

  pickSystem = async () => {
    const desktop = window.resonanceDesktop;
    if (desktop?.platform === 'win32') {
      await this.pickLive('display');
      if (this.state.source === 'display' && this.state.playing) this.publish({ source: 'system', title: 'System audio' });
      return;
    }
    if (desktop?.platform !== 'linux') return;
    const request = ++this.request;
    this.publish({ loading: true, error: '' });
    try {
      await this.ensureGraph();
      await this.context!.resume();
      if (request !== this.request) return;
      this.disconnect();
      const node = new AudioWorkletNode(this.context!, 'resonance-desktop-pcm', { numberOfInputs: 0, outputChannelCount: [2] });
      node.connect(this.processor!);
      const removePcm = desktop.onPcm(bytes => {
        const buffer = bytes.slice().buffer;
        node.port.postMessage(new Float32Array(buffer), [buffer]);
      });
      const removeError = desktop.onError(error => {
        if (request !== this.request) return;
        this.disconnect();
        this.publish({ playing: false, loading: false, error });
      });
      this.releaseDesktop = () => {
        removePcm();
        removeError();
        node.disconnect();
        void desktop.stop().catch(() => undefined);
      };
      this.offset = 0;
      this.buffer = undefined;
      this.waveform = undefined;
      this.publish({ source: 'system', title: 'Default output monitor', duration: 0, playing: true, loading: false });
      this.setMonitor();
      await desktop.start();
    } catch (reason) {
      if (request !== this.request) return;
      this.disconnect();
      this.publish({ playing: false, loading: false,
        error: reason instanceof Error ? reason.message : 'System audio could not start.' });
    }
  };

  play = async () => {
    if (this.state.source === 'mic' || this.state.source === 'display' || this.state.source === 'system') {
      if (!this.state.playing) {
        if (this.state.source === 'system') await this.pickSystem();
        else await this.pickLive(this.state.source);
      }
      return;
    }
    if (this.state.playing) return;
    const request = this.request;
    try {
      await this.ensureGraph();
      await this.context!.resume();
      if (request !== this.request || this.state.playing) return;
      if (!this.buffer) {
        this.buffer = this.getDemoBuffer();
        this.waveform = waveformPeaks(this.buffer);
      }
      if (this.offset >= this.buffer.duration) this.offset = 0;
      const player = this.context!.createBufferSource();
      player.buffer = this.buffer;
      player.loop = this.state.loop;
      player.connect(this.processor!);
      this.startTime = this.context!.currentTime;
      this.player = player;
      player.onended = () => {
        if (this.player !== player) return;
        player.disconnect();
        this.player = undefined;
        this.offset = this.state.duration;
        this.clearAnalysis();
        this.publish({ playing: false });
      };
      player.start(0, this.offset);
      this.publish({ playing: true, error: '' });
    } catch (error) {
      this.publish({ error: error instanceof Error ? error.message : 'Audio could not start.' });
    }
  };

  pause = () => {
    this.offset = this.position;
    this.disconnect();
    this.publish({ playing: false });
  };

  toggle = () => {
    if (this.state.playing) this.pause();
    else void this.play();
  };

  seek = (seconds: number) => {
    if (!this.state.duration) return;
    const playing = this.state.playing;
    this.pause();
    this.offset = Math.max(0, Math.min(this.state.duration, seconds));
    if (playing && this.offset < this.state.duration) void this.play();
  };

  setLoop = (loop: boolean) => {
    const position = this.position;
    if (this.player && this.context) {
      this.offset = position;
      this.startTime = this.context.currentTime;
      this.player.loop = loop;
    }
    this.publish({ loop });
  };

  setVolume = (volume: number) => {
    this.publish({ volume });
    this.setMonitor();
  };
}
