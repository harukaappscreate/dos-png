# What comes from others

No lawyer has seen this.

| What | From | License |
|---|---|---|
| MS-DOS 4.00: `IO.SYS`, `MSDOS.SYS`, `COMMAND.COM`, boot sector (`assets/msdos/`, and on the disk in every picture) | [tgies/MS-DOS](https://github.com/tgies/MS-DOS), release 4.0-c860389, built from the source that [Microsoft](https://github.com/microsoft/MS-DOS) published. It is **not** an official binary of Microsoft: the makers of that build corrected damaged characters and paths in the source | MIT, Copyright (c) Microsoft Corporation: [licenses/MS-DOS-MIT.txt](licenses/MS-DOS-MIT.txt), and in every picture |
| Letters of the screen (`emulator/src/font.bin`, a part of the PC): [Spleen](https://github.com/fcambus/spleen) by Frederic Cambus. Three letters that it does not have were drawn for pyxel-dos | through pyxel-dos | BSD-2-Clause: [licenses/SPLEEN-LICENSE.txt](licenses/SPLEEN-LICENSE.txt), and in every picture |
| The PC (`emulator/`) | [pyxel-dos](https://github.com/harukaappscreate/pyxel-dos) by haruka_apps. No code of v86 or DOSBox is in it | MIT, same author |
| The way of putting a page into a PNG | [x68k-png](https://github.com/harukaappscreate/x68k-png) by haruka_apps | MIT, same author |

The files of MS-DOS are not changed. The boot sector has the numbers of this disk. Their SHA-256 sums:

| File | Bytes | SHA-256 |
|---|---:|---|
| `IO.SYS` | 33,321 | `755c79c16d3db5280b5286f1032a4f77bb8556b79f0c22f9c9f85556c7b69e39` |
| `MSDOS.SYS` | 37,376 | `573626782a3c45f0d9e5f00af1bd0f52a7de44bea96d2a2d3d660e9ae06158d5` |
| `COMMAND.COM` | 37,556 | `19ebe2e5a8e18ca5d447a3d1fc42c42e4942ff5f3ef50e39ab01374bb01d8ea9` |
| `msdos4-boot-1440.img` | 1,474,560 | `3b309217ff128b0ad6f621ada7e53fe012734e2afa93522713fe18585cec5adb` |

Used for tests only, not included: Node.js, Pillow, pypng, html5lib, pngcheck, Chrome with Puppeteer.

## Thanks to earlier work

No code was taken from these. They showed that a picture file can also
be a running machine, or carry the data for one, and this project
follows them.

- **Dope OS** by ProgrammingAllar — <https://os.allar.lol/> — a PNG
  (and a GIF) picture of Doom that is also a web page: rename it to
  `.html` and a small Linux system, in a virtual machine of the
  author's own, starts in the browser, with Doom in it.
- **Playable Quotes for Game Boy** (Tenmile) by Joël Franusic and Adam
  Smith — <https://tenmile.quote.games> and
  <https://joel.franusic.com/playable_quotes_for_game_boy> — a PNG
  screenshot of a Game Boy game with a save state and the part of the
  game needed for that moment hidden in the picture; their player page
  reads the PNG and lets you play that moment. (The paper about it,
  *Playable Quotes for Game Boy Games*, FDG 2023, is by Joël Franusic,
  Kathleen Tuite and Adam M. Smith.)
- **Death cards in MidBoss** by Emma "Eniko" Maassen (Kitsune Games) —
  <https://midboss.net/> — when a run ends, the game makes a card
  picture with the run's data inside it; loading the card in the game
  shows the run, replays it with the same seed and settings, or spends
  it to start again with an item from it.
- **PICO-8 cartridges** (`.p8.png`) by Joseph White (Lexaloffle Games) —
  <https://www.lexaloffle.com/dl/docs/pico-8_manual.txt> — a cartridge
  saved as a PNG picture of its label, with the game's code, pictures
  and sound encoded in the image; PICO-8 loads the picture and plays it.
- **Creature pictures in Spore Creature Creator** by Maxis — a PNG
  picture of a creature that also holds the creature's data; dragging
  the picture into the Creator brings the creature back. A contemporary
  account: <https://nedbatchelder.com/blog/200806/spore_creature_creator_and_steganography>
- **v86** by Fabian Hemmer (copy.sh) — <https://github.com/copy/v86> —
  a PC emulator that runs in the browser; an earlier example of a whole
  PC, DOS included, running in a web page.

## Names

MS-DOS is a trademark of Microsoft. It is only used here to say what runs in the picture.
