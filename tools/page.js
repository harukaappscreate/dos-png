"use strict";
/* Page script for the dos.png PNG/HTML polyglot. This exact script text is
   embedded in the prVt chunk; on "take a photo" it rebuilds a new PNG from
   its own text (document.currentScript.textContent), swapping only the
   snapshot string and the picture. No fetch, no network: everything the
   page needs is in the two payload strings below. */
const PC_B85 = "__PC_B85__"; /* zlib(the PC, WebAssembly), base85 */
const STATE_B85 = "__STATE_B85__";   /* zlib(the whole machine at the moment of the picture, with its disk), base85 */
const HEAD_HTML = __HEAD_JSON__;     /* the HTML before this script, for rebuilds */
const FILE_BASE = "__FILE_BASE__";
const SELF_TEXT = (typeof document !== "undefined" && document.currentScript)
  ? document.currentScript.textContent : "";

/* ---------- base85 over HTML-safe printable ASCII ----------
   Alphabet: printable ASCII except  " ' < > \  (so it can sit in a JS string
   in an HTML script element with no escaping and can never form a tag or a
   comment opener). 4 bytes -> 5 chars (+25%, vs base64's +33%). */
const B85 = (() => { let s = "";
  for (let c = 33; c < 127 && s.length < 85; c++)
    if (c !== 34 && c !== 39 && c !== 60 && c !== 62 && c !== 92)
      s += String.fromCharCode(c);
  return s; })();
const B85_REV = (() => { const t = new Int16Array(128).fill(-1);
  for (let i = 0; i < 85; i++) t[B85.charCodeAt(i)] = i; return t; })();

function b85encode(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 4) {
    const n = Math.min(4, bytes.length - i);
    let v = 0;
    for (let j = 0; j < 4; j++) v = v * 256 + (j < n ? bytes[i + j] : 0);
    const chars = new Array(5);
    for (let j = 4; j >= 0; j--) { chars[j] = B85[v % 85]; v = Math.floor(v / 85); }
    out += chars.slice(0, n + 1).join("");
  }
  return out;
}
function b85decode(str) {
  const out = [];
  for (let i = 0; i < str.length; i += 5) {
    const n = Math.min(5, str.length - i);
    let v = 0;
    for (let j = 0; j < 5; j++)
      v = v * 85 + (j < n ? B85_REV[str.charCodeAt(i + j)] : 84);
    const b = [Math.floor(v / 16777216) % 256, Math.floor(v / 65536) % 256,
               Math.floor(v / 256) % 256, v % 256];
    for (let j = 0; j < n - 1; j++) out.push(b[j]);
  }
  return new Uint8Array(out);
}
/* ---------- inflate (RFC 1951), fallback for DecompressionStream ----------
   DecompressionStream('deflate') is Baseline since 2023 (Chrome/Edge 80+,
   Firefox 113+, Safari 16.4+), but older browsers and some file:// setups
   may lack it, so a self-written inflate is bundled and used on any failure.
   It only has to handle zlib streams we produced ourselves. */
const LEN_BASE = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
const LEN_EXTRA = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
const DIST_BASE = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
const DIST_EXTRA = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];

function inflateRaw(data, start) {
  let pos = start, bitBuf = 0, bitCnt = 0;
  const out = [];
  function bits(n) {
    while (bitCnt < n) { bitBuf |= data[pos++] << bitCnt; bitCnt += 8; }
    const v = bitBuf & ((1 << n) - 1); bitBuf >>= n; bitCnt -= n; return v;
  }
  function huffman(lengths) { /* canonical code: counts + symbols by code order */
    const counts = new Array(16).fill(0);
    for (const l of lengths) if (l) counts[l]++;
    const offs = new Array(16).fill(0);
    for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + counts[i - 1];
    const symbols = new Array(lengths.length);
    for (let s = 0; s < lengths.length; s++)
      if (lengths[s]) symbols[offs[lengths[s]]++] = s;
    return { counts, symbols };
  }
  function decode(h) {
    let code = 0, first = 0, index = 0;
    for (let len = 1; len < 16; len++) {
      code |= bits(1);
      const count = h.counts[len];
      if (code - first < count) return h.symbols[index + (code - first)];
      index += count; first = (first + count) << 1; code <<= 1;
    }
    throw new Error("inflate: bad code");
  }
  for (;;) {
    const last = bits(1), type = bits(2);
    if (type === 0) { /* stored */
      bitBuf = 0; bitCnt = 0;
      const len = data[pos] | (data[pos + 1] << 8); pos += 4; /* skip LEN+NLEN */
      for (let i = 0; i < len; i++) out.push(data[pos++]);
    } else {
      let lit, dist;
      if (type === 1) { /* fixed */
        const ll = new Array(288), dd = new Array(32).fill(5);
        for (let i = 0; i < 288; i++) ll[i] = i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8;
        lit = huffman(ll); dist = huffman(dd);
      } else if (type === 2) { /* dynamic */
        const hlit = bits(5) + 257, hdist = bits(5) + 1, hclen = bits(4) + 4;
        const order = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
        const cl = new Array(19).fill(0);
        for (let i = 0; i < hclen; i++) cl[order[i]] = bits(3);
        const ch = huffman(cl);
        const lengths = new Array(hlit + hdist).fill(0);
        for (let i = 0; i < lengths.length;) {
          const sym = decode(ch);
          if (sym < 16) lengths[i++] = sym;
          else if (sym === 16) { const r = 3 + bits(2), v = lengths[i - 1];
            for (let j = 0; j < r; j++) lengths[i++] = v; }
          else if (sym === 17) { const r = 3 + bits(3); i += r; }
          else { const r = 11 + bits(7); i += r; }
        }
        lit = huffman(lengths.slice(0, hlit));
        dist = huffman(lengths.slice(hlit));
      } else throw new Error("inflate: bad block type");
      for (;;) {
        const sym = decode(lit);
        if (sym < 256) out.push(sym);
        else if (sym === 256) break;
        else {
          const li = sym - 257;
          const len = LEN_BASE[li] + bits(LEN_EXTRA[li]);
          const dsym = decode(dist);
          const d = DIST_BASE[dsym] + bits(DIST_EXTRA[dsym]);
          let from = out.length - d;
          for (let i = 0; i < len; i++) out.push(out[from++]);
        }
      }
    }
    if (last) break;
  }
  return new Uint8Array(out);
}
function inflateZlib(data) { /* zlib wrapper: 2-byte header, adler32 trailer */
  if (data.length < 2 || ((data[0] << 8) + data[1]) % 31 !== 0)
    throw new Error("not a zlib stream");
  if (data[1] & 0x20) throw new Error("zlib preset dictionary not supported");
  return inflateRaw(data, 2);
}
function zlibStored(data) { /* valid zlib stream with stored blocks (no compression) */
  const parts = [new Uint8Array([0x78, 0x01])];
  let off = 0;
  do {
    const n = Math.min(65535, data.length - off);
    const head = new Uint8Array(5);
    head[0] = (off + n >= data.length) ? 1 : 0;
    head[1] = n & 255; head[2] = n >> 8;
    head[3] = (~n) & 255; head[4] = (~n >> 8) & 255;
    parts.push(head, data.subarray(off, off + n));
    off += n;
  } while (off < data.length);
  let a = 1, b = 0;
  for (let i = 0; i < data.length; i++) { a = (a + data[i]) % 65521; b = (b + a) % 65521; }
  const adler = (b << 16) | a;
  parts.push(new Uint8Array([(adler >>> 24) & 255, (adler >>> 16) & 255,
                             (adler >>> 8) & 255, adler & 255]));
  return concatBytes(parts);
}
function concatBytes(parts) {
  let total = 0; for (const p of parts) total += p.length;
  const out = new Uint8Array(total); let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}
async function pipeThrough(transform, bytes) {
  const writer = transform.writable.getWriter();
  writer.write(bytes); writer.close();
  const reader = transform.readable.getReader();
  const chunks = [];
  for (;;) { const { done, value } = await reader.read();
    if (done) break; chunks.push(value); }
  return concatBytes(chunks);
}
async function unzlib(bytes) {
  if (typeof DecompressionStream !== "undefined") {
    try { return await pipeThrough(new DecompressionStream("deflate"), bytes); }
    catch (e) { /* fall through to bundled inflate */ }
  }
  return inflateZlib(bytes);
}
/* Self-written deflate (fixed Huffman, greedy LZ77) for browsers without
   CompressionStream, so a photo taken there is not stored uncompressed.
   Only used as a fallback; native compression is preferred when present. */
function deflateFixed(data) {
  const out = [];
  let bitBuf = 0, bitCnt = 0;
  function bits(value, n) { /* LSB-first fields */
    bitBuf |= value << bitCnt; bitCnt += n;
    while (bitCnt >= 8) { out.push(bitBuf & 255); bitBuf >>= 8; bitCnt -= 8; }
  }
  function huff(code, n) { /* Huffman codes are written MSB-first */
    let rev = 0;
    for (let i = 0; i < n; i++) rev = (rev << 1) | ((code >> i) & 1);
    bits(rev, n);
  }
  function lit(sym) {
    if (sym < 144) huff(0x30 + sym, 8);
    else if (sym < 256) huff(0x190 + sym - 144, 9);
    else if (sym < 280) huff(sym - 256, 7);
    else huff(0xC0 + sym - 280, 8);
  }
  bits(1, 1); bits(1, 2); /* final block, fixed Huffman */
  const head = new Int32Array(1 << 15).fill(-1);
  const prev = new Int32Array(data.length).fill(-1);
  const hash = i => ((data[i] << 10) ^ (data[i + 1] << 5) ^ data[i + 2]) & 32767;
  let i = 0;
  while (i < data.length) {
    let bestLen = 0, bestDist = 0;
    if (i + 2 < data.length) {
      let cand = head[hash(i)];
      for (let tries = 0; cand >= 0 && i - cand <= 32768 && tries < 8; tries++) {
        let len = 0;
        while (len < 258 && i + len < data.length &&
               data[cand + len] === data[i + len]) len++;
        if (len > bestLen) { bestLen = len; bestDist = i - cand; if (len >= 258) break; }
        cand = prev[cand];
      }
    }
    if (bestLen >= 3) {
      let li = LEN_BASE.length - 1;
      while (LEN_BASE[li] > bestLen) li--;
      lit(257 + li);
      if (LEN_EXTRA[li]) bits(bestLen - LEN_BASE[li], LEN_EXTRA[li]);
      let di = DIST_BASE.length - 1;
      while (DIST_BASE[di] > bestDist) di--;
      huff(di, 5);
      if (DIST_EXTRA[di]) bits(bestDist - DIST_BASE[di], DIST_EXTRA[di]);
      for (let j = 0; j < bestLen; j++) {
        if (i + j + 2 < data.length) {
          const h = hash(i + j); prev[i + j] = head[h]; head[h] = i + j;
        }
      }
      i += bestLen;
    } else {
      lit(data[i]);
      if (i + 2 < data.length) { const h = hash(i); prev[i] = head[h]; head[h] = i; }
      i++;
    }
  }
  lit(256);
  if (bitCnt > 0) out.push(bitBuf & 255);
  return new Uint8Array(out);
}
function zlibDeflateFixed(data) {
  const body = deflateFixed(data);
  let a = 1, b = 0;
  for (let i = 0; i < data.length; i++) { a = (a + data[i]) % 65521; b = (b + a) % 65521; }
  const adler = (b << 16) | a;
  return concatBytes([new Uint8Array([0x78, 0x9C]), body,
    new Uint8Array([(adler >>> 24) & 255, (adler >>> 16) & 255,
                    (adler >>> 8) & 255, adler & 255])]);
}
async function zlibCompress(bytes) {
  if (typeof CompressionStream !== "undefined") {
    try { return await pipeThrough(new CompressionStream("deflate"), bytes); }
    catch (e) { /* fall through to bundled deflate */ }
  }
  const fixed = zlibDeflateFixed(bytes);
  const stored = zlibStored(bytes);
  return fixed.length < stored.length ? fixed : stored;
}
/* ---------- PNG writing (from rendered RGBA, never from canvas) ---------- */
const CRC_TABLE = (() => { const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0; }
  return t; })();
function crc32(bytes, crc) {
  let c = (crc === undefined ? 0xFFFFFFFF : crc ^ 0xFFFFFFFF) >>> 0;
  for (let i = 0; i < bytes.length; i++)
    c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function pngChunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
function filterScanlines(rgba, w, h) { /* RGBA8, per-row filter choice */
  const stride = w * 4, out = new Uint8Array(h * (stride + 1));
  const cand = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const row = rgba.subarray(y * stride, (y + 1) * stride);
    const prev = y ? rgba.subarray((y - 1) * stride, y * stride) : null;
    let bestType = 0, bestScore = Infinity, best = null;
    for (let type = 0; type < 5; type++) {
      let score = 0;
      for (let i = 0; i < stride; i++) {
        const a = i >= 4 ? row[i - 4] : 0, b = prev ? prev[i] : 0,
              c = (prev && i >= 4) ? prev[i - 4] : 0;
        let pred = 0;
        if (type === 1) pred = a;
        else if (type === 2) pred = b;
        else if (type === 3) pred = (a + b) >> 1;
        else if (type === 4) {
          const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b),
                pc = Math.abs(p - c);
          pred = (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
        }
        const v = (row[i] - pred) & 255;
        cand[i] = v;
        score += v < 128 ? v : 256 - v;
        if (score >= bestScore) break;
      }
      if (score < bestScore) {
        bestScore = score; bestType = type; best = Uint8Array.from(cand);
        if (score === 0) break;
      }
    }
    out[y * (stride + 1)] = bestType;
    out.set(best, y * (stride + 1) + 1);
  }
  return out;
}
/* Assemble the polyglot. Layout:
     PNG signature, IHDR, prVt(HTML), IDAT..., IEND
   The HTML ends with an unterminated comment opener, so every PNG byte after
   the prVt data (its CRC, IDAT, IEND) sits inside that HTML comment and never
   renders as text. That only holds if the trailing bytes contain no comment
   terminator ("-->" or "--!>"); IDAT is split into more chunks to break any
   such sequence inside the compressed data, and padding spaces before the
   comment opener change the prVt CRC if a terminator would span a boundary. */
function assemblePng(htmlText, rgba, w, h, idatZlib) {
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w); dv.setUint32(4, h);
  ihdr[8] = 8; ihdr[9] = 6; /* 8-bit RGBA; compression/filter/interlace 0 */
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  let parts = [];
  for (let i = 0; i < idatZlib.length; i += 65536)
    parts.push(idatZlib.subarray(i, i + 65536));
  if (!parts.length) parts = [new Uint8Array(0)];
  for (let attempt = 0; attempt < 200; attempt++) {
    const pad = attempt < 16 ? attempt : 16;
    const html = utf8Encode(htmlText + " ".repeat(pad) + "<" + "!--\n");
    const head = concatBytes([sig, pngChunk("IHDR", ihdr), pngChunk("prVt", html)]);
    const chunks = [], regions = [];
    let offset = head.length;
    for (let i = 0; i < parts.length; i++) {
      const ch = pngChunk("IDAT", parts[i]);
      regions.push({ start: offset + 8, end: offset + 8 + parts[i].length, part: i });
      chunks.push(ch); offset += ch.length;
    }
    const bytes = concatBytes([head].concat(chunks, [pngChunk("IEND", new Uint8Array(0))]));
    /* search only the bytes that land inside the HTML comment */
    const commentStart = head.length - 4; /* prVt CRC is the first commented byte */
    let bad = -1;
    for (let i = commentStart; i + 2 < bytes.length; i++) {
      if (bytes[i] === 45 && bytes[i + 1] === 45 &&
          (bytes[i + 2] === 62 || (bytes[i + 2] === 33 && bytes[i + 3] === 62))) {
        bad = i; break;
      }
    }
    if (bad < 0) return bytes;
    const region = regions.find(r => bad >= r.start && bad + 1 < r.end);
    if (region) { /* split this IDAT part between the two dashes */
      const at = bad - region.start + 1, part = parts[region.part];
      parts.splice(region.part, 1, part.subarray(0, at), part.subarray(at));
    } else if (attempt >= 16) {
      /* terminator spans a chunk boundary: re-split the first part to change
         chunk CRCs (padding alone only changes the prVt CRC) */
      const part = parts[0];
      if (part.length > 1)
        parts.splice(0, 1, part.subarray(0, 1), part.subarray(1));
    }
    /* otherwise the next attempt's extra padding space changes the prVt CRC */
  }
  throw new Error("could not hide PNG tail in HTML comment");
}
async function buildPngBytes(rgba, w, h, stateBytes, selfText, headHtml) {
  const stateB85 = stateBytes && stateBytes.length
    ? b85encode(await zlibCompress(stateBytes)) : "";
  /* replacer function, not a string: base85 contains "$" sequences that
     String.replace would otherwise interpret ($', $&, ...) */
  const script = (selfText || SELF_TEXT).replace(
    /const STATE_B85 = "[^"]*";/, () => 'const STATE_B85 = "' + stateB85 + '";');
  const html = (headHtml || HEAD_HTML) + "<scr" + "ipt>" + script + "</scr" + "ipt>";
  const idatZlib = await zlibCompress(filterScanlines(rgba, w, h));
  return assemblePng(html, rgba, w, h, idatZlib);
}

/* ---------- UTF-8 encoding (no TextEncoder dependency) ---------- */
function utf8Encode(str) {
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let cp = str.charCodeAt(i);
    if (cp >= 0xD800 && cp <= 0xDBFF && i + 1 < str.length) {
      const lo = str.charCodeAt(i + 1);
      if (lo >= 0xDC00 && lo <= 0xDFFF) {
        cp = 0x10000 + ((cp - 0xD800) << 10) + (lo - 0xDC00); i++;
      }
    }
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xC0 | (cp >> 6), 0x80 | (cp & 63));
    else if (cp < 0x10000)
      out.push(0xE0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    else out.push(0xF0 | (cp >> 18), 0x80 | ((cp >> 12) & 63),
                  0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
  }
  return new Uint8Array(out);
}

/* ---------- keyboard: KeyboardEvent.code -> PC set-1 scancodes ----------
   A value is a make code, [0xE0, code] for extended keys, or {m, b} for
   the few keys whose make/break sequences are not just code / code|0x80. */
const KEYMAP = {
  Escape:0x01, Digit1:0x02, Digit2:0x03, Digit3:0x04, Digit4:0x05,
  Digit5:0x06, Digit6:0x07, Digit7:0x08, Digit8:0x09, Digit9:0x0A,
  Digit0:0x0B, Minus:0x0C, Equal:0x0D, Backspace:0x0E, Tab:0x0F,
  KeyQ:0x10, KeyW:0x11, KeyE:0x12, KeyR:0x13, KeyT:0x14, KeyY:0x15,
  KeyU:0x16, KeyI:0x17, KeyO:0x18, KeyP:0x19, BracketLeft:0x1A,
  BracketRight:0x1B, Enter:0x1C, ControlLeft:0x1D,
  KeyA:0x1E, KeyS:0x1F, KeyD:0x20, KeyF:0x21, KeyG:0x22, KeyH:0x23,
  KeyJ:0x24, KeyK:0x25, KeyL:0x26, Semicolon:0x27, Quote:0x28,
  Backquote:0x29, ShiftLeft:0x2A, Backslash:0x2B,
  KeyZ:0x2C, KeyX:0x2D, KeyC:0x2E, KeyV:0x2F, KeyB:0x30, KeyN:0x31,
  KeyM:0x32, Comma:0x33, Period:0x34, Slash:0x35, ShiftRight:0x36,
  NumpadMultiply:0x37, AltLeft:0x38, Space:0x39, CapsLock:0x3A,
  F1:0x3B, F2:0x3C, F3:0x3D, F4:0x3E, F5:0x3F, F6:0x40, F7:0x41,
  F8:0x42, F9:0x43, F10:0x44, NumLock:0x45, ScrollLock:0x46,
  Numpad7:0x47, Numpad8:0x48, Numpad9:0x49, NumpadSubtract:0x4A,
  Numpad4:0x4B, Numpad5:0x4C, Numpad6:0x4D, NumpadAdd:0x4E,
  Numpad1:0x4F, Numpad2:0x50, Numpad3:0x51, Numpad0:0x52,
  NumpadDecimal:0x53, IntlBackslash:0x56, F11:0x57, F12:0x58,
  ControlRight:[0xE0,0x1D], AltRight:[0xE0,0x38], NumpadEnter:[0xE0,0x1C],
  NumpadDivide:[0xE0,0x35], Home:[0xE0,0x47], ArrowUp:[0xE0,0x48],
  PageUp:[0xE0,0x49], ArrowLeft:[0xE0,0x4B], ArrowRight:[0xE0,0x4D],
  End:[0xE0,0x4F], ArrowDown:[0xE0,0x50], PageDown:[0xE0,0x51],
  Insert:[0xE0,0x52], Delete:[0xE0,0x53],
  MetaLeft:[0xE0,0x5B], MetaRight:[0xE0,0x5C], ContextMenu:[0xE0,0x5D],
  PrintScreen:{ m:[0xE0,0x2A,0xE0,0x37], b:[0xE0,0xB7,0xE0,0xAA] },
  Pause:{ m:[0xE1,0x1D,0x45], b:[0xE1,0x9D,0xC5] }
};
function keyBytes(code, down) { /* scancode bytes for one key event, or null */
  const v = KEYMAP[code];
  if (v === undefined) return null;
  if (typeof v === "number") return [down ? v : v | 0x80];
  if (Array.isArray(v)) return down ? v.slice() : [v[0], v[1] | 0x80];
  return (down ? v.m : v.b).slice();
}
/* ASCII character -> one queued key press (array of scancode bytes:
   make(s) then break(s), with Shift wrapped around shifted characters).
   Returns null for characters the DOS screen cannot show. */
const CHAR_KEYS = (() => {
  const map = {};
  const rows = ["1234567890", "qwertyuiop", "asdfghjkl", "zxcvbnm"];
  const rowBase = [0x02, 0x10, 0x1E, 0x2C];
  rows.forEach((rowStr, r) => {
    for (let i = 0; i < rowStr.length; i++) {
      map[rowStr[i].toUpperCase()] = [rowBase[r] + i, true];
      map[rowStr[i]] = [rowBase[r] + i, false]; /* second, as the capital of 1 is 1 */
    }
  });
  const punct = { "-":[0x0C,false], "_":[0x0C,true], "=":[0x0D,false],
    "+":[0x0D,true], "[":[0x1A,false], "{":[0x1A,true], "]":[0x1B,false],
    "}":[0x1B,true], ";":[0x27,false], ":":[0x27,true], "'":[0x28,false],
    '"':[0x28,true], "`":[0x29,false], "~":[0x29,true], "\\":[0x2B,false],
    "|":[0x2B,true], ",":[0x33,false], "<":[0x33,true], ".":[0x34,false],
    ">":[0x34,true], "/":[0x35,false], "?":[0x35,true], " ":[0x39,false] };
  for (const k in punct) map[k] = punct[k];
  const shiftedDigits = "!@#$%^&*()";
  for (let i = 0; i < 10; i++) map[shiftedDigits[i]] = [0x02 + i, true];
  map["\n"] = [0x1C, false]; map["\r"] = [0x1C, false];
  map["\t"] = [0x0F, false]; map["\b"] = [0x0E, false];
  map["\x1b"] = [0x01, false];
  return map;
})();
function charToKeyEvent(ch) {
  const e = CHAR_KEYS[ch];
  if (!e) return null;
  const [code, shift] = e;
  return shift ? [0x2A, code, code | 0x80, 0xAA] : [code, code | 0x80];
}
/* Text -> {events, skipped}: one event per character, non-ASCII counted. */
function textToKeyEvents(text) {
  const events = [];
  let skipped = 0;
  for (const ch of text) {
    const ev = charToKeyEvent(ch);
    if (ev) events.push(ev); else skipped++;
  }
  return { events, skipped };
}
const QUICK_KEYS = {
  enter:[0x1C,0x9C], esc:[0x01,0x81], ctrlc:[0x1D,0x2E,0xAE,0x9D],
  f6:[0x40,0xC0], backspace:[0x0E,0x8E], tab:[0x0F,0x8F]
};

/* What the browser says about a key -> bytes from the keyboard of the PC.
   A letter or sign goes by what it is, not by the place of its key: DOS has
   the American keyboard, the reader may have another one. Everything else,
   and all keys together with Ctrl or Alt, goes by its place. */
function keyDown(e) {
  if (e.metaKey || /^(Shift|CapsLock|Meta)/.test(e.code)) return null; /* Cmd belongs to the browser */
  const plain = !e.altKey && !e.ctrlKey || e.getModifierState?.("AltGraph");
  if (plain && e.key.length === 1 && CHAR_KEYS[e.key]) return { bytes: charToKeyEvent(e.key), held: false };
  const make = keyBytes(e.code, true);
  if (!make) return null;
  return { bytes: e.shiftKey ? [0x2A, ...make, 0xAA] : make, held: true };
}

/* ---------- the PC ---------- */
let pc = null;            /* functions of the WebAssembly module (emu_*) */
let atStart = null;       /* the machine at the moment of the picture */

const memory = () => new Uint8Array(pc.memory.buffer);
function restore(bytes) {
  const at = pc.emu_alloc(bytes.length);
  memory().set(bytes, at);
  const code = pc.emu_restore(at, bytes.length);
  pc.emu_free(at, bytes.length);
  if (code) throw new Error("the saved moment cannot be read (" + code + ")");
}
function snapshot() {
  const n = pc.emu_snapshot(), at = pc.emu_bytes();
  return memory().slice(at, at + n);
}
/* The screen as dots. It comes from the PC itself, not from the canvas, so
   that a photo works in a page opened as a file, too. */
function screen(cursor) {
  const size = pc.emu_screen(cursor ? 1 : 0), w = size & 0xffff, h = size >>> 16, at = pc.emu_bytes();
  return { w, h, rgba: new Uint8ClampedArray(memory().slice(at, at + w * h * 4).buffer) };
}
async function start() {
  const [code, state] = await Promise.all([PC_B85, STATE_B85].map(t => unzlib(b85decode(t))));
  pc = (await WebAssembly.instantiate(code, {})).instance.exports;
  restore(atStart = state);
}
async function takePhoto() { /* the picture and the machine of the same moment, with the cursor on */
  const { w, h, rgba } = screen(true), state = snapshot();
  return buildPngBytes(rgba, w, h, state);
}

/* ---------- the page (left out in tests, where there is none) ---------- */
function initUi() {
  const $ = id => document.getElementById(id), cv = $("cv"), txt = $("txt"), ctx = cv.getContext("2d");
  /* No connections to anywhere. The browser takes this rule from the head of
     a page only, and what stands above is in the body: the first bytes of
     the PNG come before it. */
  const rule = document.createElement("meta");
  rule.httpEquiv = "Content-Security-Policy";
  rule.content = "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; " +
    "img-src data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'";
  document.head.append(rule);
  /* The first bytes of the PNG stand on the page as strange letters */
  for (const node of [...document.body.childNodes]) if (node.nodeType === 3) node.remove();

  let ready = false, playing = false, last = 0, speed = 8000;
  const queue = [];       /* keys that wait: arrays of bytes */
  const held = new Set(); /* keys that are down */
  const say = (en, ja) => { $("msg").textContent = en + " / " + ja; };

  function draw(cursor) {
    const { w, h, rgba } = screen(cursor);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    ctx.putImageData(new ImageData(rgba, w, h), 0, 0);
  }
  function release() {
    for (const code of held) queue.push(keyBytes(code, false));
    held.clear();
  }

  /* The clock of the PC follows the clock on the wall. The PC gets as many
     instructions as this computer can do in half of the time, up to 33
     million in a second. */
  function frame(now) {
    if (!playing) return;
    requestAnimationFrame(frame);
    const passed = Math.min(100, now - last || 16);
    last = now;
    for (let i = 0; i < 2 && queue.length; i++) for (const b of queue.shift()) pc.emu_key(b); /* DOS keeps only 15 keys that wait */
    const slices = Math.max(2, Math.round(Math.min(33000 * passed, speed * passed * 0.5) / 8192)), begin = performance.now();
    pc.emu_run_timed(slices, Math.round(passed * 1000));
    speed += (slices * 8192 / Math.max(0.1, performance.now() - begin) - speed) * 0.1;
    draw(now % 1000 < 500);
  }
  function play(on) {
    if (!ready) return;
    if (on && !playing) { last = 0; requestAnimationFrame(frame); }
    playing = on;
    $("btnPlay").textContent = on ? "⏸ Pause / 一時停止" : "▶ Play / 再生";
    if (on) return say("DOS is running. Type on the keyboard, or use the text box below.", "DOS が動いています。キーボードで打つか、下の入力欄を使ってください。");
    release();
    draw(true);
    say("Paused. Click the picture to continue.", "一時停止中。絵をクリックすると続きから動きます。");
  }
  const press = (id, action) => $(id).addEventListener("click", e => { e.currentTarget.blur(); if (ready) action(); });

  cv.addEventListener("pointerdown", () => { cv.dataset.typing = document.activeElement === txt ? "1" : ""; });
  cv.addEventListener("click", () => { txt.blur(); play(!playing || Boolean(cv.dataset.typing)); }); /* out of the text box, back to DOS */
  press("btnPlay", () => play(!playing));
  press("btnPhoto", async () => {
    say("Making your photo…", "写真を作っています…");
    try {
      const png = await takePhoto(), d = new Date(), two = n => String(n).padStart(2, "0");
      const name = FILE_BASE + "-photo-" + d.getFullYear() + two(d.getMonth() + 1) + two(d.getDate()) + "-" +
        two(d.getHours()) + two(d.getMinutes()) + two(d.getSeconds()) + ".png";
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([png], { type: "image/png" }));
      a.download = name;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      say("Saved " + name + ". Rename it to .html to continue from there.", name + " を保存しました。.html に変えると続きから動きます。");
    } catch (err) { say("The photo failed: " + err.message, "写真に失敗しました"); }
  });
  press("btnReset", () => {
    restore(atStart);
    queue.length = 0; held.clear();
    draw(true);
    say("Back to the moment of this picture.", "この絵の瞬間に戻りました。");
  });

  function send() {
    const { events, skipped } = textToKeyEvents(txt.value);
    queue.push(...events, QUICK_KEYS.enter);
    txt.value = "";
    play(true);
    if (skipped) say(skipped + " letter(s) left out: DOS knows no Japanese.", skipped + " 文字を飛ばしました。日本語は DOS で打てません。");
  }
  press("btnSend", send);
  txt.addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); if (ready) send(); } });
  for (const b of document.querySelectorAll("button[data-quick]")) b.addEventListener("click", () => {
    b.blur();
    if (ready) { queue.push(QUICK_KEYS[b.dataset.quick]); play(true); }
  });

  window.addEventListener("keydown", e => {
    if (e.target === txt || !playing) return; /* before the start, keys belong to the page */
    const key = keyDown(e);
    if (!key) return;
    e.preventDefault(); /* a key that is held down comes again and again from here, as from a real keyboard */
    if (key.held) held.add(e.code);
    queue.push(key.bytes);
  });
  window.addEventListener("keyup", e => { if (held.delete(e.code)) queue.push(keyBytes(e.code, false)); });
  window.addEventListener("blur", release);

  start().then(() => {
    ready = true;
    draw(true); /* the same picture as the PNG */
    say("Click the picture, and DOS goes on from this moment.", "絵をクリックすると、この瞬間の続きから DOS が動きます。");
  }).catch(e => say("This did not work: " + e.message, "動きませんでした"));
}
if (typeof document !== "undefined") initUi();

/* For tests/, which run this script without a page */
globalThis.__dospng = { b85encode, b85decode, inflateZlib, unzlib, zlibStored, zlibDeflateFixed, zlibCompress, crc32, filterScanlines,
  assemblePng, buildPngBytes, keyDown, textToKeyEvents, QUICK_KEYS, PC_B85, STATE_B85, HEAD_HTML, SELF_TEXT, FILE_BASE,
  start, restore, snapshot, screen, pc: () => pc };
