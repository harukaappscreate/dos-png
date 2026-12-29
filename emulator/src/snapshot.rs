// The whole machine as bytes, and back.
//
// 20 bytes in front, little-endian: "DPNGSNAP", version u32 (2), length of the rest u32, CRC-32 of the rest u32.
// Then all fields in the order of the lists below, little-endian. Memories and disks go in pages of 4 KB, and
// pages that are all zero are left out: length u32, one bit for each page (1: it is there, lowest bit first), the pages.
//
// Every list takes its struct apart without "..", so the compiler refuses a field that is neither saved nor
// named as left out. Left out are: the ROM (always the same), the table of addresses (built again by itself),
// messages for debugging, sound that is waiting to be played, and the two tables of the FM chip.
use crate::{cpu::*, machine::*};
use std::collections::VecDeque;

pub const MAGIC: &[u8; 8] = b"DPNGSNAP";
pub const VERSION: u32 = 2;
const PAGE: usize = 4096;
const LARGEST: usize = 64 << 20;

pub const ERR_MAGIC: u32 = 1;
pub const ERR_VERSION: u32 = 2;
pub const ERR_TRUNCATED: u32 = 3;
pub const ERR_CRC: u32 = 4;
pub const ERR_SIZE: u32 = 5;
pub const ERR_VALUE: u32 = 6;
pub const ERR_TRAILING: u32 = 7;
type Done = Result<(), u32>;

pub fn crc32(data: &[u8]) -> u32 {
    !data.iter().fold(!0u32, |c, &b| (0..8).fold(c ^ b as u32, |c, _| c >> 1 ^ (0xEDB8_8320 & (c & 1).wrapping_neg())))
}

pub struct Reader<'a>(&'a [u8]);
impl<'a> Reader<'a> {
    fn take(&mut self, n: usize) -> Result<&'a [u8], u32> {
        if n > self.0.len() { return Err(ERR_TRUNCATED); }
        let (a, b) = self.0.split_at(n);
        self.0 = b;
        Ok(a)
    }
}

pub trait State {
    fn save(&self, w: &mut Vec<u8>);
    fn load(&mut self, r: &mut Reader) -> Done;
}
macro_rules! numbers { ($($t:ty)*) => { $(impl State for $t {
    fn save(&self, w: &mut Vec<u8>) { w.extend_from_slice(&self.to_le_bytes()); }
    fn load(&mut self, r: &mut Reader) -> Done { *self = <$t>::from_le_bytes(r.take(std::mem::size_of::<$t>())?.try_into().unwrap()); Ok(()) }
})* } }
numbers!(u8 u16 u32 u64 i32);
impl State for usize {
    fn save(&self, w: &mut Vec<u8>) { (*self as u32).save(w); }
    fn load(&mut self, r: &mut Reader) -> Done { let mut v = 0u32; v.load(r)?; *self = v as usize; Ok(()) }
}
impl State for bool {
    fn save(&self, w: &mut Vec<u8>) { w.push(*self as u8); }
    fn load(&mut self, r: &mut Reader) -> Done { *self = match r.take(1)?[0] { 0 => false, 1 => true, _ => return Err(ERR_VALUE) }; Ok(()) }
}
impl<T: State, const N: usize> State for [T; N] {
    fn save(&self, w: &mut Vec<u8>) { for v in self { v.save(w); } }
    fn load(&mut self, r: &mut Reader) -> Done { self.iter_mut().try_for_each(|v| v.load(r)) }
}
impl<A: State, B: State> State for (A, B) {
    fn save(&self, w: &mut Vec<u8>) { self.0.save(w); self.1.save(w); }
    fn load(&mut self, r: &mut Reader) -> Done { self.0.load(r)?; self.1.load(r) }
}
impl State for Option<u64> {
    fn save(&self, w: &mut Vec<u8>) { self.is_some().save(w); self.unwrap_or(0).save(w); }
    fn load(&mut self, r: &mut Reader) -> Done { let mut v = (false, 0u64); v.load(r)?; *self = v.0.then_some(v.1); Ok(()) }
}
impl State for VecDeque<u8> {
    fn save(&self, w: &mut Vec<u8>) { self.len().save(w); w.extend(self); }
    fn load(&mut self, r: &mut Reader) -> Done { let mut n = 0usize; n.load(r)?; *self = r.take(n)?.iter().copied().collect(); Ok(()) }
}
/// A memory or a disk. One that has a size already, as RAM has, keeps it
impl State for Vec<u8> {
    fn save(&self, w: &mut Vec<u8>) {
        self.len().save(w);
        for eight in self.chunks(PAGE * 8) { w.push(eight.chunks(PAGE).enumerate().fold(0, |b, (i, p)| b | (p.iter().any(|&v| v != 0) as u8) << i)); }
        for p in self.chunks(PAGE) { if p.iter().any(|&v| v != 0) { w.extend_from_slice(p); } }
    }
    fn load(&mut self, r: &mut Reader) -> Done {
        let mut n = 0usize; n.load(r)?;
        if n > LARGEST || !self.is_empty() && self.len() != n { return Err(ERR_SIZE); }
        let there = r.take(n.div_ceil(PAGE).div_ceil(8))?;
        *self = vec![0; n];
        for (i, p) in self.chunks_mut(PAGE).enumerate() { if there[i / 8] >> (i % 8) & 1 != 0 { let len = p.len(); p.copy_from_slice(r.take(len)?); } }
        Ok(())
    }
}

/// saved!(Type { fields to save } without { fields to leave out })
#[macro_export]
macro_rules! saved { ($t:ident { $($f:ident)* } without { $($n:ident)* }) => { impl $crate::snapshot::State for $t {
    fn save(&self, w: &mut Vec<u8>) { let $t { $($f,)* $($n: _,)* } = self; $($f.save(w);)* }
    fn load(&mut self, r: &mut $crate::snapshot::Reader) -> Result<(), u32> { let $t { $($f,)* $($n: _,)* } = self; $($f.load(r)?;)* Ok(()) }
} } }

saved!(Seg { sel base limit access big gran } without {});
saved!(Cpu { r eip eflags seg cr dr gdtr_base gdtr_limit idtr_base idtr_limit ldtr tr cpl halted intr_shadow a20 cycles } without {});
saved!(Pic { irr isr imr init_step icw1 base auto_eoi read_isr special_mask rotate } without {});
saved!(PitCh { mode access reload count latch latched read_hi write_hi out gate counting bcd frac } without {});
saved!(Mouse { moved x y rest min max buttons clicks shown asked } without {});
saved!(Ata { sector count drive status buf buf_pos writing error features lba_mode cyl head sec } without {});
saved!(Machine {
    cpu ram vga_mem disk floppy disk2 no_disk
    vga_mode13 vga_text dac_pal dac_write_idx dac_read_idx dac_sub dac_mask seq seq_idx gc gc_idx crtc crtc_idx attr attr_idx attr_flip
    misc_out vga_latch retrace_counter retrace_frame retrace_left refresh
    pic_m pic_s pit pit_frac pit0_hz_acc kbd_queue kbd_cmd kbd_out_full kbd_out kbd_scan_set kbd_enabled kbd_leds a20_via_kbd
    cmos cmos_idx dma_page dma_regs speaker_gate speaker_freq time_ms time_us bios_tick ata last_bios_service text_cursor video_page
    key_buffer_head shifted_keys extended_shift mouse play_keys spin wait_until reboot_requested disk_dirty sound
} without { rom debug_log user_wad code_tag code_base tlb });

impl Machine {
    pub fn snapshot(&self) -> Vec<u8> {
        let mut rest = Vec::new();
        self.save(&mut rest);
        let mut out = MAGIC.to_vec();
        for v in [VERSION, rest.len() as u32, crc32(&rest)] { v.save(&mut out); }
        out.extend(rest);
        out
    }
    pub fn from_snapshot(data: &[u8]) -> Result<Machine, u32> {
        let mut r = Reader(data);
        if r.take(8)? != MAGIC { return Err(ERR_MAGIC); }
        let mut front = [0u32; 3];
        front.load(&mut r)?;
        if front[0] != VERSION { return Err(ERR_VERSION); }
        if r.0.len() < front[1] as usize { return Err(ERR_TRUNCATED); }
        if r.0.len() > front[1] as usize { return Err(ERR_TRAILING); }
        if crc32(r.0) != front[2] { return Err(ERR_CRC); }
        let mut m = Machine::new();
        m.load(&mut r)?;
        if !r.0.is_empty() { return Err(ERR_TRAILING); }
        if m.cpu.cpl > 3 || m.ata.buf_pos > m.ata.buf.len() { return Err(ERR_VALUE); }
        m.flush_tlb();
        Ok(m)
    }
}
