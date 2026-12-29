# How a PC fits into a PNG

## The file

A PNG is a row of chunks, and a program that shows it passes over a chunk that it does not know. So there is one more:

| Chunk | What is in it |
|---|---|
| (signature), `IHDR` | as in every PNG: 640 x 400, RGBA |
| `prVt` | the web page (`tools/head.html` and `tools/page.js`), ending with the beginning of a comment, `<!--` |
| `IDAT`, `IEND` | the picture. For the browser, all of it is in that comment |

- A browser that gets the file as `.html` begins to read at the first byte. The 41 bytes before the page become a few strange letters: the page gives them no size, and its script takes them away.
- The picture must not contain `-->` or `--!>`. Where it would, it is cut into one more `IDAT` between the two dashes.
- The meta element with the rule against connections (Content Security Policy) is put into the head by the script. In the text of the page it would stand in the body, because of those first bytes, and there browsers pass over it.

In the script are two texts, both compressed with zlib and written in 85 signs that are safe in HTML: `PC_B85`, the PC as WebAssembly, and `STATE_B85`, the moment. A photo is the same page with another `STATE_B85` and another picture. `tools/make_png.py` makes the first one, `buildPngBytes` in `tools/page.js` the photos.

## The moment

`emulator/src/snapshot.rs`: 20 bytes in front (`DPNGSNAP`, version 2, length, CRC-32), then every field of the machine in a fixed order, little-endian. Memories and disks go in pages of 4 KB, and pages that are all zero are left out. Of 16 MB of RAM, 256 KB of memory for the screen and 504 KB of disk, 306 KB are left, and 146 KB when compressed.

The lists of fields take each struct apart completely. A field that somebody adds to the PC later and forgets here stops the compiler.

A machine that was saved and restored goes on exactly like one that was not. For that the PC has a steady clock (`emu_run`: 248 microseconds for 8192 instructions). The page uses `emu_run_timed`, which follows the clock on the wall.

## The PC

`emulator/` is the one of [pyxel-dos](https://github.com/harukaappscreate/pyxel-dos) at `b28ae53`. These files are the same in every byte: `bios.rs`, `cpu.rs`, `exec.rs`, `io.rs`, `machine.rs`, `step.rs`, `step0f.rs`, `step2.rs`, `vga.rs` and `font.bin`. `sound.rs` has three lines more at its end. New are `snapshot.rs`, `sound_state.rs` and `bin/snaptool.rs`, and `wasm_api.rs` has other functions for the page.

## The disk

`tools/make_disk.py`: 516,096 bytes, one cylinder with 16 heads and 63 sectors, one partition with FAT12, 1 sector in a cluster, 930 clusters. On it are `IO.SYS`, `MSDOS.SYS`, `COMMAND.COM`, `CONFIG.SYS` (`SHELL=C:\COMMAND.COM /P /E:512`) and `AUTOEXEC.BAT` (`@ECHO OFF`, `PROMPT $P$G`, `CLS`). The times and the number of the disk are fixed, so it always comes out the same.

`emulator/src/bin/snaptool.rs` starts it, waits for `C:\>`, and saves the moment of `dos.png`. For `letter.png` it writes `LETTER.TXT` with `COPY CON`, clears the screen, and types `TYPE LETTER.TXT` without Enter.
