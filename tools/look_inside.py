#!/usr/bin/env python3
"""Looks into a picture of dos-png without running anything in it. Needs only Python.

    python3 tools/look_inside.py dos.png                 what is in it: the screen, the files on the disk
    python3 tools/look_inside.py photo.png --save FOLDER  saves the files, the disk and the PC (WebAssembly), too

The files of MS-DOS are compared with the ones of the build that THIRD_PARTY.md names.
"""
import argparse, hashlib, re, struct, sys, zlib
from pathlib import Path

DOS = {
    "IO.SYS": "755c79c16d3db5280b5286f1032a4f77bb8556b79f0c22f9c9f85556c7b69e39",
    "MSDOS.SYS": "573626782a3c45f0d9e5f00af1bd0f52a7de44bea96d2a2d3d660e9ae06158d5",
    "COMMAND.COM": "19ebe2e5a8e18ca5d447a3d1fc42c42e4942ff5f3ef50e39ab01374bb01d8ea9",
}
ALPHABET = [c for c in range(33, 127) if chr(c) not in "\"'<>\\"][:85]
PLACE = {c: i for i, c in enumerate(ALPHABET)}
PROCESSOR = 220  # bytes of the processor in front of the memory, see emulator/src/snapshot.rs


def page(png):
    """The web page in the chunk prVt. Every chunk is checked"""
    if png[:8] != b"\x89PNG\r\n\x1a\n":
        sys.exit("This is not a PNG.")
    at, found = 8, None
    while at < len(png):
        (size,), kind = struct.unpack(">I", png[at:at + 4]), png[at + 4:at + 8]
        body = png[at + 8:at + 8 + size]
        if struct.pack(">I", zlib.crc32(kind + body)) != png[at + 8 + size:at + 12 + size]:
            sys.exit(f"The chunk {kind!r} is damaged.")
        if kind == b"prVt":
            found = body.decode("utf-8")
        at += 12 + size
    if found is None:
        sys.exit("Only a picture: there is nothing in it. Services like X take it out.")
    return found


def part(html, name):
    text = re.search(rf'const {name} = "([^"]*)";', html)
    if not text:
        sys.exit(f"This picture was not made by dos-png: no {name}.")
    text, out = text[1].encode(), bytearray()
    for i in range(0, len(text), 5):
        five, value = text[i:i + 5], 0
        for k in range(5):
            value = value * 85 + (PLACE[five[k]] if k < len(five) else 84)
        out += value.to_bytes(4, "big")[:len(five) - 1]
    return zlib.decompress(bytes(out))


def memories(moment):
    """RAM, memory of the screen, disk"""
    magic, version, size, crc = struct.unpack("<8sIII", moment[:20])
    if magic != b"DPNGSNAP" or version != 2 or size != len(moment) - 20 or crc != zlib.crc32(moment[20:]):
        sys.exit("The moment in this picture is damaged or of another version.")
    at, out = 20 + PROCESSOR, []
    for _ in range(3):
        (size,) = struct.unpack_from("<I", moment, at)
        pages = -(-size // 4096)
        there, at, data = moment[at + 4:at + 4 + -(-pages // 8)], at + 4 + -(-pages // 8), bytearray(size)
        for i in range(pages):
            if there[i // 8] >> i % 8 & 1:
                n = min(4096, size - i * 4096)
                data[i * 4096:i * 4096 + n] = moment[at:at + n]
                at += n
        out.append(bytes(data))
    return out


def files(disk):
    """Name, date and bytes of every file in the root of the FAT12 disk"""
    (first,) = struct.unpack_from("<I", disk, 0x1BE + 8)
    boot = disk[first * 512:]
    size, cluster, reserved, fats, entries, _, _, table = struct.unpack_from("<HBHBHHBH", boot, 11)
    fat = boot[reserved * size:]
    root = (reserved + fats * table) * size
    data = root + entries * 32
    for i in range(entries):
        e = boot[root + i * 32:root + i * 32 + 32]
        if e[0] == 0:
            break
        if e[0] == 0xE5 or e[11] & 0x18:  # deleted, the name of the disk, or a folder
            continue
        name = e[:8].decode("cp437").rstrip() + ("." + e[8:11].decode("cp437").rstrip()).rstrip(".")
        date, at, length = struct.unpack("<HHI", e[24:])
        content = b""
        while 2 <= at < 0xFF0 and len(content) < length:
            content += boot[data + (at - 2) * cluster * size:data + (at - 1) * cluster * size]
            at = struct.unpack_from("<H", fat, at * 3 // 2)[0] >> (at & 1) * 4 & 0xFFF
        yield name, f"{(date >> 9) + 1980}-{date >> 5 & 15:02}-{date & 31:02}", content[:length]


def main():
    ask = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ask.add_argument("picture")
    ask.add_argument("--save", metavar="FOLDER", type=Path)
    ask = ask.parse_args()
    html = page(Path(ask.picture).read_bytes())
    pc, moment = part(html, "PC_B85"), part(html, "STATE_B85")
    ram, screen, disk = memories(moment)
    print(f"The PC:   {len(pc):,} bytes of WebAssembly, SHA-256 {hashlib.sha256(pc).hexdigest()}")
    print(f"The disk: {len(disk):,} bytes")
    found = list(files(disk))
    wrong = False
    for name, date, content in found:
        note = ""
        if name in DOS:
            same = hashlib.sha256(content).hexdigest() == DOS[name]
            wrong |= not same
            note = "  the same as in the build of MS-DOS 4.00" if same else "  NOT the one of the build of MS-DOS 4.00"
        print(f"  {name:12} {len(content):7,}  {date}{note}")
    print("The screen:")
    for y in range(25):
        line = screen[0x40000 + y * 160:0x40000 + y * 160 + 160:2].replace(b"\0", b" ").decode("cp437").rstrip()
        if line:
            print("  |", "".join(c if c.isprintable() else "?" for c in line))
    if ask.save:
        ask.save.mkdir(parents=True, exist_ok=True)
        for name, content in [("emu.wasm", pc), ("disk.img", disk)] + [(n, c) for n, _, c in found]:
            if re.fullmatch(r"[A-Za-z0-9_~$!#%&()@^{}'-]+(\.[A-Za-z0-9_~$!#%&()@^{}'-]+)?", name):
                (ask.save / name).write_bytes(content)
        print("Saved in", ask.save)
    sys.exit(wrong)


if __name__ == "__main__":
    main()
