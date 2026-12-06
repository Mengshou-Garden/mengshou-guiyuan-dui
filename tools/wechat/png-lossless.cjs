'use strict';

// Creator's Windows extension host needs only Node's built-in modules here.
// PNG metadata (including provenance chunks) is deliberately kept byte-for-byte.
const zlib = require('zlib');
const { createHash } = require('crypto');

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const MAX_SCANLINE_BYTES = 256 * 1024 * 1024;
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let bit = 0; bit < 8; bit += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[n] = c >>> 0;
}

function fail(message) {
  throw new Error(`Invalid PNG: ${message}`);
}

function crc32(buffer, start, end) {
  let crc = 0xffffffff;
  for (let i = start; i < end; i += 1) crc = CRC_TABLE[(crc ^ buffer[i]) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function layout(header) {
  const { width, height, bitDepth, colorType, interlace } = header;
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  const passes = interlace === 0
    ? [[0, 0, 1, 1]]
    : [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4],
      [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];
  let bytes = 0;
  const rows = [];
  for (const [x, y, dx, dy] of passes) {
    const passWidth = Math.max(0, Math.ceil((width - x) / dx));
    const passHeight = Math.max(0, Math.ceil((height - y) / dy));
    if (!passWidth || !passHeight) continue;
    const rowBytes = Math.ceil(passWidth * channels * bitDepth / 8);
    const passBytes = (rowBytes + 1) * passHeight;
    if (!Number.isSafeInteger(passBytes) || passBytes > MAX_SCANLINE_BYTES - bytes) {
      fail('decoded scanlines exceed the 256 MiB safety limit');
    }
    rows.push({ rowBytes, height: passHeight, offset: bytes });
    bytes += passBytes;
  }
  return { bytes, rows, channels };
}

function parsePng(buffer) {
  if (!Buffer.isBuffer(buffer)) throw new TypeError('optimizePng expects a Buffer');
  if (buffer.length < 8 || !buffer.subarray(0, 8).equals(SIGNATURE)) fail('signature');
  const chunks = [];
  const idats = [];
  let header;
  let paletteEntries = 0;
  let seenPalette = false;
  let seenTransparency = false;
  let seenData = false;
  let dataEnded = false;
  let seenEnd = false;
  let offset = 8;
  while (offset < buffer.length) {
    if (buffer.length - offset < 12) fail('truncated chunk header');
    const length = buffer.readUInt32BE(offset);
    if (length > 0x7fffffff || length > buffer.length - offset - 12) fail('truncated or oversized chunk');
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    // Inspect bytes as well: ASCII decoding alone masks the high bit.
    for (let i = offset + 4; i < offset + 8; i += 1) {
      const c = buffer[i];
      if (!((c >= 65 && c <= 90) || (c >= 97 && c <= 122))) fail('invalid chunk type');
    }
    if (buffer[offset + 6] & 32) fail(`reserved bit in ${type}`);
    const dataOffset = offset + 8;
    const end = offset + length + 12;
    const expectedCrc = buffer.readUInt32BE(end - 4);
    if (crc32(buffer, offset + 4, end - 4) !== expectedCrc) fail(`CRC mismatch in ${type}`);
    if (!header && type !== 'IHDR') fail('IHDR must be first');
    if (seenData && type !== 'IDAT') dataEnded = true;
    if (type === 'IHDR') {
      if (header || length !== 13) fail('duplicate or malformed IHDR');
      header = {
        width: buffer.readUInt32BE(dataOffset),
        height: buffer.readUInt32BE(dataOffset + 4),
        bitDepth: buffer[dataOffset + 8],
        colorType: buffer[dataOffset + 9],
        interlace: buffer[dataOffset + 12],
      };
      const depths = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
      if (!header.width || !header.height || header.width > 0x7fffffff || header.height > 0x7fffffff) fail('invalid dimensions');
      if (!depths[header.colorType] || !depths[header.colorType].includes(header.bitDepth)) fail('invalid color type or bit depth');
      if (buffer[dataOffset + 10] !== 0 || buffer[dataOffset + 11] !== 0 || header.interlace > 1) fail('unsupported PNG method');
    } else if (type === 'PLTE') {
      if (seenPalette || seenData || seenTransparency || !length || length % 3 || length > 768) fail('invalid PLTE');
      if (header.colorType === 0 || header.colorType === 4) fail('PLTE is forbidden for grayscale');
      paletteEntries = length / 3;
      if (header.colorType === 3 && paletteEntries > (1 << header.bitDepth)) fail('palette exceeds bit depth');
      seenPalette = true;
    } else if (type === 'tRNS') {
      if (seenTransparency || seenData) fail('invalid tRNS order');
      if ((header.colorType === 0 && length !== 2)
        || (header.colorType === 2 && length !== 6)
        || (header.colorType === 3 && (!seenPalette || !length || length > paletteEntries))
        || header.colorType === 4 || header.colorType === 6) fail('invalid tRNS');
      seenTransparency = true;
    } else if (type === 'IDAT') {
      if (dataEnded) fail('IDAT chunks must be consecutive');
      if (header.colorType === 3 && !seenPalette) fail('indexed PNG is missing PLTE');
      seenData = true;
      idats.push(buffer.subarray(dataOffset, end - 4));
    } else if (type === 'IEND') {
      if (length !== 0 || !seenData || end !== buffer.length) fail('invalid IEND or trailing bytes');
      seenEnd = true;
    } else if (!(buffer[offset + 4] & 32)) {
      fail(`unknown critical chunk ${type}`);
    }
    chunks.push({ type, bytes: buffer.subarray(offset, end) });
    offset = end;
    if (seenEnd) break;
  }
  if (!header || !seenEnd || !seenData) fail('missing IHDR, IDAT, or IEND');
  return { header, chunks, idat: Buffer.concat(idats), layout: layout(header) };
}

function inflateChecked(compressed, expected) {
  let result;
  try {
    result = zlib.inflateSync(compressed, { maxOutputLength: expected.bytes, info: true });
  } catch (error) {
    fail(`invalid IDAT zlib stream (${error.message})`);
  }
  if (result.buffer.length !== expected.bytes) fail('scanline length does not match IHDR');
  if (result.engine.bytesWritten !== compressed.length) fail('trailing data in IDAT zlib stream');
  for (const pass of expected.rows) {
    for (let row = 0, offset = pass.offset; row < pass.height; row += 1, offset += pass.rowBytes + 1) {
      if (result.buffer[offset] > 4) fail('invalid scanline filter');
    }
  }
  return result.buffer;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : (pb <= pc ? b : c);
}

function unfilter(raw, width, height, channels) {
  const stride = width * channels;
  const pixels = Buffer.allocUnsafe(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rawOffset = y * (stride + 1);
    const rowOffset = y * stride;
    const filter = raw[rawOffset];
    for (let x = 0; x < stride; x += 1) {
      const i = rowOffset + x;
      const a = x >= channels ? pixels[i - channels] : 0;
      const b = y > 0 ? pixels[i - stride] : 0;
      const c = y > 0 && x >= channels ? pixels[i - stride - channels] : 0;
      let prediction = 0;
      if (filter === 1) prediction = a;
      else if (filter === 2) prediction = b;
      else if (filter === 3) prediction = (a + b) >>> 1;
      else if (filter === 4) prediction = paeth(a, b, c);
      pixels[i] = (raw[rawOffset + 1 + x] + prediction) & 255;
    }
  }
  return pixels;
}

function filterPixels(pixels, width, height, channels, method) {
  const stride = width * channels;
  const raw = Buffer.allocUnsafe((stride + 1) * height);
  const candidates = Array.from({ length: 5 }, () => Buffer.allocUnsafe(stride));
  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * stride;
    const scores = [0, 0, 0, 0, 0];
    for (let x = 0; x < stride; x += 1) {
      const i = rowOffset + x;
      const value = pixels[i];
      const a = x >= channels ? pixels[i - channels] : 0;
      const b = y > 0 ? pixels[i - stride] : 0;
      const c = y > 0 && x >= channels ? pixels[i - stride - channels] : 0;
      const predictors = [0, a, b, (a + b) >>> 1, paeth(a, b, c)];
      for (let filter = 0; filter < 5; filter += 1) {
        const residual = (value - predictors[filter]) & 255;
        candidates[filter][x] = residual;
        scores[filter] += residual < 128 ? residual : 256 - residual;
      }
    }
    let selected = method;
    if (method === 'adaptive') {
      selected = 0;
      for (let filter = 1; filter < 5; filter += 1) {
        if (scores[filter] < scores[selected]) selected = filter;
      }
    }
    const rawOffset = y * (stride + 1);
    raw[rawOffset] = selected;
    candidates[selected].copy(raw, rawOffset + 1);
  }
  return raw;
}

function replaceIdat(parsed, compressed) {
  const chunk = Buffer.allocUnsafe(compressed.length + 12);
  chunk.writeUInt32BE(compressed.length, 0);
  chunk.write('IDAT', 4, 'ascii');
  compressed.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk, 4, chunk.length - 4), chunk.length - 4);
  const parts = [SIGNATURE];
  let replaced = false;
  for (const original of parsed.chunks) {
    if (original.type !== 'IDAT') parts.push(original.bytes);
    else if (!replaced) {
      parts.push(chunk);
      replaced = true;
    }
  }
  return Buffer.concat(parts);
}

function verifyParsedEquivalent(original, candidate, originalRaw, candidateRaw) {
  const originalMetadata = original.chunks.filter((chunk) => chunk.type !== 'IDAT');
  const candidateMetadata = candidate.chunks.filter((chunk) => chunk.type !== 'IDAT');
  if (candidateMetadata.length !== originalMetadata.length
    || originalMetadata.some((chunk, index) => !chunk.bytes.equals(candidateMetadata[index].bytes))) {
    throw new Error('PNG equivalence check: non-IDAT metadata changed');
  }
  const { width, height, bitDepth, colorType, interlace } = original.header;
  const canRefilter = bitDepth === 8 && (colorType === 2 || colorType === 6) && interlace === 0;
  if (canRefilter) {
    const sourcePixels = unfilter(originalRaw, width, height, original.layout.channels);
    const candidatePixels = unfilter(candidateRaw, width, height, candidate.layout.channels);
    if (!sourcePixels.equals(candidatePixels)) throw new Error('PNG equivalence check: decoded pixels changed');
  } else if (!originalRaw.equals(candidateRaw)) {
    throw new Error('PNG equivalence check: unsupported-mode scanlines changed');
  }
  return { equivalent: true, verification: canRefilter ? 'decoded-pixels-and-metadata' : 'scanlines-and-metadata' };
}

/**
 * Verify an externally cached PNG before selecting it. Invalid input, changed
 * metadata, or changed image samples throw; no trust is placed in its filename.
 * The conservative fallback requires exact scanlines for unsupported layouts.
 */
function verifyPngEquivalent(originalBuffer, candidateBuffer) {
  const original = parsePng(originalBuffer);
  const candidate = parsePng(candidateBuffer);
  const originalRaw = inflateChecked(original.idat, original.layout);
  const candidateRaw = inflateChecked(candidate.idat, candidate.layout);
  return verifyParsedEquivalent(original, candidate, originalRaw, candidateRaw);
}

/**
 * Stable cache identity across IDAT splitting, zlib settings, and supported row
 * filters. Every non-IDAT byte participates, so distinct metadata cannot collide
 * merely because the images look alike. Unsupported modes use exact scanlines.
 */
function getPngContentKey(buffer) {
  const parsed = parsePng(buffer);
  const raw = inflateChecked(parsed.idat, parsed.layout);
  const { width, height, bitDepth, colorType, interlace } = parsed.header;
  const canRefilter = bitDepth === 8 && (colorType === 2 || colorType === 6) && interlace === 0;
  const content = canRefilter ? unfilter(raw, width, height, parsed.layout.channels) : raw;
  const hash = createHash('sha256');
  hash.update('mengshou/png-lossless/content-v1\0', 'utf8');
  hash.update(canRefilter ? 'pixels8\0' : 'scanlines\0', 'ascii');
  for (const chunk of parsed.chunks) if (chunk.type !== 'IDAT') hash.update(chunk.bytes);
  hash.update(content);
  return hash.digest('hex');
}

/**
 * Losslessly optimize a PNG without changing dimensions, mode, samples, or metadata.
 * Invalid/corrupt files throw. Unsupported pixel layouts retain their exact inflated
 * scanlines and only try zlib recompression. The input Buffer is never modified.
 */
function optimizePng(buffer) {
  const parsed = parsePng(buffer);
  const raw = inflateChecked(parsed.idat, parsed.layout);
  const { width, height, bitDepth, colorType, interlace } = parsed.header;
  const canRefilter = bitDepth === 8 && (colorType === 2 || colorType === 6) && interlace === 0;
  const pixels = canRefilter ? unfilter(raw, width, height, parsed.layout.channels) : null;
  let best = parsed.idat;
  let selected = 'original-idat';
  let attempts = 0;
  const strategies = [
    ['default', zlib.constants.Z_DEFAULT_STRATEGY],
    ['filtered', zlib.constants.Z_FILTERED],
    ['rle', zlib.constants.Z_RLE],
    ['huffman', zlib.constants.Z_HUFFMAN_ONLY],
    ['fixed', zlib.constants.Z_FIXED],
  ];
  function tryScanlines(scanlines, name) {
    for (const [strategyName, strategy] of strategies) {
      const candidate = zlib.deflateSync(scanlines, { level: 9, strategy, memLevel: 9 });
      attempts += 1;
      if (candidate.length < best.length) {
        best = candidate;
        selected = `${name}/${strategyName}`;
      }
    }
  }
  tryScanlines(raw, 'original-scanlines');
  if (canRefilter) {
    for (const [name, method] of [['adaptive', 'adaptive'], ['none', 0], ['paeth', 4]]) {
      const scanlines = filterPixels(pixels, width, height, parsed.layout.channels, method);
      if (!scanlines.equals(raw)) tryScanlines(scanlines, name);
    }
  }
  const proposed = replaceIdat(parsed, best);
  const output = proposed.length < buffer.length ? proposed : buffer;
  // Validate the bytes that will actually be shipped, not just the encoder input.
  const checked = parsePng(output);
  const verifiedRaw = inflateChecked(checked.idat, checked.layout);
  const verified = verifyParsedEquivalent(parsed, checked, raw, verifiedRaw);
  return {
    buffer: output,
    bytesSaved: buffer.length - output.length,
    originalBytes: buffer.length,
    optimizedBytes: output.length,
    width,
    height,
    bitDepth,
    colorType,
    interlace,
    strategy: output === buffer ? 'unchanged' : selected,
    verification: verified.verification,
    attempts,
  };
}

module.exports = { optimizePng, verifyPngEquivalent, getPngContentKey };
