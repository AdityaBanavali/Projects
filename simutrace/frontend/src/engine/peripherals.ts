import type {
  AnalogVoltageMap, DiagramJson, DhtBinding, PinStateMap,
  PwmPulseMap, ToneFreqMap, UltrasonicBinding, WaveformSample,
} from '../types/circuit';
import { DisjointSet, isBoardType } from './netlist';
import { PWM_PIN_SET } from './signalTrackers';

const ANALOG_PINS = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'] as const;
const MCU_GPIO_PINS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', ...ANALOG_PINS] as const;

export function computeChannelStats(samples: readonly WaveformSample[], winStart: number, winEnd: number, clockHz: number) {
  let state = false;
  const rises: number[] = [];
  let highCycles = 0;
  let cursor = winStart;
  for (const s of samples) {
    if (s.cycle <= winStart) { state = s.high; continue; }
    if (s.cycle > winEnd) break;
    if (state) highCycles += s.cycle - cursor;
    if (!state && s.high) rises.push(s.cycle);
    state = s.high;
    cursor = s.cycle;
  }
  if (state && winEnd > cursor) highCycles += winEnd - cursor;
  const span = Math.max(1, winEnd - winStart);
  const dutyPct = Math.round((highCycles / span) * 100);
  const freqHz = rises.length >= 2 && rises[rises.length - 1] > rises[0]
    ? Math.round((clockHz * (rises.length - 1)) / (rises[rises.length - 1] - rises[0]))
    : 0;
  return { freqHz, dutyPct };
}

export function pulseWidthToAngle(pulseUs: number): number {
  return Math.round(((Math.min(2000, Math.max(1000, pulseUs)) - 1000) / 1000) * 180);
}

function buildNets(diagram: DiagramJson, pressedParts: Record<string, boolean>): DisjointSet {
  const uf = new DisjointSet();
  for (const [from, to] of diagram.connections) uf.union(from, to);
  for (const part of diagram.parts) {
    if (part.type === 'pushbutton') {
      uf.union(`${part.id}:1.l`, `${part.id}:1.r`);
      uf.union(`${part.id}:2.l`, `${part.id}:2.r`);
      if (pressedParts[part.id]) uf.union(`${part.id}:1.l`, `${part.id}:2.l`);
    } else if (part.type === 'slide-switch') {
      uf.union(`${part.id}:2`, `${part.id}:${Number(part.attrs?.value ?? 0) === 1 ? '3' : '1'}`);
    }
  }
  return uf;
}

function powered(wired: Set<string>, pins: PinStateMap, vcc: string, gnd: string): boolean {
  return (!wired.has(vcc) || pins[vcc] === true) && (!wired.has(gnd) || pins[gnd] === false);
}

export function resolvePeripherals(
  diagram: DiagramJson,
  pinStates: PinStateMap,
  pwmPulses: PwmPulseMap,
  toneMap: ToneFreqMap,
  pressedParts: Record<string, boolean>,
) {
  const uf = buildNets(diagram, pressedParts);
  const wired = new Set(diagram.connections.flatMap(([a, b]) => [a, b]));
  const netToPin = new Map<string, string>();
  const netPulse = new Map<string, number>();
  const netTone = new Map<string, number>();

  for (const b of diagram.parts.filter((p) => isBoardType(p.type))) {
    for (const pin of MCU_GPIO_PINS) {
      const net = uf.find(`${b.id}:${pin}`);
      netToPin.set(net, pin);
      if (pwmPulses[pin] !== undefined) netPulse.set(net, pwmPulses[pin]);
      if (toneMap[pin]) netTone.set(net, toneMap[pin]);
    }
  }

  const servoAngles: Record<string, number> = {};
  const buzzerActive: Record<string, boolean> = {};
  const ultrasonic: UltrasonicBinding[] = [];
  const dht: DhtBinding[] = [];
  const analog: AnalogVoltageMap = {};
  let maxToneHz = 0;

  for (const p of diagram.parts) {
    if (p.type === 'servo') {
      const ok = powered(wired, pinStates, `${p.id}:V+`, `${p.id}:GND`);
      const pulse = netPulse.get(uf.find(`${p.id}:PWM`));
      servoAngles[p.id] = ok && pulse !== undefined ? pulseWidthToAngle(pulse) : 0;
    } else if (p.type === 'buzzer') {
      const f = netTone.get(uf.find(`${p.id}:1`)) || netTone.get(uf.find(`${p.id}:2`)) || 0;
      const dc = pinStates[`${p.id}:1`] !== undefined && pinStates[`${p.id}:2`] !== undefined && pinStates[`${p.id}:1`] !== pinStates[`${p.id}:2`];
      buzzerActive[p.id] = f > 0 || dc;
      if (f > maxToneHz) maxToneHz = f;
    } else if (p.type === 'ultrasonic' && powered(wired, pinStates, `${p.id}:VCC`, `${p.id}:GND`)) {
      const trigPin = netToPin.get(uf.find(`${p.id}:TRIG`));
      const echoPin = netToPin.get(uf.find(`${p.id}:ECHO`));
      if (trigPin && echoPin) ultrasonic.push({ id: p.id, trigPin, echoPin, distanceCm: Math.min(400, Math.max(2, Number(p.attrs?.distance ?? 100))) });
    } else if (p.type === 'dht22' && powered(wired, pinStates, `${p.id}:VCC`, `${p.id}:GND`)) {
      const pin = netToPin.get(uf.find(`${p.id}:SDA`));
      if (pin) dht.push({ id: p.id, pin, tempC: Number(p.attrs?.temp ?? 24), humidity: Number(p.attrs?.humidity ?? 50) });
    } else if (p.type === 'potentiometer') {
      const pin = netToPin.get(uf.find(`${p.id}:SIG`));
      if (pin && ANALOG_PINS.includes(pin as (typeof ANALOG_PINS)[number])) analog[pin] = (Math.min(1023, Math.max(0, Number(p.attrs?.value ?? 512))) / 1023) * 5;
    } else if (p.type === 'photoresistor') {
      const pin = netToPin.get(uf.find(`${p.id}:AO`));
      if (pin && ANALOG_PINS.includes(pin as (typeof ANALOG_PINS)[number])) analog[pin] = (Math.min(1023, Math.max(0, Number(p.attrs?.lux ?? 512))) / 1023) * 5;
    }
  }
  return { servoAngles, buzzerActive, ultrasonic, dht, analog, maxToneHz, pwmPins: PWM_PIN_SET };
}

let audioCtx: AudioContext | null = null;
let osc: OscillatorNode | null = null;

export function syncBuzzerAudio(freqHz: number): void {
  if (typeof window === 'undefined') return;
  if (freqHz <= 0) {
    if (osc) { try { osc.stop(); osc.disconnect(); } catch {} osc = null; }
    return;
  }
  if (!audioCtx) audioCtx = new AudioContext();
  if (audioCtx.state === 'suspended') void audioCtx.resume();
  if (!osc) {
    osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    gain.gain.value = 0.05;
    osc.type = 'square';
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
  }
  osc.frequency.setValueAtTime(freqHz, audioCtx.currentTime);
}
