const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Inserts a spec-compliant JPEG COM (0xFF 0xFE) comment segment directly after
 * the SOI (0xFF 0xD8) marker so real binary parsers read it naturally.
 */
export function injectJpegComment(
  jpegBytes: Uint8Array,
  comment: string
): Uint8Array {
  if (jpegBytes.length < 4 || jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8) {
    return jpegBytes;
  }
  const payload = new TextEncoder().encode(comment);
  const segLen = payload.length + 2;
  const out = new Uint8Array(jpegBytes.length + 2 + segLen);

  // SOI
  out[0] = 0xff;
  out[1] = 0xd8;
  // COM marker + 16-bit big-endian length
  out[2] = 0xff;
  out[3] = 0xfe;
  out[4] = (segLen >> 8) & 0xff;
  out[5] = segLen & 0xff;
  out.set(payload, 6);
  out.set(jpegBytes.subarray(2), 6 + payload.length);

  return out;
}

/**
 * Inserts a spec-compliant PNG tEXt chunk (with valid IEEE CRC32) immediately
 * after the mandatory IHDR chunk.
 */
export function injectPngTextChunk(
  pngBytes: Uint8Array,
  keyword: string,
  value: string
): Uint8Array {
  // Verify PNG signature (8 bytes) + IHDR chunk (4 len + 4 type + 13 data + 4 crc = 25 bytes)
  if (
    pngBytes.length < 33 ||
    pngBytes[0] !== 0x89 ||
    pngBytes[1] !== 0x50 ||
    pngBytes[2] !== 0x4e ||
    pngBytes[3] !== 0x47
  ) {
    return pngBytes;
  }

  const view = new DataView(
    pngBytes.buffer,
    pngBytes.byteOffset,
    pngBytes.byteLength
  );
  const ihdrLen = view.getUint32(8, false);
  const insertPos = 8 + 4 + 4 + ihdrLen + 4;
  if (insertPos > pngBytes.length) return pngBytes;

  const enc = new TextEncoder();
  const keyBytes = enc.encode(keyword);
  const valBytes = enc.encode(value);
  const dataLen = keyBytes.length + 1 + valBytes.length;

  const chunk = new Uint8Array(4 + 4 + dataLen + 4);
  const chunkView = new DataView(chunk.buffer);
  chunkView.setUint32(0, dataLen, false);
  chunk[4] = 0x74; // 't'
  chunk[5] = 0x45; // 'E'
  chunk[6] = 0x58; // 'X'
  chunk[7] = 0x74; // 't'
  chunk.set(keyBytes, 8);
  chunk[8 + keyBytes.length] = 0x00;
  chunk.set(valBytes, 8 + keyBytes.length + 1);

  const checksum = crc32(chunk.subarray(4, 8 + dataLen));
  chunkView.setUint32(8 + dataLen, checksum, false);

  const out = new Uint8Array(pngBytes.length + chunk.length);
  out.set(pngBytes.subarray(0, insertPos), 0);
  out.set(chunk, insertPos);
  out.set(pngBytes.subarray(insertPos), insertPos + chunk.length);
  return out;
}
