#!/usr/bin/env python3
"""The pictures as other programs see them: as a PNG (Pillow, pypng) and as a web page (html5lib).

    pip install pillow pypng html5lib; python3 tests/test_png.py [more.png ...]
"""
import sys
from pathlib import Path

import html5lib, png
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
for path in [ROOT / "dos.png", ROOT / "letter.png", *map(Path, sys.argv[1:])]:
    data = path.read_bytes()
    Image.open(path).verify()
    picture = Image.open(path)
    assert (picture.format, picture.mode) == ("PNG", "RGBA")
    w, h, rows, _ = png.Reader(bytes=data).asRGBA8()
    assert (w, h) == picture.size and b"".join(bytes(r) for r in rows) == picture.tobytes()

    body = html5lib.parse(data, treebuilder="dom", transport_encoding="utf-8").getElementsByTagName("body")[0]
    nodes = list(body.childNodes)
    assert nodes[-1].nodeType == nodes[-1].COMMENT_NODE, "the rest of the PNG has to be a comment"
    ids = {e.getAttribute("id") for e in body.getElementsByTagName("*")}
    assert {"app", "cv", "msg", "txt", "btnPlay", "btnPhoto", "btnReset"} <= ids
    script = body.getElementsByTagName("script")
    assert len(script) == 1 and not script[0].hasAttribute("src")
    assert not [e for e in body.getElementsByTagName("*") if e.hasAttribute("src") or e.hasAttribute("href")]
    if path.parent == ROOT:
        assert path.with_suffix(".html").read_bytes() == data
    print(f"ok   {path.name}: {w} x {h}, {len(data):,} bytes")
