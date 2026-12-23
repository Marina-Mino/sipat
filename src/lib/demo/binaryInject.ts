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

/**
 * Builds a minimal JUMBF SuperBox ("jumb" -> "jumd" c2pa + "json" claim payload)
 * and embeds it inside a spec-compliant ISO/IEC 19566-5 JPEG APP11 (0xFF 0xEB)
 * segment right after SOI (0xFF 0xD8).
 */
export function buildC2paJumbfBox(opts: {
  generator: string;
  digitalSourceType: string;
  action?: string;
}): Uint8Array {
  const enc = new TextEncoder();
  const labelBytes = enc.encode("c2pa\0");
  // jumd box: 4B len + 4B "jumd" + 16B C2PA manifest UUID + 1B toggles + label
  const jumdLen = 8 + 16 + 1 + labelBytes.length;
  const jumd = new Uint8Array(jumdLen);
  const jv = new DataView(jumd.buffer);
  jv.setUint32(0, jumdLen, false);
  jumd.set([0x6a, 0x75, 0x6d, 0x64], 4); // "jumd"
  // Official C2PA Manifest Store UUID: 63327061-0011-0010-8000-00aa00389b71
  jumd.set(
    [
      0x63, 0x32, 0x70, 0x61, 0x00, 0x11, 0x00, 0x10, 0x80, 0x00, 0x00, 0xaa,
      0x00, 0x38, 0x9b, 0x71,
    ],
    8
  );
  jumd[24] = 0x03; // requestable + label present
  jumd.set(labelBytes, 25);

  const jsonPayload = enc.encode(
    JSON.stringify({
      claim_generator: opts.generator,
      actions: [
        {
          action: opts.action ?? "c2pa.created",
          digitalSourceType: `http://cv.iptc.org/newscodes/digitalsourcetype/${opts.digitalSourceType}`,
        },
      ],
    })
  );
  const jsonBoxLen = 8 + jsonPayload.length;
  const jsonBox = new Uint8Array(jsonBoxLen);
  const jbv = new DataView(jsonBox.buffer);
  jbv.setUint32(0, jsonBoxLen, false);
  jsonBox.set([0x6a, 0x73, 0x6f, 0x6e], 4); // "json"
  jsonBox.set(jsonPayload, 8);

  const superLen = 8 + jumdLen + jsonBoxLen;
  const superBox = new Uint8Array(superLen);
  const sv = new DataView(superBox.buffer);
  sv.setUint32(0, superLen, false);
  superBox.set([0x6a, 0x75, 0x6d, 0x62], 4); // "jumb"
  superBox.set(jumd, 8);
  superBox.set(jsonBox, 8 + jumdLen);
  return superBox;
}

export function injectJpegC2paApp11(
  jpegBytes: Uint8Array,
  opts: { generator: string; digitalSourceType: string; action?: string }
): Uint8Array {
  if (jpegBytes.length < 4 || jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8) {
    return jpegBytes;
  }
  const jumbf = buildC2paJumbfBox(opts);
  // APP11 framing: 2B length + "JP" (2B) + En (2B) + Z (4B) + jumbf
  const segLen = 2 + 8 + jumbf.length;
  const out = new Uint8Array(jpegBytes.length + 2 + segLen);
  const v = new DataView(out.buffer);

  out[0] = 0xff;
  out[1] = 0xd8; // SOI
  out[2] = 0xff;
  out[3] = 0xeb; // APP11
  v.setUint16(4, segLen, false);
  out[6] = 0x4a; // 'J'
  out[7] = 0x50; // 'P'
  v.setUint16(8, 1, false); // En = 1
  v.setUint32(10, 1, false); // Z = 1
  out.set(jumbf, 14);
  out.set(jpegBytes.subarray(2), 14 + jumbf.length);
  return out;
}

export function injectPngCabxChunk(
  pngBytes: Uint8Array,
  jumbfBytes: Uint8Array
): Uint8Array {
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

  const chunk = new Uint8Array(4 + 4 + jumbfBytes.length + 4);
  const cv = new DataView(chunk.buffer);
  cv.setUint32(0, jumbfBytes.length, false);
  chunk.set([0x63, 0x61, 0x42, 0x58], 4); // "caBX"
  chunk.set(jumbfBytes, 8);
  cv.setUint32(
    8 + jumbfBytes.length,
    crc32(chunk.subarray(4, 8 + jumbfBytes.length)),
    false
  );

  const out = new Uint8Array(pngBytes.length + chunk.length);
  out.set(pngBytes.subarray(0, insertPos), 0);
  out.set(chunk, insertPos);
  out.set(pngBytes.subarray(insertPos), insertPos + chunk.length);
  return out;
}
