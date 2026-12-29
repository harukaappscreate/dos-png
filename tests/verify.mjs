#!/usr/bin/env node
/* Checks pictures with nothing but what is in them: the PC, the moment and the script come out of the PNG.

   node tests/verify.mjs dos.png letter.png any-photo.png    the picture is the screen of the PC at that moment
   node tests/verify.mjs --all                               that, the letter, three photos in a row, the keyboard
   node tests/verify.mjs --minute                            a minute of the PC, some minutes of waiting

   Exit code 0 only if everything is right. */
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { createHash } from "node:crypto";
import vm from "node:vm";

let wrong = 0;
const same = (a, b) => Buffer.from(a.buffer, a.byteOffset, a.length).equals(Buffer.from(b.buffer, b.byteOffset, b.length));
const sum = (b) => createHash("sha256").update(b).digest("hex");
function check(what, ok, more = "") { console.log(`  ${ok ? "ok  " : "WRONG"} ${what}${more ? ": " + more : ""}`); if (!ok) wrong++; }

/* ---------- the PNG, with a reader that is not the one of the page ---------- */
const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b) => { let c = ~0; for (const v of b) c = TABLE[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0; };
function readPng(file) {
  const chunks = [];
  if (file.subarray(1, 4).toString() !== "PNG") throw new Error("not a PNG");
  for (let at = 8; at < file.length;) {
    const n = file.readUInt32BE(at), end = at + 8 + n;
    if (end + 4 > file.length || crc(file.subarray(at + 4, end)) !== file.readUInt32BE(end)) throw new Error("a damaged chunk");
    chunks.push([file.toString("latin1", at + 4, at + 8), file.subarray(at + 8, end)]);
    at = end + 4;
  }
  const order = chunks.map((c) => c[0]).join(" "), head = chunks[0][1], w = head.readUInt32BE(0), h = head.readUInt32BE(4), line = w * 4;
  if (!/^IHDR prVt( IDAT)+ IEND$/.test(order)) throw new Error("chunks: " + order);
  const raw = inflateSync(Buffer.concat(chunks.filter((c) => c[0] === "IDAT").map((c) => c[1]))), dots = Buffer.alloc(line * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < line; x++) {
    const o = y * line + x, a = x > 3 ? dots[o - 4] : 0, b = y ? dots[o - line] : 0, c = y && x > 3 ? dots[o - line - 4] : 0;
    const [da, db, dc] = [b - c, a - c, a + b - 2 * c].map(Math.abs), near = da <= db && da <= dc ? a : db <= dc ? b : c;
    dots[o] = raw[y * (line + 1) + 1 + x] + [0, a, b, a + b >> 1, near][raw[y * (line + 1)]];
  }
  const html = chunks[1][1].toString("utf8"), from = html.indexOf("<script>") + 8;
  return { w, h, dots, script: html.slice(from, html.lastIndexOf("</script>")) };
}

/* ---------- the page without a browser, and the PC in it ---------- */
async function open(file) {
  const png = readPng(file), box = vm.createContext({ TextEncoder, TextDecoder, Blob, DecompressionStream, CompressionStream, Response, WebAssembly, performance });
  vm.runInContext(png.script, box);
  const page = box.__dospng;
  await page.start();
  return { png, page, pc: page.pc() };
}
function lines({ pc }) {
  const at = pc.emu_alloc(4000), cursor = pc.emu_text(at), m = new Uint8Array(pc.memory.buffer, at, 4000);
  const out = Array.from({ length: 25 }, (_, y) => String.fromCharCode(...Array.from({ length: 80 }, (_, x) => m[(y * 80 + x) * 2] || 32)).trimEnd());
  pc.emu_free(at, 4000);
  return Object.assign(out, { cursor });
}
const text = (one) => lines(one).filter(Boolean).join("\n");
const run = (one, chunks) => { for (let i = 0; i < chunks; i++) one.pc.emu_run(8192); };
function press(one, keys) { for (const k of keys) { for (const b of k) one.pc.emu_key(b); run(one, 8); } }
function type(one, words) { press(one, one.page.textToKeyEvents(words).events); }
function command(one, words) { /* types it and waits until DOS is ready again */
  type(one, words + "\n");
  for (let i = 0; i < 400; i++) { run(one, 50); if (/(^|\n)C:\\>$/.test(text(one))) return text(one); }
  throw new Error("DOS did not come back after " + words);
}
async function photo(one) {
  const { w, h, rgba } = one.page.screen(true);
  return Buffer.from(await one.page.buildPngBytes(rgba, w, h, one.page.snapshot(), one.png.script));
}
async function picture(file, name) {
  const one = await open(file), { w, h, rgba } = one.page.screen(true);
  console.log(`${name}: ${file.length} bytes, SHA-256 ${sum(file)}`);
  check("the picture is the screen of the PC", w === one.png.w && h === one.png.h && same(rgba, one.png.dots), `${w} x ${h}`);
  check("saved again, the moment has the same bytes", same(one.page.snapshot(), await one.page.unzlib(one.page.b85decode(one.page.STATE_B85))));
  for (const l of lines(one)) if (l) console.log("       | " + l);
  return one;
}

/* ---------- more ---------- */
const F6 = [0x40, 0xc0];
function letter(one, name, line) {
  type(one, `COPY CON ${name}\n`); run(one, 200);
  type(one, line + "\n"); press(one, [F6]);
  return command(one, "");
}
async function minute() {
  console.log("a minute of the PC: straight on, and saved and restored in the middle");
  const dos = readFileSync("dos.png"), ends = [];
  for (const stop of [false, true]) {
    let a = await open(dos);
    const words = { 1000: "DIR\n", 60000: "VER\n", 120000: "ECHO ONE MINUTE\n", 180000: "TIME\n\n", 220000: "CLS\n", 230000: "ECHO DONE\n" };
    for (let i = 0; i < 241936; i++) {
      if (stop && i === 120500) { const s = a.page.snapshot(); a = await open(dos); a.page.restore(s); }
      if (words[i]) for (const k of a.page.textToKeyEvents(words[i]).events) for (const b of k) a.pc.emu_key(b);
      a.pc.emu_run(8192);
    }
    ends.push([a.page.snapshot(), text(a)]);
  }
  check("both end with the same bytes", same(ends[0][0], ends[1][0]), `${ends[0][0].length} bytes, SHA-256 ${sum(ends[0][0])}`);
  check("and with DONE on the screen", /\nDONE\nC:\\>$/.test(ends[0][1]));

}
async function all() {
  const dos = readFileSync("dos.png");
  await picture(dos, "dos.png");
  const sample = await picture(readFileSync("letter.png"), "letter.png");
  check("Enter shows the letter", command(sample, "").includes("\nHELLO FROM INSIDE A PNG."));

  console.log("three photos, each from the one before");
  let one = await open(dos);
  letter(one, "LETTER.TXT", "LINE 1");
  for (let i = 1; i < 4; i++) {
    if (i > 1) { letter(one, "MORE.TXT", "LINE " + i); command(one, "COPY LETTER.TXT+MORE.TXT ALL.TXT"); command(one, "DEL LETTER.TXT"); command(one, "REN ALL.TXT LETTER.TXT"); }
    one = await picture(await photo(one), "photo " + i);
  }
  check("the letter has all three lines", /LINE 1\nLINE 2\nLINE 3/.test(command(one, "TYPE LETTER.TXT")));

  console.log("the keyboard");
  one = await open(dos);
  const key = (code, k, more = {}) => one.page.keyDown({ code, key: k, ...more })?.bytes;
  const shown = (...keys) => { press(one, keys); return text(one).split("\n").pop().slice(4); };
  check("an American keyboard", shown(key("Quote", '"', { shiftKey: true }), key("Digit2", "2"), key("Semicolon", ":", { shiftKey: true })) === '"2:');
  check("a Japanese one, where signs have other places", shown(key("Quote", ":"), key("Digit2", '"', { shiftKey: true }), key("IntlRo", "_", { shiftKey: true }), key("Quote", "*", { shiftKey: true })) === '"2::"_*');
  check("Backspace, held down", shown(...Array(5).fill([0x0e]), [0x8e]) === '"2');
  check("Caps Lock and Shift do not count twice", shown(key("KeyA", "A"), key("KeyB", "b", { shiftKey: true })) === '"2Ab');
  check("Cmd stays with the browser", key("KeyR", "r", { metaKey: true }) === undefined);
  press(one, [[...key("ControlLeft", "Control", { ctrlKey: true }), ...key("KeyC", "c", { ctrlKey: true }), 0xae, 0x9d]]); run(one, 200);
  check("Ctrl+C gives a new line", text(one).endsWith('"2Ab^C\nC:\\>'));
}

export { open, press, type, text, run, lines, command };
const files = process.argv.slice(2);
if (files[0] === "--all") { process.chdir(new URL("..", import.meta.url).pathname); await all(); }
else if (files[0] === "--minute") { process.chdir(new URL("..", import.meta.url).pathname); await minute(); }
else for (const f of files) await picture(readFileSync(f), f);
console.log(wrong ? `${wrong} WRONG` : "all right");
process.exitCode = wrong ? 1 : 0;
