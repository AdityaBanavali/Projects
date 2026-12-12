import type { DhtBinding, PwmPulseMap, ToneFreqMap, UltrasonicBinding, WaveformSample } from '../types/circuit';

export const PWM_PIN_SET = new Set(['3', '5', '6', '9', '10', '11']);

export class PwmPulseDecoder {
  private lastHigh = new Map<string, boolean>();
  private risingCycles = new Map<string, number>();

  onPinEdge(pin: string, isHigh: boolean, cycles: number, clockHz: number): number | null {
    if (!PWM_PIN_SET.has(pin)) return null;
    const prev = this.lastHigh.get(pin) ?? false;
    this.lastHigh.set(pin, isHigh);
    if (!prev && isHigh) { this.risingCycles.set(pin, cycles); return null; }
    if (prev && !isHigh) {
      const start = this.risingCycles.get(pin);
      this.risingCycles.delete(pin);
      if (start === undefined || cycles <= start) return null;
      const us = ((cycles - start) / clockHz) * 1_000_000;
      if (us >= 400 && us <= 2600) return Math.round(us);
    }
    return null;
  }
}

export class UltrasonicEchoTracker {
  private sensors: UltrasonicBinding[] = [];
  private lastHigh = new Map<string, boolean>();
  private riseCycles = new Map<string, number>();

  setSensors(sensors: UltrasonicBinding[]): void { this.sensors = sensors; }

  onPinEdge(pin: string, isHigh: boolean, cycles: number, clockHz: number): Array<{ echoPin: string; delayCycles: number; widthCycles: number }> {
    const matching = this.sensors.filter((s) => s.trigPin === pin);
    if (matching.length === 0) return [];
    const prev = this.lastHigh.get(pin) ?? false;
    this.lastHigh.set(pin, isHigh);
    if (!prev && isHigh) { this.riseCycles.set(pin, cycles); return []; }
    if (prev && !isHigh) {
      const start = this.riseCycles.get(pin);
      this.riseCycles.delete(pin);
      if (start === undefined || cycles <= start) return [];
      if (((cycles - start) / clockHz) * 1_000_000 < 9.5) return [];
      const delayCycles = Math.round((200 / 1_000_000) * clockHz);
      return matching.map((s) => ({ echoPin: s.echoPin, delayCycles, widthCycles: Math.max(1, Math.round(((s.distanceCm * 58) / 1_000_000) * clockHz)) }));
    }
    return [];
  }
}

export class ToneTracker {
  private lastHigh = new Map<string, boolean>();
  private lastRise = new Map<string, number>();
  private activeFreq = new Map<string, number>();

  onPinEdge(pin: string, isHigh: boolean, cycles: number, clockHz: number): void {
    const prev = this.lastHigh.get(pin) ?? false;
    this.lastHigh.set(pin, isHigh);
    if (!prev && isHigh) {
      const prevRise = this.lastRise.get(pin);
      this.lastRise.set(pin, cycles);
      if (prevRise !== undefined && cycles > prevRise) {
        const freq = Math.round(clockHz / (cycles - prevRise));
        if (freq >= 50 && freq <= 15000) this.activeFreq.set(pin, freq);
      }
    }
  }

  sampleTones(cycles: number, clockHz: number): ToneFreqMap {
    const out: ToneFreqMap = {};
    for (const [pin, freq] of this.activeFreq) {
      const last = this.lastRise.get(pin) ?? 0;
      if ((cycles - last) / clockHz > 0.06) { this.activeFreq.delete(pin); out[pin] = 0; }
      else out[pin] = freq;
    }
    return out;
  }
}

export class Dht22Tracker {
  private sensors: DhtBinding[] = [];
  private lowStart = new Map<string, number>();
  private lastHigh = new Map<string, boolean>();

  setSensors(sensors: DhtBinding[]): void { this.sensors = sensors; }

  onPinEdge(pin: string, isHigh: boolean, cycles: number, clockHz: number): Array<{ pin: string; value: boolean; delayCycles: number }> {
    const sensor = this.sensors.find((s) => s.pin === pin);
    if (!sensor) return [];
    const prev = this.lastHigh.get(pin) ?? true;
    this.lastHigh.set(pin, isHigh);
    if (prev && !isHigh) { this.lowStart.set(pin, cycles); return []; }
    if (!prev && isHigh) {
      const start = this.lowStart.get(pin);
      this.lowStart.delete(pin);
      if (start === undefined || ((cycles - start) / clockHz) * 1_000_000 < 500) return [];
      const hum = Math.round(sensor.humidity * 10);
      const tRaw = Math.round(Math.abs(sensor.tempC) * 10) | (sensor.tempC < 0 ? 0x8000 : 0);
      const bytes = [(hum >> 8) & 0xff, hum & 0xff, (tRaw >> 8) & 0xff, tRaw & 0xff];
      bytes.push((bytes[0] + bytes[1] + bytes[2] + bytes[3]) & 0xff);
      const us = (u: number) => Math.round((u / 1_000_000) * clockHz);
      const evts: Array<{ pin: string; value: boolean; delayCycles: number }> = [];
      let t = 30;
      evts.push({ pin, value: false, delayCycles: us(t) }); t += 80;
      evts.push({ pin, value: true, delayCycles: us(t) }); t += 80;
      for (const b of bytes) {
        for (let bit = 7; bit >= 0; bit--) {
          evts.push({ pin, value: false, delayCycles: us(t) }); t += 50;
          evts.push({ pin, value: true, delayCycles: us(t) }); t += (b & (1 << bit)) ? 70 : 26;
        }
      }
      evts.push({ pin, value: false, delayCycles: us(t) }); t += 50;
      evts.push({ pin, value: true, delayCycles: us(t) });
      return evts;
    }
    return [];
  }
}

export class NeoPixelTracker {
  private lastHigh = new Map<string, boolean>();
  private riseCycle = new Map<string, number>();
  private bits = new Map<string, number[]>();

  onPinEdge(pin: string, isHigh: boolean, cycles: number, clockHz: number): [number, number, number] | null {
    const prev = this.lastHigh.get(pin) ?? false;
    this.lastHigh.set(pin, isHigh);
    if (!prev && isHigh) {
      const last = this.riseCycle.get(pin);
      if (last !== undefined && ((cycles - last) / clockHz) * 1_000_000 > 50) this.bits.set(pin, []);
      this.riseCycle.set(pin, cycles);
      return null;
    }
    if (prev && !isHigh) {
      const start = this.riseCycle.get(pin);
      if (start === undefined) return null;
      const us = ((cycles - start) / clockHz) * 1_000_000;
      if (us > 5) return null;
      const arr = this.bits.get(pin) ?? [];
      arr.push(us > 0.55 ? 1 : 0);
      this.bits.set(pin, arr);
      if (arr.length === 24) {
        const readByte = (off: number) => arr.slice(off, off + 8).reduce((acc, b) => (acc << 1) | b, 0);
        return [readByte(8), readByte(0), readByte(16)];
      }
    }
    return null;
  }
}

export class WaveformRingBuffer {
  private buf: WaveformSample[];
  private head = 0;
  private count = 0;
  private pending: WaveformSample[] = [];
  private lastLevel = new Map<string, boolean>();
  private capacity: number;

  constructor(capacity = 2048) {
    this.capacity = capacity;
    this.buf = new Array<WaveformSample>(capacity);
  }

  record(pin: string, high: boolean, cycle: number): void {
    if (this.lastLevel.get(pin) === high) return;
    this.lastLevel.set(pin, high);
    const sample: WaveformSample = { pin, high, cycle };
    this.buf[this.head] = sample;
    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
    if (this.pending.length < 512) this.pending.push(sample);
  }

  drainPending(): WaveformSample[] {
    if (this.pending.length === 0) return [];
    const batch = this.pending;
    this.pending = [];
    return batch;
  }

  snapshot(): WaveformSample[] {
    const out: WaveformSample[] = [];
    const start = (this.head - this.count + this.capacity) % this.capacity;
    for (let i = 0; i < this.count; i++) out.push(this.buf[(start + i) % this.capacity]);
    return out;
  }
}

export type { PwmPulseMap };
