use std::time::Duration;
use tauri::image::Image;

const IDLE: usize = 7;
const FULL: usize = 6;
const CROUCH: usize = 8;
const LIFT: usize = 9;
const BITE: &[usize] = &[0, 1, 2, 3, 4, 5];
// Swallow while the mouth is closed, then finish opening it before the next token.
const GULP: &[usize] = &[0, 1, 2, 3, CROUCH, FULL, LIFT, FULL, 4, 5];
const FAST: u64 = 10_000_000;

// The three full sprites share a flat band across the belly (rows 16–18).
// Compress/extend it once at setup so the feet stay planted and pixels stay crisp.
pub fn with_bounce(icons: [Image<'static>; 8]) -> Vec<Image<'static>> {
    let mut frames = Vec::from(icons);
    for offset in [2, -1] {
        let pose = &frames[FULL];
        let mut pixels = pose.rgba().to_vec();
        let stride = pose.width() as usize * 4;
        for y in 0..18 {
            let row = &mut pixels[y * stride..(y + 1) * stride];
            if let Some(src) = y.checked_add_signed(-offset) {
                row.copy_from_slice(&pose.rgba()[src * stride..(src + 1) * stride]);
            } else {
                row.fill(0);
            }
        }
        frames.push(Image::new_owned(pixels, pose.width(), pose.height()));
    }
    frames
}

#[derive(Default)]
pub struct Animation {
    step: usize,
    fast_bites: u8,
    gulp: bool,
}

impl Animation {
    pub fn tick(&mut self, rate: u64) -> (usize, Duration) {
        if rate == 0 {
            *self = Self::default();
            return (IDLE, Duration::from_millis(500));
        }
        if self.step == 0 {
            self.gulp = rate >= FAST && self.fast_bites == 9;
            self.fast_bites = if rate < FAST || self.gulp {
                0
            } else {
                self.fast_bites + 1
            };
        }
        let sequence = if self.gulp { GULP } else { BITE };
        let frame = sequence[self.step];
        self.step = (self.step + 1) % sequence.len();
        let ms = match frame {
            CROUCH => 80,
            FULL => 100,
            LIFT => 120,
            _ if rate >= FAST => 110,
            _ if rate >= 1_000_000 => 180,
            _ => 300,
        };
        (frame, Duration::from_millis(ms))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn speed_changes_do_not_truncate_a_bite() {
        let mut animation = Animation::default();
        for i in 0..150 {
            let rate = if i % 11 < 5 { 999_999 } else { FAST - 1 };
            assert_eq!(animation.tick(rate).0, i % 6);
        }
        for _ in 0..9 * 6 + 5 {
            animation.tick(FAST);
        }
        for frame in [FULL, LIFT, FULL, 4, 5, 0] {
            assert_eq!(animation.tick(1).0, frame);
        }
        assert_eq!(animation.tick(0).0, IDLE);
        assert_eq!(animation.tick(FAST).0, 0);
    }
}
