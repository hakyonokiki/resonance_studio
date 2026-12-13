import { describe, expect, it } from 'vitest';
import { addLiveDuration } from '../src/webm';

const header = [0x1a, 0x45, 0xdf, 0xa3, 0x80, 0x18, 0x53, 0x80, 0x67, 0xff];
const info = [0x15, 0x49, 0xa9, 0x66, 0x87, 0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40];
const openCluster = [0x1f, 0x43, 0xb6, 0x75, 0xff, 0xe7, 0x81, 0x00];

describe('live WebM duration', () => {
  it('updates Info while leaving unknown cluster sizes and payload untouched', async () => {
    const source = new Blob([new Uint8Array([...header, ...info, ...openCluster])], { type: 'video/webm' });
    const blob = await addLiveDuration(source, 1288);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const durationPosition = header.length + info.length;
    expect(Array.from(bytes.slice(0, header.length))).toEqual(header);
    expect(bytes[header.length + 4]).toBe(0x92);
    expect(Array.from(bytes.slice(durationPosition, durationPosition + 3))).toEqual([0x44, 0x89, 0x88]);
    expect(new DataView(bytes.buffer).getFloat64(durationPosition + 3)).toBe(1288);
    expect(Array.from(bytes.slice(-openCluster.length))).toEqual(openCluster);
  });

  it('keeps an unfamiliar or indexed header as received', async () => {
    const indexed = new Blob([new Uint8Array([...header, 0x11, 0x4d, 0x9b, 0x74, 0x80, ...info])]);
    const invalid = new Blob(['not a WebM recording']);
    expect(await addLiveDuration(indexed, 1000)).toBe(indexed);
    expect(await addLiveDuration(invalid, 1000)).toBe(invalid);
  });
});
