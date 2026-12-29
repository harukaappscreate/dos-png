#!/usr/bin/env python3
"""Makes everything: python3 tools/build.py [--keep-pc]

out/disk.img      the disk with MS-DOS 4.00 (tools/make_disk.py)
out/emu.wasm      the PC (emulator/, needs Rust with the target wasm32-unknown-unknown)
out/*state.bin    the PC at the two moments, and out/*screen.rgba their pictures (snaptool of emulator/)
dos.png, letter.png, and the same bytes as dos.html and letter.html (tools/make_png.py)

--keep-pc leaves out/ as it is and makes only the pictures, after a change of the page.
"""
import os, shutil, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT, EMULATOR = ROOT / "out", ROOT / "emulator"


def run(*command, **more):
    print("+", *command, flush=True)
    subprocess.run([str(c) for c in command], check=True, **more)


def make_pc():
    target = Path(os.environ.get("CARGO_TARGET_DIR", EMULATOR / "target"))
    # Leaves the names of folders of this computer out of the file
    flags = os.environ.get("RUSTFLAGS", "") + f" --remap-path-prefix={Path.home()}=/build --remap-path-prefix={ROOT}=/build"
    more = {"cwd": EMULATOR, "env": {**os.environ, "RUSTFLAGS": flags.strip()}}
    OUT.mkdir(exist_ok=True)
    run(sys.executable, ROOT / "tools/make_disk.py", OUT / "disk.img")
    run("cargo", "build", "--release", "--lib", "--target", "wasm32-unknown-unknown", **more)
    shutil.copyfile(target / "wasm32-unknown-unknown/release/dos_png_emu.wasm", OUT / "emu.wasm")
    run("cargo", "build", "--release", "--bin", "snaptool", **more)
    run(target / "release/snaptool", OUT / "disk.img", OUT)


if "--keep-pc" not in sys.argv:
    make_pc()
for name, before in ("dos", ""), ("letter", "letter_"):
    run(sys.executable, ROOT / "tools/make_png.py", "--wasm", OUT / "emu.wasm", "--state", OUT / f"{before}state.bin",
        "--rgba", OUT / f"{before}screen.rgba", "--out", ROOT / f"{name}.png", "--html-out", ROOT / f"{name}.html")
