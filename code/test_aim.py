# clap_timer.py - timestamp the first edge on each of three mic pins.
#
# Why not Pin.irq()? MicroPython hard-interrupt latency on the rp2 port is
# typically 15-25 us and has been measured up to 100 us, and two mics that fire
# close together get serviced one after the other. Both errors are the same
# size as the delays we are trying to measure (at most ~583 us).
#
# Instead, a @micropython.viper loop reads all GPIO inputs at once from the
# SIO GPIO_IN register (0xd0000004 on both RP2040 and RP2350) with interrupts
# off. Every pass of the loop takes the same time, so the loop counter IS the
# clock. calibrate() measures how many microseconds one pass takes.
#
# Polarity-agnostic: we record which pins CHANGED from their idle level, so it
# works whether your KY-037 boards pull DO low or high on sound.

import machine
import micropython
import time
from array import array

_GPIO_IN = 0xd0000004  # SIO GPIO_IN (documented for both chips)


@micropython.viper
def _capture(mask: int, idle: int, n_wait: int, out) -> int:
    # out[0..2] = first-edge loop count per mic (output)
    # out[3..5] = bit mask of mic 0, 1, 2      (input)
    # out[6]    = window length in loop passes  (input)
    gpio = ptr32(0xd0000004)
    buf = ptr32(out)
    b0 = buf[3]
    b1 = buf[4]
    b2 = buf[5]
    n = buf[6]
    # Phase 1: wait for any mic to change.
    seen = 0
    i = 0
    while i < n_wait:
        seen = (gpio[0] & mask) ^ idle
        if seen != 0:
            break
        i += 1
    if seen == 0:
        return 0
    if seen & b0:
        buf[0] = 0
    if seen & b1:
        buf[1] = 0
    if seen & b2:
        buf[2] = 0
    # Phase 2: timestamp every other mic's first change.
    t = 1
    while t < n:
        new = ((gpio[0] & mask) ^ idle) & (~seen)
        if new != 0:
            if new & b0:
                buf[0] = t
            if new & b1:
                buf[1] = t
            if new & b2:
                buf[2] = t
            seen = seen | new
            if seen == mask:
                return seen
        t += 1
    return seen


@micropython.viper
def _window_only(mask: int, idle: int, seen: int, out) -> int:
    # Same loop body as phase 2 above, used only to time one pass.
    gpio = ptr32(0xd0000004)
    buf = ptr32(out)
    b0 = buf[3]
    b1 = buf[4]
    b2 = buf[5]
    n = buf[6]
    t = 1
    while t < n:
        new = ((gpio[0] & mask) ^ idle) & (~seen)
        if new != 0:
            if new & b0:
                buf[0] = t
            if new & b1:
                buf[1] = t
            if new & b2:
                buf[2] = t
            seen = seen | new
            if seen == mask:
                return seen
        t += 1
    return seen


class ClapTimer:
    def __init__(self, pins, window_us=900, wait_chunk_ms=50):
        self.pins = [machine.Pin(p, machine.Pin.IN, machine.Pin.PULL_UP) for p in pins]
        self.bits = [1 << p for p in pins]
        self.mask = self.bits[0] | self.bits[1] | self.bits[2]
        self.out = array('i', [0, 0, 0, self.bits[0], self.bits[1], self.bits[2], 0])
        self.window_us = window_us
        self.wait_chunk_ms = wait_chunk_ms
        self.us_per_pass = None

    def idle_state(self):
        return machine.mem32[_GPIO_IN] & self.mask

    def calibrate(self, passes=200_000):
        """Time the phase-2 loop. Run once at startup (takes well under a second)."""
        self.out[6] = passes
        idle = self.idle_state()
        state = machine.disable_irq()
        t0 = time.ticks_us()
        _window_only(self.mask, idle, self.mask, self.out)   # seen == mask: nothing new can happen
        t1 = time.ticks_us()
        machine.enable_irq(state)
        self.us_per_pass = time.ticks_diff(t1, t0) / passes
        return self.us_per_pass

    def chatter_check(self, ms=1000):
        """Count idle-level changes in a quiet room. Nonzero = a pot is set too sensitive."""
        counts = [0, 0, 0]
        last = [p.value() for p in self.pins]
        end = time.ticks_add(time.ticks_ms(), ms)
        while time.ticks_diff(end, time.ticks_ms()) > 0:
            for i in range(3):
                v = self.pins[i].value()
                if v != last[i]:
                    counts[i] += 1
                    last[i] = v
        return counts

    def listen(self, timeout_ms=None):
        """Block until a clap. Returns (times_us list of 3, ok flag) or None on timeout.
        ok is False if not all three mics fired inside the window."""
        if self.us_per_pass is None:
            self.calibrate()
        n_window = int(self.window_us / self.us_per_pass)
        n_wait = int(self.wait_chunk_ms * 1000 / self.us_per_pass)
        start = time.ticks_ms()
        while True:
            idle = self.idle_state()
            self.out[0] = self.out[1] = self.out[2] = -1
            self.out[6] = n_window
            state = machine.disable_irq()
            seen = _capture(self.mask, idle, n_wait, self.out)
            machine.enable_irq(state)      # let USB and timers run between chunks
            if seen:
                times = [self.out[i] * self.us_per_pass if self.out[i] >= 0 else None
                         for i in range(3)]
                return times, seen == self.mask
            if timeout_ms is not None and time.ticks_diff(time.ticks_ms(), start) > timeout_ms:
                return None


# ---------------- localizer ----------------
import math
# localizer.py - turn three arrival times into a bearing.
# Pure Python (no hardware), so it runs on the Pico AND on a laptop for testing.
#
# Model (far field: the clapper is much farther away than the 20 cm array):
#   a mic at position p hears the clap  -(p . u) / c  earlier/later than the centre,
#   where u = (cos theta, sin theta) points toward the clapper.
# We only know arrival times up to a common offset, so we compare
# mean-removed measured times with mean-removed predicted times and pick the
# theta with the smallest squared error (least squares by grid search).



def speed_of_sound(temp_c):
    return 331.3 + 0.606 * temp_c          # m/s


class Localizer:
    def __init__(self, spacing_m, mic_bearings_deg, temp_c=21.0, offsets_us=(0.0, 0.0, 0.0)):
        c = speed_of_sound(temp_c)
        r = spacing_m / math.sqrt(3)        # centre-to-vertex distance of the triangle
        self.offsets = offsets_us
        self.max_delay_us = spacing_m / c * 1e6
        # Mic positions in metres
        self.px = [r * math.cos(math.radians(b)) for b in mic_bearings_deg]
        self.py = [r * math.sin(math.radians(b)) for b in mic_bearings_deg]
        self.k = 1e6 / c                    # metres -> microseconds of travel
        # Precompute predicted (mean-removed) delays for every whole degree.
        self.table = [self._predict(math.radians(d)) for d in range(360)]

    def _predict(self, theta):
        ux, uy = math.cos(theta), math.sin(theta)
        t = [-(self.px[i] * ux + self.py[i] * uy) * self.k for i in range(3)]
        m = (t[0] + t[1] + t[2]) / 3
        return (t[0] - m, t[1] - m, t[2] - m)

    @staticmethod
    def _err(pred, meas):
        e0 = pred[0] - meas[0]
        e1 = pred[1] - meas[1]
        e2 = pred[2] - meas[2]
        return e0 * e0 + e1 * e1 + e2 * e2

    def solve(self, times_us):
        """times_us: three arrival times in microseconds (any common offset).
        Returns (bearing_deg in [-180, 180), rms_residual_us)."""
        t = [times_us[i] - self.offsets[i] for i in range(3)]
        m = (t[0] + t[1] + t[2]) / 3
        meas = (t[0] - m, t[1] - m, t[2] - m)

        # Coarse search: 1 degree steps using the precomputed table.
        best_d, best_e = 0, 1e30
        for d in range(360):
            e = self._err(self.table[d], meas)
            if e < best_e:
                best_d, best_e = d, e

        # Fine search: 0.1 degree steps around the coarse answer.
        best_th = float(best_d)
        for i in range(-10, 11):
            th = best_d + i * 0.1
            e = self._err(self._predict(math.radians(th)), meas)
            if e < best_e:
                best_th, best_e = th, e

        rms = math.sqrt(best_e / 3)
        bearing = (best_th + 180.0) % 360.0 - 180.0
        return bearing, rms

    def plausible(self, times_us, slack_us=30):
        """Reject physically impossible delay sets (e.g. one mic was an echo)."""
        t = times_us
        lim = self.max_delay_us + slack_us
        return (abs(t[0] - t[1]) <= lim and abs(t[1] - t[2]) <= lim
                and abs(t[0] - t[2]) <= lim)

    def simulate(self, bearing_deg):
        """Arrival times a perfect array would see (for testing)."""
        p = self._predict(math.radians(bearing_deg))
        return [p[i] + self.offsets[i] for i in range(3)]


# ---------------- test: aim the servo at each clap ----------------
# Mics: mic 1 (GP2) = 0 deg (front), mic 2 (GP4) at 120 deg CCW, mic 3 (GP6) at 240 deg CCW.
# Servo: signal GP15 (physical pin 20), red to VBUS (pin 40), brown/black to GND.
# Mount the servo so that at CENTER_US its pointer aims at mic 1.

from machine import PWM, Pin

RADIUS_IN = 6.0
SPACING_M = RADIUS_IN * 0.0254 * 3 ** 0.5

SERVO_PIN = 15
CENTER_US = 1510      # pulse that points the servo straight at mic 1 (measured)
US_PER_DEG = 10.67    # measured: (2470 - 550) / 180
LIMIT_DEG = 80        # stay ~10 deg inside the end stops
REVERSE = True        # flip if the servo turns the wrong way
SETTLE_MS = 600       # don't listen while the servo moves (its noise triggers the mics)

servo = PWM(Pin(SERVO_PIN))
servo.freq(50)

ECHO_LOCKOUT_MS = 300 # ignore the room echo after a clap so one clap = one reading
HOLD = False          # False = stop pulses after each move so servo current noise can't trip the mics

def aim(deg):
    d = -deg if REVERSE else deg
    servo.duty_ns(int((CENTER_US + d * US_PER_DEG) * 1000))
    time.sleep_ms(SETTLE_MS)
    if not HOLD:
        servo.duty_ns(0)  # servo goes limp; turret stays put unless pushed

m = ClapTimer((2, 4, 6), window_us=900)
loc = Localizer(SPACING_M, (0.0, 120.0, 240.0))
print("us per pass:", m.calibrate())
print("chatter, servo off (want [0, 0, 0]):", m.chatter_check())
aim(0)
servo.duty_ns(int(CENTER_US * 1000))
print("chatter, servo holding:", m.chatter_check())
aim(0)

while True:
    print("Clap from 1-2 m away, above the mics...")
    times, ok = m.listen()
    t = ["--" if x is None else "%.0f" % x for x in times]
    if not ok or not loc.plausible(times):
        print("  times us:", t, "-> ignored")
        time.sleep_ms(ECHO_LOCKOUT_MS)   # let the clap's echoes die out
        continue
    bearing, resid = loc.solve(times)
    if abs(bearing) <= LIMIT_DEG:
        aim(bearing)
        print("  times us:", t, "-> bearing %.0f deg, aiming" % bearing)
    else:
        print("  times us:", t, "-> bearing %.0f deg, outside servo range" % bearing)
        time.sleep_ms(SETTLE_MS)
