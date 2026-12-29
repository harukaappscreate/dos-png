# dos-png (unofficial)

**A picture of a PC that is still switched on. `letter.png` is a screenshot of MS-DOS, and a web page, too: change the end of its name to `.html`, open it in a browser, and you can go on typing.** ([日本語](README.ja.md))

![letter.png is renamed to letter.html. DOS goes on, and shows the letter that was in the picture](images/demo.gif)

You can try it on [the page](https://harukaappscreate.github.io/dos-png/) without renaming anything.

> An **unofficial hobby project** by one person. It is not connected with, endorsed or sponsored by Microsoft. No warranty.

## How to use it

1. Save [letter.png](letter.png) from this repository or from the page. `dos.png` is the same without a letter.
2. Change `.png` to `.html` at the end of its name. On Windows, turn on file name extensions in the Explorer first.
3. Open it in a browser. It looks the same. Click it, and press Enter.

`DIR`, `VER`, `TYPE CONFIG.SYS`, `COPY`, `REN`, `DEL` and the other commands that are built into `COMMAND.COM` are there. On a phone, use the text box and the buttons under the screen.

**To put a letter into a picture:** type `COPY CON LETTER.TXT` and Enter, then your lines, then F6 and Enter. "Take a photo" makes a new PNG. Everything is in it, with the disk and your letter. Who opens it as `.html` and types `TYPE LETTER.TXT` can read it, write an answer, and take the next photo.

## Before you give a picture to someone, or open one

- **A photo holds the whole memory and the whole disk.** What you typed can still be in it, sometimes even after you deleted it.
- **A picture with the name `.html` is a program.** Open only those from people you trust. What is in it can be looked at without running it:

  ```
  python3 tools/look_inside.py letter.png
  ```

  It lists the files on the disk, compares those of MS-DOS with the build they come from, and shows the screen.
- Send a photo as a file. X and other services make pictures anew, and what is inside gets lost.
- The page makes no connections, and it gives the browser a rule that refuses them.

## What is inside

| Part | Size in the file |
|---|---|
| A PC with a 386, in WebAssembly. It is the one of [pyxel-dos](https://github.com/harukaappscreate/pyxel-dos), with its own BIOS and with a way to save the whole machine | 115 KB |
| The moment: processor, memory, screen, clock, keyboard, and a hard disk of 504 KB with MS-DOS 4.00 | 182 KB |
| The page, with the licenses | 46 KB |
| The picture | 2 KB |

Nothing starts up when you open it: the PC goes on with the instruction it had reached. [FORMAT.md](FORMAT.md) says how it all fits into a PNG.

## What it cannot do

- Letters that are not on the American keyboard, Japanese among them
- Sound: there is none, and the bell of DOS is silent, too
- Other programs: files cannot be dropped onto the page. For DOS programs, see [pyxel-dos](https://github.com/harukaappscreate/pyxel-dos)
- The clock shows the time of the picture, not that of today

## Making it again

`python3 tools/build.py` makes the disk, the PC (needs Rust with the target `wasm32-unknown-unknown`), the two moments and the two pictures. `node tests/verify.mjs --all`, `python3 tests/test_png.py` and `cargo test --release` in `emulator/` check them. [CHECKED.md](CHECKED.md) says what was checked, and what was not.

## How AI was used

haruka_apps had the idea after seeing Dope OS, wrote down what it should be, decided that it takes the PC of pyxel-dos with its corrections, and tried it. AIs wrote the program and did the measuring: one made the first version, and Claude checked it, put the other PC in, corrected mistakes, and wrote the way of saving, the tool that looks inside, and the page. The PC itself was written by AIs, too.

## Earlier work of this kind

[Dope OS](https://os.allar.lol/) by ProgrammingAllar is a PNG with Linux and Doom that starts when it is renamed to `.html`. [Playable Quotes for Game Boy](https://tenmile.quote.games) by Joël Franusic and Adam Smith are screenshots that hold a moment of a game. [v86](https://github.com/copy/v86) by Fabian Hemmer runs a whole PC in a web page. No code was taken from them. [THIRD_PARTY.md](THIRD_PARTY.md) names more.

[x68k-png](https://github.com/harukaappscreate/x68k-png) by the same author does this with a game for the X68000.

## License

What was written for this project is under the [MIT license](LICENSE). MS-DOS 4.00 is by Microsoft (MIT), the letters on the screen are Spleen by Frederic Cambus (BSD-2-Clause): [THIRD_PARTY.md](THIRD_PARTY.md).
