#!/usr/bin/env python3
"""Build the smallest bootable hard-disk image: MS-DOS 4.00 only.

Self-written MBR + FAT formatter. Boot sector code is the MS-DOS 4.00
boot sector from the supplied floppy image with BPB fields patched.
No other software is put on the disk: IO.SYS, MSDOS.SYS, COMMAND.COM,
a minimal CONFIG.SYS, and AUTOEXEC.BAT that leaves only "C:\\>" on a
cleared screen.

Geometry is fixed by the emulator BIOS: 16 heads / 63 sectors per track.
Defaults are the smallest geometry that actually boots in the emulator:
1 cylinder, FAT12, 1 sector/cluster, 128 root entries. The same
1-cylinder geometry formatted FAT16 does not boot (928 clusters is
below the 4085-cluster FAT16 minimum, so MS-DOS reads the chains as
FAT12); FAT16 first boots at 5 cylinders (4928 clusters, 2,580,480
bytes). The geometry knobs are exposed as options
only so that result can be re-checked.
"""
import argparse
import os
import struct

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SECTOR = 512
HEADS, SPT = 16, 63
PART_START = SPT                            # LBA 63
RESERVED = 1
NFATS = 2
VOLUME_LABEL = b'DOSPNG     '               # 11 bytes, space padded
# Fixed timestamps (2026-12-30 12:00:00) and volume serial, so the
# image is byte-for-byte reproducible.
DOS_TIME = 12 << 11
DOS_DATE = ((2026 - 1980) << 9) | (12 << 5) | 30
VOLUME_SERIAL = 0x20261230


class Disk:
    def __init__(self, cylinders, spc, root_entries, fat_bits):
        self.cylinders = cylinders
        self.spc = spc
        self.root_entries = root_entries
        self.fat_bits = fat_bits
        self.total_sectors = cylinders * HEADS * SPT
        self.part_sectors = self.total_sectors - PART_START
        self.root_sectors = root_entries * 32 // SECTOR
        self.fatsz, self.clusters = self._fat_sectors()
        self.data_start = (PART_START + RESERVED + NFATS * self.fatsz
                           + self.root_sectors)     # LBA
        self.img = bytearray(self.total_sectors * SECTOR)
        self.fat = [0] * (self.clusters + 2)
        self.fat[0] = (0xFF00 | 0xF8) if fat_bits == 16 else 0xFF8
        self.fat[1] = 0xFFFF if fat_bits == 16 else 0xFFF
        self.next_cluster = 2
        self.root = []

    def _fat_sectors(self):
        fatsz = 1
        while True:
            data = (self.part_sectors - RESERVED - NFATS * fatsz
                    - self.root_sectors)
            clusters = data // self.spc
            entry_bytes = (clusters + 2) * self.fat_bits // 8
            need = (entry_bytes + SECTOR - 1) // SECTOR
            if need <= fatsz:
                return fatsz, clusters
            fatsz = need

    def cluster_lba(self, c):
        return self.data_start + (c - 2) * self.spc

    def alloc(self, data: bytes) -> int:
        n = max(1, (len(data) + self.spc * SECTOR - 1) // (self.spc * SECTOR))
        if self.next_cluster + n - 2 > self.clusters:
            raise ValueError('disk too small for files')
        first = self.next_cluster
        eoc = 0xFFFF if self.fat_bits == 16 else 0xFFF
        for i in range(n):
            c = self.next_cluster
            self.next_cluster += 1
            self.fat[c] = c + 1 if i < n - 1 else eoc
            chunk = data[i * self.spc * SECTOR:(i + 1) * self.spc * SECTOR]
            off = self.cluster_lba(c) * SECTOR
            self.img[off:off + len(chunk)] = chunk
        return first

    def entry(self, name11: bytes, attr, cluster, size):
        e = bytearray(32)
        e[0:11] = name11.ljust(11, b' ')[:11]
        e[11] = attr
        struct.pack_into('<H', e, 22, DOS_TIME)
        struct.pack_into('<H', e, 24, DOS_DATE)
        struct.pack_into('<H', e, 26, cluster)
        struct.pack_into('<I', e, 28, size)
        return bytes(e)

    def add_file(self, name, ext, data, attr=0x20):
        cluster = self.alloc(data) if data else 0
        name11 = name.encode().ljust(8, b' ') + ext.encode().ljust(3, b' ')
        self.root.append(self.entry(name11, attr, cluster, len(data)))
        return cluster

    def add_volume_label(self):
        self.root.append(self.entry(VOLUME_LABEL, 0x08, 0, 0))

    def fat_bytes(self):
        if self.fat_bits == 16:
            raw = struct.pack('<%dH' % len(self.fat), *self.fat)
        else:
            out = bytearray()
            for i in range(0, len(self.fat) - 1, 2):
                a, b = self.fat[i], self.fat[i + 1]
                out += bytes([a & 0xFF, ((a >> 8) & 0x0F) | ((b & 0x0F) << 4),
                              (b >> 4) & 0xFF])
            if len(self.fat) % 2:
                a = self.fat[-1]
                out += bytes([a & 0xFF, (a >> 8) & 0x0F])
            raw = bytes(out)
        return raw.ljust(self.fatsz * SECTOR, b'\x00')

    def finish(self):
        root_off = (PART_START + RESERVED + NFATS * self.fatsz) * SECTOR
        blob = b''.join(self.root)
        assert len(blob) <= self.root_sectors * SECTOR
        self.img[root_off:root_off + len(blob)] = blob
        fat = self.fat_bytes()
        for i in range(NFATS):
            off = (PART_START + RESERVED + i * self.fatsz) * SECTOR
            self.img[off:off + len(fat)] = fat


def chs(lba):
    cyl = lba // (HEADS * SPT)
    rem = lba % (HEADS * SPT)
    head = rem // SPT
    sec = rem % SPT + 1
    return head, sec | ((cyl >> 2) & 0xC0), cyl & 0xFF


def mbr(disk: Disk) -> bytes:
    code = bytes([
        0xFA,                         # cli
        0x31, 0xC0,                   # xor ax,ax
        0x8E, 0xD0,                   # mov ss,ax
        0xBC, 0x00, 0x7C,             # mov sp,7C00
        0x8E, 0xD8,                   # mov ds,ax
        0x8E, 0xC0,                   # mov es,ax
        0xBE, 0x00, 0x7C,             # mov si,7C00
        0xBF, 0x00, 0x06,             # mov di,0600
        0xB9, 0x00, 0x01,             # mov cx,0100
        0xFC,                         # cld
        0xF3, 0xA5,                   # rep movsw
        0xEA, 0x1D, 0x06, 0x00, 0x00, # jmp 0000:061D
        0xBE, 0xBE, 0x07,             # mov si,07BE (partition entry)
        0x80, 0x3C, 0x80,             # cmp byte [si],80
        0x75, 0xFE,                   # jne $
        0x8A, 0x74, 0x01,             # mov dh,[si+1]
        0x8A, 0x4C, 0x02,             # mov cl,[si+2]
        0x8A, 0x6C, 0x03,             # mov ch,[si+3]
        0xB2, 0x80,                   # mov dl,80
        0xB8, 0x01, 0x02,             # mov ax,0201
        0xBB, 0x00, 0x7C,             # mov bx,7C00
        0xCD, 0x13,                   # int 13
        0x72, 0xFE,                   # jc $
        0xEA, 0x00, 0x7C, 0x00, 0x00, # jmp 0000:7C00
    ])
    m = bytearray(SECTOR)
    m[:len(code)] = code
    sh, ss, sc = chs(PART_START)
    eh, es, ec = chs(disk.total_sectors - 1)
    part_type = 0x04 if disk.fat_bits == 16 else 0x01
    entry = struct.pack('<B B B B B B B B I I',
                        0x80, sh, ss, sc, part_type, eh, es, ec,
                        PART_START, disk.part_sectors)
    m[0x1BE:0x1BE + 16] = entry
    m[510] = 0x55
    m[511] = 0xAA
    return bytes(m)


def boot_sector(disk: Disk, floppy_img: bytes) -> bytes:
    bs = bytearray(floppy_img[:SECTOR])
    struct.pack_into('<H', bs, 11, SECTOR)      # bytes/sector
    bs[13] = disk.spc                           # sectors/cluster
    struct.pack_into('<H', bs, 14, RESERVED)
    bs[16] = NFATS
    struct.pack_into('<H', bs, 17, disk.root_entries)
    struct.pack_into('<H', bs, 19, 0)           # total16
    bs[21] = 0xF8                               # media
    struct.pack_into('<H', bs, 22, disk.fatsz)
    struct.pack_into('<H', bs, 24, SPT)
    struct.pack_into('<H', bs, 26, HEADS)
    struct.pack_into('<I', bs, 28, PART_START)  # hidden
    struct.pack_into('<I', bs, 32, disk.part_sectors)
    bs[36] = 0x80                               # drive number
    bs[37] = 0
    bs[38] = 0x29                               # ext boot sig
    struct.pack_into('<I', bs, 39, VOLUME_SERIAL)
    bs[43:54] = VOLUME_LABEL
    bs[54:62] = b'FAT16   ' if disk.fat_bits == 16 else b'FAT12   '
    return bytes(bs)


def read(path):
    with open(path, 'rb') as f:
        return f.read()


def build(cylinders, spc, root_entries, fat_bits) -> Disk:
    disk = Disk(cylinders, spc, root_entries, fat_bits)
    disk.img[0:SECTOR] = mbr(disk)
    msdos = os.path.join(ROOT, 'assets/msdos')
    floppy = read(os.path.join(msdos, 'msdos4-boot-1440.img'))
    disk.img[PART_START * SECTOR:(PART_START + 1) * SECTOR] = \
        boot_sector(disk, floppy)
    # IO.SYS must be the first root entry and first cluster, MSDOS.SYS next.
    disk.add_file('IO', 'SYS', read(os.path.join(msdos, 'IO.SYS')), attr=0x07)
    disk.add_file('MSDOS', 'SYS', read(os.path.join(msdos, 'MSDOS.SYS')),
                  attr=0x07)
    disk.add_file('COMMAND', 'COM', read(os.path.join(msdos, 'COMMAND.COM')))
    disk.add_volume_label()
    disk.add_file('CONFIG', 'SYS',
                  b'SHELL=C:\\COMMAND.COM /P /E:512\r\n')
    disk.add_file('AUTOEXEC', 'BAT',
                  b'@ECHO OFF\r\nPROMPT $P$G\r\nCLS\r\n')
    disk.finish()
    return disk


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('out', nargs='?',
                    default=os.path.join(ROOT, 'out/disk.img'))
    ap.add_argument('--cylinders', type=int, default=1)
    ap.add_argument('--spc', type=int, default=1)
    ap.add_argument('--root-entries', type=int, default=128)
    ap.add_argument('--fat-bits', type=int, default=12, choices=(12, 16))
    args = ap.parse_args()
    disk = build(args.cylinders, args.spc, args.root_entries, args.fat_bits)
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, 'wb') as f:
        f.write(disk.img)
    print(f'wrote {args.out}: {len(disk.img)} bytes '
          f'({args.cylinders} cyl x {HEADS} heads x {SPT} spt, '
          f'partition start LBA {PART_START}, {disk.part_sectors} sectors, '
          f'FAT{args.fat_bits}, SPC={args.spc}, '
          f'root entries={args.root_entries}, FAT sectors={disk.fatsz}, '
          f'clusters={disk.clusters}, next_cluster={disk.next_cluster})')


if __name__ == '__main__':
    main()
