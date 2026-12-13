interface Window {
  resonanceDesktop?: {
    platform: string;
    start: () => Promise<void>;
    stop: () => Promise<void>;
    onPcm: (callback: (samples: Uint8Array) => void) => () => void;
    onError: (callback: (message: string) => void) => () => void;
  };
}
