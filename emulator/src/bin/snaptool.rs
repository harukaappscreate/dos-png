// Makes the two moments that dos.png and letter.png show.
//
// Usage: snaptool <disk.img> <out_dir>
//
// Boots the disk with the steady clock of emu_run (8192 instructions at a time, 248 us each), waits for the
// cleared C:\> prompt, and writes
//   state.bin, screen.rgba                the machine at the prompt and its picture (640 x 400, RGBA)
//   letter_state.bin, letter_screen.rgba  after LETTER.TXT was written and "TYPE LETTER.TXT" typed, without Enter
// Then it checks that Enter shows the letter, and that a machine that was saved and restored goes on
// exactly like one that was not: the same keys at the same time have to give the same bytes.

use dos_png_emu::{vga::TEXT, Machine};
use std::io::Write;

const CHUNK: u32 = 8192;

fn text_cells(m: &Machine) -> Vec<u8> {
    let start = ((m.crtc[0x0C] as usize) << 8 | m.crtc[0x0D] as usize) * 2;
    (0..80 * 25 * 2).map(|i| m.vga_mem[TEXT + (start + i & 0x7FFF)]).collect()
}

fn picture(m: &mut Machine) -> Vec<u8> {
    let (w, h, rgba) = m.screen(true);
    assert_eq!((w, h), (640, 400));
    rgba
}

fn screen_lines(m: &Machine) -> Vec<String> {
    let cells = text_cells(m);
    (0..25).map(|row| {
        let mut line = String::new();
        for col in 0..80 {
            let ch = cells[(row * 80 + col) * 2];
            line.push(if (0x20..0x7F).contains(&ch) { ch as char } else { '.' });
        }
        line.trim_end().to_string()
    }).collect()
}

fn screen_text(m: &Machine) -> String { screen_lines(m).join("\n") }

fn dump(m: &Machine, label: &str) {
    println!("--- screen: {label} (cursor col={} row={}) ---",
             m.text_cursor.0, m.text_cursor.1);
    for line in screen_lines(m) {
        println!("|{line}");
    }
}

fn run_chunks(m: &mut Machine, chunks: u64) {
    for _ in 0..chunks {
        m.run(CHUNK, 248);
    }
}

/// Run in 8192-instruction chunks until `pred` holds; returns chunks run.
fn wait_until(m: &mut Machine, max_chunks: u64, what: &str,
              pred: impl Fn(&Machine) -> bool) -> u64 {
    let mut chunks = 0u64;
    loop {
        if pred(m) { return chunks; }
        if chunks >= max_chunks {
            dump(m, &format!("timeout waiting for {what}"));
            panic!("timeout waiting for {what} after {} instructions",
                   chunks * CHUNK as u64);
        }
        run_chunks(m, 16);
        chunks += 16;
    }
}

fn scancode(c: u8) -> Option<(u8, bool)> {
    // (set-1 make code, needs shift)
    let map: &[(u8, u8)] = &[
        (b'1', 0x02), (b'2', 0x03), (b'3', 0x04), (b'4', 0x05),
        (b'5', 0x06), (b'6', 0x07), (b'7', 0x08), (b'8', 0x09),
        (b'9', 0x0A), (b'0', 0x0B), (b'-', 0x0C), (b'=', 0x0D),
        (b'\n', 0x1C), (b'\r', 0x1C), (b' ', 0x39), (b'.', 0x34),
        (b',', 0x33), (b'/', 0x35), (b'\\', 0x2B), (b';', 0x27),
        (b'\'', 0x28), (b'[', 0x1A), (b']', 0x1B), (b'`', 0x29),
        (0x08, 0x0E), (0x1B, 0x01), (b'\t', 0x0F),
    ];
    for (ch, code) in map {
        if *ch == c { return Some((*code, false)); }
    }
    let rows: [&[u8]; 3] = [b"qwertyuiop", b"asdfghjkl", b"zxcvbnm"];
    let starts = [0x10u8, 0x1E, 0x2C];
    for (r, row) in rows.iter().enumerate() {
        for (i, ch) in row.iter().enumerate() {
            if *ch == c.to_ascii_lowercase() {
                return Some((starts[r] + i as u8, c.is_ascii_uppercase()));
            }
        }
    }
    match c {
        b'!' => Some((0x02, true)), b'@' => Some((0x03, true)),
        b'#' => Some((0x04, true)), b'$' => Some((0x05, true)),
        b'%' => Some((0x06, true)), b'^' => Some((0x07, true)),
        b'&' => Some((0x08, true)), b'*' => Some((0x09, true)),
        b'(' => Some((0x0A, true)), b')' => Some((0x0B, true)),
        b'_' => Some((0x0C, true)), b'+' => Some((0x0D, true)),
        b':' => Some((0x27, true)), b'"' => Some((0x28, true)),
        b'<' => Some((0x33, true)), b'>' => Some((0x34, true)),
        b'?' => Some((0x35, true)), b'|' => Some((0x2B, true)),
        _ => None,
    }
}

/// One key press: make, settle, break, settle (4 chunks = 32768 instr
/// per phase). Shift is held around the key when needed.
fn press(m: &mut Machine, code: u8, shift: bool) {
    if shift {
        m.push_scancode(0x2A);
        run_chunks(m, 4);
    }
    m.push_scancode(code);
    run_chunks(m, 4);
    m.push_scancode(code | 0x80);
    run_chunks(m, 4);
    if shift {
        m.push_scancode(0xAA);
        run_chunks(m, 4);
    }
}

fn type_text(m: &mut Machine, text: &str) {
    for c in text.bytes() {
        let (code, shift) = scancode(c)
            .unwrap_or_else(|| panic!("no scancode for {c:#04x}"));
        press(m, code, shift);
    }
}

fn only_prompt(m: &Machine) -> bool {
    // After AUTOEXEC's CLS the whole screen is exactly "C:\>".
    let lines = screen_lines(m);
    lines.iter().filter(|l| !l.is_empty()).count() == 1
        && lines.iter().any(|l| l == "C:\\>")
}

fn write(path: &std::path::Path, data: &[u8]) {
    std::fs::write(path, data).unwrap_or_else(|e| panic!("write {path:?}: {e}"));
    println!("wrote {} ({} bytes)", path.display(), data.len());
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.len() != 3 {
        eprintln!("usage: snaptool <disk.img> <out_dir>");
        std::process::exit(2);
    }
    let disk = std::fs::read(&args[1]).expect("read disk image");
    let out_dir = std::path::PathBuf::from(&args[2]);
    std::fs::create_dir_all(&out_dir).expect("create out dir");
    println!("disk image: {} bytes (loaded as hard disk)", disk.len());

    // ---- boot to the cleared prompt ----
    let mut m = Machine::new();
    m.disk = disk;
    let boot_chunks = wait_until(&mut m, 40_000, "cleared C:\\> prompt",
                                 only_prompt);
    // settle ~2M instructions so the prompt is stable, then re-check
    run_chunks(&mut m, 244);
    assert!(only_prompt(&m), "prompt not stable after settle");
    println!("boot: prompt after {} instructions (+{} settle)",
             boot_chunks * CHUNK as u64, 244 * CHUNK as u64);
    dump(&m, "prompt");
    let state = m.snapshot();
    write(&out_dir.join("state.bin"), &state);
    write(&out_dir.join("screen.rgba"), &picture(&mut m));

    // ---- determinism: continuous vs restored, identical script ----
    let script = |mm: &mut Machine| -> u64 {
        let mut chunks = 0u64;
        // type_text uses fixed chunks; count them: 4 chunks/phase,
        // 2 phases unshifted, 4 shifted. Recompute from the string.
        for c in "ECHO SNAPSHOT-OK\n".bytes() {
            let (_, shift) = scancode(c).unwrap();
            chunks += if shift { 16 } else { 8 };
        }
        type_text(mm, "ECHO SNAPSHOT-OK\n");
        chunks += wait_until(mm, 20_000, "SNAPSHOT-OK output", |x| {
            screen_text(x).matches("SNAPSHOT-OK").count() >= 2
        });
        run_chunks(mm, 244);
        chunks + 244
    };
    let cont_chunks = script(&mut m);
    let cont_snap = m.snapshot();
    let mut restored = Machine::from_snapshot(&state)
        .unwrap_or_else(|e| panic!("restore state.bin failed: error {e}"));
    let rest_chunks = script(&mut restored);
    let rest_snap = restored.snapshot();
    println!("determinism: continuous {} chunks, restored {} chunks, \
              snapshot {} vs {} bytes",
             cont_chunks, rest_chunks, cont_snap.len(), rest_snap.len());
    if cont_snap != rest_snap {
        let first = cont_snap.iter().zip(&rest_snap)
            .position(|(a, b)| a != b);
        panic!("determinism check FAILED: snapshots differ, first diff at {first:?}");
    }
    assert_eq!(screen_text(&m), screen_text(&restored));
    println!("determinism: OK (byte-identical snapshots)");

    // ---- letter state, starting from the prompt snapshot ----
    let mut m = Machine::from_snapshot(&state)
        .unwrap_or_else(|e| panic!("restore for letter failed: error {e}"));
    type_text(&mut m, "COPY CON LETTER.TXT\n");
    wait_until(&mut m, 20_000, "COPY CON echo", |x| {
        screen_text(x).contains("COPY CON LETTER.TXT")
    });
    run_chunks(&mut m, 244);
    type_text(&mut m, "HELLO FROM INSIDE A PNG.\n");
    run_chunks(&mut m, 244);
    press(&mut m, 0x40, false);          // F6 = Ctrl-Z, ends COPY CON
    run_chunks(&mut m, 244);
    type_text(&mut m, "\n");             // Enter after ^Z
    wait_until(&mut m, 20_000, "prompt after COPY CON", |x| {
        screen_lines(x).iter().any(|l| l == "C:\\>")
    });
    run_chunks(&mut m, 244);
    type_text(&mut m, "CLS\n");            // clean screen for the sample
    wait_until(&mut m, 20_000, "prompt after CLS", only_prompt);
    run_chunks(&mut m, 244);
    type_text(&mut m, "TYPE LETTER.TXT");   // no Enter
    run_chunks(&mut m, 244);
    dump(&m, "letter (TYPE typed, not entered)");
    let letter_state = m.snapshot();
    write(&out_dir.join("letter_state.bin"), &letter_state);
    write(&out_dir.join("letter_screen.rgba"), &picture(&mut m));

    // ---- verify: Enter on the restored letter state shows the letter ----
    let mut v = Machine::from_snapshot(&letter_state)
        .unwrap_or_else(|e| panic!("restore letter_state failed: error {e}"));
    assert_eq!(screen_text(&v).matches("HELLO FROM INSIDE A PNG.").count(), 0,
               "letter text should not be on the cleared screen before Enter");
    type_text(&mut v, "\n");
    wait_until(&mut v, 20_000, "letter output after Enter", |x| {
        screen_text(x).matches("HELLO FROM INSIDE A PNG.").count() >= 1
    });
    run_chunks(&mut v, 244);
    dump(&v, "letter verification (after Enter)");
    let needle = b"HELLO FROM INSIDE A PNG.";
    assert!(v.disk.windows(needle.len()).any(|w| w == needle),
            "letter bytes not found on disk image in machine state");
    println!("letter verification: OK (Enter shows the letter; \
              letter bytes present on the in-state disk)");
    std::io::stdout().flush().unwrap();
}
