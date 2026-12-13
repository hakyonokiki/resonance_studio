import { ANALYSIS_DEFAULTS, Analyzer, HOP, type AnalysisSettings } from './dsp';

let settings = { ...ANALYSIS_DEFAULTS };
let analyzer: Analyzer;
let rate: number;
let hop = 0;
let lastOnset = 0;

self.onmessage = ({ data }: MessageEvent<{ port?: MessagePort; sampleRate: number; settings?: AnalysisSettings }>) => {
  if (data.settings) {
    settings = data.settings;
    if (analyzer) analyzer.settings = settings;
  }
  if (!data.port) return;
  const port = data.port;
  rate = data.sampleRate;
  analyzer = new Analyzer(rate, settings);
  port.onmessage = ({ data: packet }: MessageEvent<{
    reset?: boolean; epoch: number; block: Float32Array<ArrayBuffer>; time: number; dropped: number;
  }>) => {
    if (packet.reset) {
      analyzer = new Analyzer(rate, settings);
      hop = 0;
      lastOnset = 0;
      return;
    }
    const { block } = packet;
    const frame = analyzer.push(block.subarray(0, HOP), block.subarray(HOP), packet.time);
    port.postMessage(block, [block.buffer]);
    if (++hop % 2 === 0 || frame.onsetId !== lastOnset) {
      lastOnset = frame.onsetId;
      self.postMessage({ frame, epoch: packet.epoch, dropped: packet.dropped });
    }
  };
};
