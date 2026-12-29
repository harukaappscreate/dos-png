// What the sound card remembers, for snapshot.rs. The tables of the FM chip are always the same.
use super::*;
use crate::{saved, snapshot::{Reader, State}};

impl State for Stage {
    fn save(&self, w: &mut Vec<u8>) { w.push(*self as u8); }
    fn load(&mut self, r: &mut Reader) -> Result<(), u32> {
        let mut v = 0u8; v.load(r)?;
        *self = *[Stage::Off, Stage::Attack, Stage::Decay, Stage::Sustain, Stage::Release].get(v as usize).ok_or(crate::snapshot::ERR_VALUE)?;
        Ok(())
    }
}
saved!(Op { am vib hold ksr mult ksl tl ar dr sl rr wave phase level stage out last } without {});
saved!(Channel { fnum block on fb add op } without {});
saved!(Opl { ch reg clock deep_am deep_vib waves note_sel timer timer_on timer_reload timer_us timer_mask status } without { log_sin exp });
saved!(Blaster { out command need args reset rate block left playing auto speaker level frac test } without {});
saved!(Dma { base addr count base_addr base_count high mode mask } without {});
saved!(Sound { opl sb dma frac beep us } without { out });
