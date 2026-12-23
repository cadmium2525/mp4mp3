/* つなぐ：ビート検出を別スレッドで（beats.js の detectBeats から使う） */
import { analyzeBeats } from './beats.js';

self.onmessage = (e) => {
  const { id, data, sr } = e.data;
  try {
    const buf = { sampleRate: sr, length: data.length, duration: data.length / sr, numberOfChannels: 1, getChannelData: () => data };
    self.postMessage({ id, beats: analyzeBeats(buf) });
  } catch (err) {
    self.postMessage({ id, error: err.message || String(err) });
  }
};
