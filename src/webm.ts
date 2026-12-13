const EBML = 0x1a45dfa3;
const SEGMENT = 0x18538067;
const SEEK_HEAD = 0x114d9b74;
const INFO = 0x1549a966;
const TIMESTAMP_SCALE = 0x2ad7b1;
const DURATION = 0x4489;

function widthOf(byte: number) {
  for (let width = 1; width <= 8; width++) {
    if (byte & (0x80 >> (width - 1))) return width;
  }
  return 0;
}

function element(bytes: Uint8Array, offset: number) {
  const idWidth = widthOf(bytes[offset]);
  const sizeOffset = offset + idWidth;
  const sizeWidth = widthOf(bytes[sizeOffset]);
  const start = sizeOffset + sizeWidth;
  if (!idWidth || idWidth > 4 || !sizeWidth || start > bytes.length) return null;
  let id = 0;
  for (let cursor = offset; cursor < sizeOffset; cursor++) id = id * 256 + bytes[cursor];
  const mask = 0xff >> sizeWidth;
  let size = BigInt(bytes[sizeOffset] & mask);
  for (let cursor = sizeOffset + 1; cursor < start; cursor++) size = (size << 8n) | BigInt(bytes[cursor]);
  const unknown = size === (1n << BigInt(7 * sizeWidth)) - 1n;
  const end = unknown ? null : start + Number(size);
  return { id, sizeOffset, start, end };
}

function encodeSize(size: number) {
  let width = 1;
  while (size >= 2 ** (7 * width) - 1) width++;
  const bytes = new Uint8Array(width);
  for (let cursor = width - 1; cursor >= 0; cursor--) {
    bytes[cursor] = size & 0xff;
    size >>= 8;
  }
  bytes[0] |= 0x80 >> (width - 1);
  return bytes;
}

// MediaRecorder uses an open-ended Segment and usually omits Duration. Change only
// the Info header, leaving unknown-sized Clusters and all encoded packets intact.
export async function addLiveDuration(blob: Blob, milliseconds: number) {
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) return blob;
  const bytes = new Uint8Array(await blob.slice(0, 16384).arrayBuffer());
  const header = element(bytes, 0);
  if (header?.id !== EBML || header.end === null) return blob;
  const segment = element(bytes, header.end);
  if (segment?.id !== SEGMENT || segment.end !== null) return blob;
  for (let cursor = segment.start; cursor < bytes.length;) {
    const current = element(bytes, cursor);
    if (!current || current.end === null || current.end > bytes.length || current.id === SEEK_HEAD) return blob;
    if (current.id === INFO) {
      let scale = 1_000_000;
      for (let childOffset = current.start; childOffset < current.end;) {
        const child = element(bytes, childOffset);
        if (!child || child.end === null || child.end > current.end || child.id === DURATION) return blob;
        if (child.id === TIMESTAMP_SCALE) {
          scale = 0;
          for (let index = child.start; index < child.end; index++) scale = scale * 256 + bytes[index];
        }
        childOffset = child.end;
      }
      if (!Number.isSafeInteger(scale) || scale < 1) return blob;
      const duration = new Uint8Array(11);
      duration.set([0x44, 0x89, 0x88]);
      new DataView(duration.buffer).setFloat64(3, milliseconds * 1_000_000 / scale);
      return new Blob([
        blob.slice(0, current.sizeOffset), encodeSize(current.end - current.start + duration.length),
        blob.slice(current.start, current.end), duration, blob.slice(current.end),
      ], { type: blob.type });
    }
    cursor = current.end;
  }
  return blob;
}
