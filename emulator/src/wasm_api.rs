// WASM / C ABI used by the web page and the native test harness.
use crate::machine::Machine;
use std::sync::Mutex;

static MACHINE: Mutex<Option<Box<Machine>>> = Mutex::new(None);

fn with<R>(f: impl FnOnce(&mut Machine) -> R) -> R {
    let mut guard = MACHINE.lock().unwrap();
    if guard.is_none() {
        *guard = Some(Box::new(Machine::new()));
    }
    f(guard.as_mut().unwrap())
}

#[no_mangle]
pub extern "C" fn emu_reset() {
    let mut guard = MACHINE.lock().unwrap();
    *guard = Some(Box::new(Machine::new()));
}
#[no_mangle]
pub extern "C" fn emu_load_disk(ptr: *const u8, len: usize) {
    let data = unsafe { std::slice::from_raw_parts(ptr, len) }.to_vec();
    with(|m| m.disk = data);
}
/// Runs a number of instructions at 33 million in a second of the PC: always the same result
#[no_mangle]
pub extern "C" fn emu_run(count: u32) { with(|m| m.run(count, 248)); }
/// Runs `slices` times 8192 instructions, in which `micros` pass on the clock of the PC
#[no_mangle]
pub extern "C" fn emu_run_timed(slices: u32, micros: u32) { with(|m| m.run(slices * 8192, (micros / slices.max(1)) as u64)); }
#[no_mangle]
pub extern "C" fn emu_key(scancode: u8) {
    with(|m| m.push_scancode(scancode));
}
/// Text screen: 80x25 chars+attrs into ptr (4000 bytes), cursor packed.
#[no_mangle]
pub extern "C" fn emu_text(ptr: *mut u8) -> u32 {
    with(|m| {
        let out = unsafe { std::slice::from_raw_parts_mut(ptr, 80 * 25 * 2) };
        let start = ((m.crtc[0x0C] as usize) << 8 | m.crtc[0x0D] as usize) * 2;
        for (i, o) in out.iter_mut().enumerate() { *o = m.vga_mem[crate::vga::TEXT + (start + i & 0x7FFF)]; }
        (m.text_cursor.0 as u32) | ((m.text_cursor.1 as u32) << 8)
    })
}
#[no_mangle]
pub extern "C" fn emu_alloc(len: usize) -> *mut u8 {
    let mut v = Vec::with_capacity(len);
    let ptr = v.as_mut_ptr();
    std::mem::forget(v);
    ptr
}
#[no_mangle]
pub extern "C" fn emu_free(ptr: *mut u8, len: usize) {
    unsafe {
        let _ = Vec::from_raw_parts(ptr, 0, len);
    }
}

static BYTES: Mutex<Vec<u8>> = Mutex::new(Vec::new());
fn hand_over(data: Vec<u8>) -> u32 { let n = data.len() as u32; *BYTES.lock().unwrap() = data; n }
/// Where the bytes of the last emu_snapshot or emu_screen are
#[no_mangle]
pub extern "C" fn emu_bytes() -> *const u8 { BYTES.lock().unwrap().as_ptr() }
/// Saves the whole machine, returns the number of bytes
#[no_mangle]
pub extern "C" fn emu_snapshot() -> u32 { hand_over(with(|m| m.snapshot())) }
/// Puts a saved machine in the place of this one. 0: done, else a number of snapshot.rs, and nothing has changed
#[no_mangle]
pub extern "C" fn emu_restore(ptr: *const u8, len: usize) -> u32 {
    match Machine::from_snapshot(unsafe { std::slice::from_raw_parts(ptr, len) }) {
        Ok(m) => { *MACHINE.lock().unwrap() = Some(Box::new(m)); 0 }
        Err(code) => code,
    }
}
/// Draws the screen as RGBA. Returns the width and, above it, the height
#[no_mangle]
pub extern "C" fn emu_screen(cursor: u32) -> u32 {
    let (w, h, rgba) = with(|m| m.screen(cursor != 0));
    hand_over(rgba);
    w as u32 | (h as u32) << 16
}

impl Machine {
    /// Runs `count` instructions. Every 8192 of them the clock moves on by `micros`
    pub fn run(&mut self, count: u32, micros: u64) {
        for i in 1..=count {
            if let Err(f) = self.step() { self.deliver_fault(f); }
            if self.reboot_requested {
                let [disk, disk2, floppy] = [&mut self.disk, &mut self.disk2, &mut self.floppy].map(std::mem::take);
                *self = Machine { disk, disk2, floppy, ..Machine::new() };
            }
            if i % 8192 == 0 { self.tick(micros); }
        }
    }
    /// The screen as RGBA, with its width and height. The cursor and blinking letters are there or not as asked, not by the clock
    pub fn screen(&mut self, cursor: bool) -> (usize, usize, Vec<u8>) {
        let mut dots = vec![0u8; 800 * 480];
        let now = std::mem::replace(&mut self.time_us, if cursor { 0 } else { 266_000 });
        let (w, h) = self.vga_picture(&mut dots);
        self.time_us = now;
        let colours = self.dac_pal.map(|c| { let [r, g, b] = c.map(|v| v << 2 | v >> 4); [r, g, b, 255] });
        let times = if w <= 400 { 2 } else { 1 }; // 320 x 200 is shown with every dot twice in both directions
        let mut out = Vec::with_capacity(w * h * times * times * 4);
        for y in 0..h * times { for x in 0..w * times { out.extend(colours[dots[y / times * w + x / times] as usize]); } }
        (w * times, h * times, out)
    }
}
