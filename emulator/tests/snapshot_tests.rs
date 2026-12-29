// Snapshot round-trip, corruption handling, and determinism checks.
use dos_png_emu::snapshot::*;
use dos_png_emu::Machine;

fn run(m: &mut Machine, chunks: u32) {
    for _ in 0..chunks {
        m.run(8192, 248);
    }
}

#[test]
fn roundtrip_fresh_machine() {
    let mut m = Machine::new();
    run(&mut m, 10);
    let snap = m.snapshot();
    let mut restored = Machine::from_snapshot(&snap).expect("restore");
    // re-serializing the restored machine gives identical bytes
    assert_eq!(restored.snapshot(), snap);
    // and both continue identically under scripted keys
    for mm in [&mut m, &mut restored] {
        mm.push_scancode(0x1E); // 'a' make
        run(mm, 20);
        mm.push_scancode(0x9E); // 'a' break
        run(mm, 50);
    }
    assert_eq!(m.snapshot(), restored.snapshot());
}

#[test]
fn corrupt_inputs_are_errors_not_panics() {
    let m = Machine::new();
    let snap = m.snapshot();
    assert_eq!(Machine::from_snapshot(&[]).err(), Some(ERR_TRUNCATED));
    assert_eq!(Machine::from_snapshot(&snap[..10]).err(),
               Some(ERR_TRUNCATED));
    assert_eq!(Machine::from_snapshot(&snap[..snap.len() - 1]).err(),
               Some(ERR_TRUNCATED));
    let mut bad = snap.clone();
    bad[0] = b'X';
    assert_eq!(Machine::from_snapshot(&bad).err(), Some(ERR_MAGIC));
    let mut bad = snap.clone();
    bad[8] = 99; // version
    assert_eq!(Machine::from_snapshot(&bad).err(), Some(ERR_VERSION));
    let mut bad = snap.clone();
    let n = bad.len();
    bad[n - 1] ^= 0xFF; // payload byte -> CRC mismatch
    assert_eq!(Machine::from_snapshot(&bad).err(), Some(ERR_CRC));
    let mut bad = snap.clone();
    bad.push(0);
    assert_eq!(Machine::from_snapshot(&bad).err(), Some(ERR_TRAILING));
    // every single-byte corruption of the header area is an error
    for i in 0..20 {
        let mut bad = snap.clone();
        bad[i] ^= 0xFF;
        assert!(Machine::from_snapshot(&bad).is_err(), "byte {i}");
    }
}

#[test]
fn snapshot_is_sparse_for_fresh_machine() {
    let m = Machine::new();
    let snap = m.snapshot();
    // 16 MiB RAM + 256 KiB VGA, mostly zero: far below the raw size.
    assert!(snap.len() < 64 * 1024, "snapshot {} bytes", snap.len());
}

#[test]
fn everything_that_is_saved_comes_back() {
    // Another value in every byte of the front part (the processor) and the last part (devices), then there and back
    let mut m = Machine::new();
    m.disk = vec![7; 10_000];
    m.kbd_queue.extend([1, 2, 3]);
    m.wait_until = Some(5);
    m.mouse.x = -3;
    for (port, v) in [(0x388, 0x20), (0x389, 0xFF), (0x388, 0xA0), (0x389, 0x44), (0x388, 0xB0), (0x389, 0x32)] { m.sound_write(port, v); }
    run(&mut m, 3);
    let snap = m.snapshot();
    let back = Machine::from_snapshot(&snap).unwrap();
    assert_eq!((back.disk.len(), back.kbd_queue.len(), back.wait_until, back.mouse.x), (10_000, m.kbd_queue.len(), Some(5), -3));
    assert_eq!(back.snapshot(), snap);
}
