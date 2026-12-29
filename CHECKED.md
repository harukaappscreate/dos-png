# What was checked, and what was not

Checked on 2026-12-30, by programs in Node.js, Python, Rust and Chrome for Linux, and by the author by hand in Safari and Chrome on a Mac: see the end.

| File | Bytes | SHA-256 |
|---|---:|---|
| `dos.png` = `dos.html` | 344813 | `f232c7f81fb72e8c7409a864034763d8d60b3bc5aea5608402f25433bfc5d02b` |
| `letter.png` = `letter.html` | 345401 | `0ff735586c990df1218f93a778d5617a08978a5f21cfdb29e8a14d706371f2ce` |
| the PC in both of them | 294817 | `a1cf9d69a5fe9dd3333171055955e351844983b3c1f9b28b84cefa3a4e646496` |

## Checked

| What | How | Result |
|---|---|---|
| The PC is the corrected one of pyxel-dos | Its files compared with those of [pyxel-dos](https://github.com/harukaappscreate/pyxel-dos) at `b28ae53` | The same in every byte, but for the three lines more in `sound.rs` and the files that [FORMAT.md](FORMAT.md) names. So the mistakes that were corrected there after the first version (DAA, ENTER, IRET and others) are not in here |
| Single instructions, the timer | `cargo test --release`, from pyxel-dos | 11 tests pass. pyxel-dos was also compared with recordings of a real 386: its CHECKED.md has the results |
| Saving and restoring | `cargo test --release` | 4 tests pass: there and back gives the same bytes, a sound card, a mouse and a disk included; damaged, cut and longer data is refused |
| The picture is the screen | `node tests/verify.mjs --all` takes everything out of the PNG itself, with a reader that is not the one of the page | Every dot of the picture is the one that the PC draws at that moment, and the moment, saved again, has the same bytes. Also for three photos |
| The letter | The same | Enter shows `HELLO FROM INSIDE A PNG.` |
| A letter through three photos | The same: write with `COPY CON`, photo, open it, add a line with `COPY A+B`, `DEL`, `REN`, photo, twice | All three lines are there in the end. The photos have 352 to 356 KB |
| Going on exactly | `node tests/verify.mjs --minute`: a minute of the PC (1,981,939,712 instructions) with commands, once straight on, once saved and restored in the middle | The same bytes at the end: processor, memory, screen and disk |
| The keyboard | `node tests/verify.mjs --all` | An American and a Japanese keyboard give the signs that are printed on them; Backspace repeats; Ctrl+C works; Cmd stays with the browser |
| As a PNG and as a page | `tests/test_png.py`: Pillow, pypng, html5lib; pngcheck | All open it, with the same dots. For a browser, the rest of the PNG is a comment at the end |
| In a real browser, opened as a file | Chrome for Linux, `file://…/dos.html`, by a test program (Puppeteer) | Ready after 0.4 seconds, no strange letters from the first bytes, 61 pictures a second. Typing, the text box and the photo work, and the letter is there when the photo is opened. In 20.7 seconds on the wall, the clock of DOS moved on by 20.7 seconds |
| No connections | In the same Chrome, a fetch, a picture and a WebSocket to an outside address were tried from inside the page | All three were refused. While DOS ran, the page asked for nothing but itself |
| The files of MS-DOS | `tools/look_inside.py`, which runs nothing in the picture | `IO.SYS`, `MSDOS.SYS` and `COMMAND.COM` have the SHA-256 sums of the build that [THIRD_PARTY.md](THIRD_PARTY.md) names |
| The page of the project | Chrome for Linux, at the width of a desktop and of a phone, in English and Japanese | The button changes `.png` to `.html`, and DOS goes on inside the page. Nothing is wider than the screen |
| Through GitHub and back | After the first upload (`426620e`), a fresh clone was compared with the files that were uploaded, and the files that the public page sends were compared by SHA-256. On the public page, `.png` was changed to `.html` and Enter pressed | All 51 files are the same, `letter.png` and `letter.html` from the page, too. The letter came |

## Mistakes that were found in the first version

- The rule against connections stood in the body of the page, where browsers pass over it. The page made no connections, but nothing would have stopped it.
- Numbers from the text box came out as the signs above them: `1` as `!`.
- A key that was held down did not repeat, and Cmd with a letter typed that letter.
- On a Japanese keyboard, signs were those of an American one.
- The PC was an older copy, without the corrections of pyxel-dos.

## Not checked

- Firefox and Edge: they have not opened these files at all.
- A real phone, and renaming the file there. Renaming on Windows.
- Posting the picture to X or a similar service and taking it back: that the inside gets lost is expected from how they make pictures anew.
- Other keyboards than an American and a Japanese one.
- A real PC with a 386: nothing here was compared with one.

## Checked by hand (author)

| Date (Japan) | Browser | File | What happened |
|---|---|---|---|
| 2026-12-30, before 06:10 | Safari and Chrome on a Mac | the first version, `letter.png` with the SHA-256 `ddc39378…`, before the PC was replaced | it ran. `dir` was typed, and a photo taken at 06:08:53. It passes the checks of that version |
| 2026-12-30, 06:53 | Safari and Chrome on a Mac | the present version, after it was published | it works. Details were not noted |
