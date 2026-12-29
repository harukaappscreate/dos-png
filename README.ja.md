# dos-png（非公式）

**電源が入ったままのパソコンの絵です。`letter.png` は MS-DOS のスクリーンショットで、同時にウェブページでもあります。名前の終わりを `.html` に変えてブラウザで開くと、続きを打てます。**（[English](README.md)）

![letter.png の名前を letter.html に変えると、DOS が続きから動いて、絵の中の手紙が出る](images/demo.gif)

名前を変えずに試すなら、[こちらのページ](https://harukaappscreate.github.io/dos-png/)をどうぞ。

> **個人の非公式な作品**です。Microsoft とは関係がなく、承認も後援も受けていません。無保証です。

## 使い方

1. このリポジトリかページから [letter.png](letter.png) を保存します。`dos.png` は、手紙が入っていない物です。
2. 名前の終わりの `.png` を `.html` に変えます。Windows では、先にエクスプローラーで「ファイル名拡張子」を表示してください。
3. ブラウザで開きます。見た目は同じです。クリックして、Enter を押します。

使えるのは、`DIR`、`VER`、`TYPE CONFIG.SYS`、`COPY`、`REN`、`DEL` など、`COMMAND.COM` に入っている命令です。スマホでは、画面の下の入力欄とボタンを使います。

**絵に手紙を入れるには**：`COPY CON LETTER.TXT` と Enter、続けて文、最後に F6 と Enter。「写真を撮る」で新しい PNG ができます。ディスクも手紙も、全部その中です。受け取った人は、`.html` に変えて開き、`TYPE LETTER.TXT` と打つと読めます。返事を書いて、次の写真を撮ることもできます。

## 人に渡す前、人の絵を開く前に

- **写真には、メモリとディスクが丸ごと入ります。** 打った文字が残ります。消した文字が残っていることもあります。
- **名前を `.html` にした絵は、プログラムです。** 信じられる人からもらった物だけを開いてください。動かさなくても、中を見られます。

  ```
  python3 tools/look_inside.py letter.png
  ```

  ディスクのファイルを並べ、MS-DOS のファイルが元のビルドと同じか比べ、画面の文字を出します。
- 写真は、ファイルのまま渡してください。X などに貼ると絵が作り直されて、中身が消えます。
- このページは、どこへも接続しません。接続を断る決まりも、ブラウザに渡しています。

## 中に入っているもの

| 部品 | ファイルの中の大きさ |
|---|---|
| 386 のパソコン（WebAssembly）。[pyxel-dos](https://github.com/harukaappscreate/pyxel-dos) と同じ物で、BIOS も自作。機械を丸ごと保存するしくみを足しました | 115 KB |
| その瞬間：CPU、メモリ、画面、時計、キーボード、MS-DOS 4.00 が入った 504 KB のハードディスク | 182 KB |
| ページ（ライセンスの文も） | 46 KB |
| 絵 | 2 KB |

開いても、起動はしません。パソコンは、止まっていた命令の続きから動きます。PNG にどう入れているかは [FORMAT.md](FORMAT.md)（英語）にあります。

## できないこと

- 日本語など、アメリカのキーボードにない文字
- 音：出ません。DOS のベルも鳴りません
- ほかのプログラム：ファイルをページへ入れることはできません。DOS のソフトを動かすなら [pyxel-dos](https://github.com/harukaappscreate/pyxel-dos) をどうぞ
- 時計は、今日ではなく、絵の瞬間の時刻から進みます

## 作り直すには

`python3 tools/build.py` で、ディスク、パソコン（Rust と `wasm32-unknown-unknown` が要ります）、2 つの瞬間、2 枚の絵ができます。`node tests/verify.mjs --all`、`python3 tests/test_png.py`、`emulator/` での `cargo test --release` で確かめます。何を確かめて、何を確かめていないかは [CHECKED.md](CHECKED.md)（英語）にあります。

## AI の使い方

Dope OS を見て思いついたのも、どういう物にするかを書いたのも、pyxel-dos で直したパソコンを使うと決めたのも、試したのも haruka_apps です。プログラムと測定は AI が行いました。1 つの AI が最初の版を作り、Claude が点検して、パソコンを入れかえ、間違いを直し、保存のしくみと、中を見る道具と、ページを書きました。パソコンそのものも、AI が書いた物です。

## 先輩たち

[Dope OS](https://os.allar.lol/)（ProgrammingAllar さん）は、名前を `.html` に変えると Linux と Doom が動く PNG です。[Playable Quotes for Game Boy](https://tenmile.quote.games)（Joël Franusic さん、Adam Smith さん）は、ゲームの瞬間が入ったスクリーンショットです。[v86](https://github.com/copy/v86)（Fabian Hemmer さん）は、ウェブページの中でパソコンを丸ごと動かします。コードはもらっていません。ほかの先輩は [THIRD_PARTY.md](THIRD_PARTY.md)（英語）に書きました。

同じ作者の [x68k-png](https://github.com/harukaappscreate/x68k-png) は、X68000 のゲームで同じことをします。

## ライセンス

この作品のために書いた部分は [MIT](LICENSE) です。MS-DOS 4.00 は Microsoft（MIT）、画面の文字は Frederic Cambus さんの Spleen（BSD-2-Clause）です。くわしくは [THIRD_PARTY.md](THIRD_PARTY.md)（英語）にあります。
