import {
  AVRADC, AVRIOPort, AVRTimer, AVRTWI, AVRUSART, CPU, PinState, adcConfig, avrInstruction,
  portBConfig, portCConfig, portDConfig, timer0Config, timer1Config, timer2Config, twiConfig, usart0Config,
} from 'avr8js';
import { I2cDisplayController, parseIntelHex } from '../engine/i2cDevices';
import { Dht22Tracker, NeoPixelTracker, PwmPulseDecoder, ToneTracker, UltrasonicEchoTracker, WaveformRingBuffer } from '../engine/signalTrackers';
import type { AnalogVoltageMap, AvrRegisters, McuPinMap, McuPinMode, PinStateMap, PwmPulseMap, SimCommand, SimEvent } from '../types/circuit';

const DEFAULT_CLOCK_HZ = 16_000_000;
const SRAM_BYTES = 0x800;
const FRAME_MS = 16;
const MAX_FRAME_DELTA_MS = 50;

const PORT_DEFINITIONS = [
  [portBConfig, ['8', '9', '10', '11', '12', '13']],
  [portCConfig, ['A0', 'A1', 'A2', 'A3', 'A4', 'A5']],
  [portDConfig, ['0', '1', '2', '3', '4', '5', '6', '7']],
] as const;

interface SimRuntime {
  cpu: CPU;
  adc: AVRADC;
  i2c: I2cDisplayController;
  clockHz: number;
  lastTimestamp: number;
  timerId: number | null;
  paused: boolean;
  skipPcOnce: number;
  pinTargets: Map<string, { port: AVRIOPort; bit: number }>;
  pwmDecoder: PwmPulseDecoder;
  toneTracker: ToneTracker;
  neoTracker: NeoPixelTracker;
  waveformRing: WaveformRingBuffer;
  lastPins: McuPinMap;
  pendingPins: McuPinMap;
  pendingPwm: PwmPulseMap;
  pendingNeo: Record<string, [number, number, number]>;
  serialBuffer: string;
}

let runtime: SimRuntime | null = null;
let lastHex = '';
let lastClockHz = DEFAULT_CLOCK_HZ;
const externalInputs: PinStateMap = {};
const externalAnalog: AnalogVoltageMap = {};
const ultrasonicTracker = new UltrasonicEchoTracker();
const dhtTracker = new Dht22Tracker();
let activeBreakpoints = new Set<number>();

function toPinMode(state: PinState): McuPinMode {
  if (state === PinState.High) return 'high';
  if (state === PinState.Low) return 'low';
  return state === PinState.InputPullUp ? 'pullup' : 'input';
}

function readRegisters(cpu: CPU): AvrRegisters {
  return {
    PORTB: cpu.data[portBConfig.PORT],
    PORTC: cpu.data[portCConfig.PORT],
    PORTD: cpu.data[portDConfig.PORT],
    DDRB: cpu.data[portBConfig.DDR],
    PC: cpu.pc,
    SP: cpu.SP,
  };
}

function postEvent(event: SimEvent): void { self.postMessage(event); }

function stopRuntime(): void {
  if (!runtime) return;
  if (runtime.timerId !== null) self.clearTimeout(runtime.timerId);
  runtime = null;
}

function attachPortListener(port: AVRIOPort, pinNames: readonly string[], sim: SimRuntime): void {
  for (let bit = 0; bit < pinNames.length; bit++) {
    const name = pinNames[bit];
    sim.pinTargets.set(name, { port, bit });
    if (externalInputs[name] !== undefined) port.setPin(bit, externalInputs[name]);
  }
  const syncPins = () => {
    for (let bit = 0; bit < pinNames.length; bit++) {
      const name = pinNames[bit];
      const mode = toPinMode(port.pinState(bit));
      const isHigh = mode === 'high';
      const pulseUs = sim.pwmDecoder.onPinEdge(name, isHigh, sim.cpu.cycles, sim.clockHz);
      if (pulseUs !== null) sim.pendingPwm[name] = pulseUs;
      sim.toneTracker.onPinEdge(name, isHigh, sim.cpu.cycles, sim.clockHz);
      sim.waveformRing.record(name, isHigh, sim.cpu.cycles);
      const rgb = sim.neoTracker.onPinEdge(name, isHigh, sim.cpu.cycles, sim.clockHz);
      if (rgb) sim.pendingNeo[name] = rgb;
      for (const echo of ultrasonicTracker.onPinEdge(name, isHigh, sim.cpu.cycles, sim.clockHz)) {
        const tgt = sim.pinTargets.get(echo.echoPin);
        if (!tgt) continue;
        sim.cpu.addClockEvent(() => tgt.port.setPin(tgt.bit, true), echo.delayCycles);
        sim.cpu.addClockEvent(() => tgt.port.setPin(tgt.bit, false), echo.delayCycles + echo.widthCycles);
      }
      for (const d of dhtTracker.onPinEdge(name, isHigh || mode === 'pullup', sim.cpu.cycles, sim.clockHz)) {
        const tgt = sim.pinTargets.get(d.pin);
        if (tgt) sim.cpu.addClockEvent(() => tgt.port.setPin(tgt.bit, d.value), d.delayCycles);
      }
      if (sim.lastPins[name] !== mode) { sim.lastPins[name] = mode; sim.pendingPins[name] = mode; }
    }
  };
  syncPins();
  port.addListener(syncPins);
}

function flushBatch(sim: SimRuntime, force = false): void {
  if (sim.serialBuffer.length > 0) { postEvent({ type: 'SERIAL_OUT', data: sim.serialBuffer }); sim.serialBuffer = ''; }
  const lcd = sim.i2c.consumeLcd(); if (lcd) postEvent({ type: 'LCD_UPDATE', state: lcd });
  const oled = sim.i2c.consumeOled(); if (oled) postEvent({ type: 'OLED_UPDATE', buffer: oled });
  const tones = sim.toneTracker.sampleTones(sim.cpu.cycles, sim.clockHz);
  const waveSamples = sim.waveformRing.drainPending();
  if (waveSamples.length > 0) postEvent({ type: 'WAVEFORM_DATA', samples: waveSamples, cycle: sim.cpu.cycles });
  const hasPins = Object.keys(sim.pendingPins).length > 0;
  const hasPwm = Object.keys(sim.pendingPwm).length > 0;
  const hasTones = Object.keys(tones).length > 0;
  const hasNeo = Object.keys(sim.pendingNeo).length > 0;
  if (!force && !hasPins && !hasPwm && !hasTones && !hasNeo) return;
  const { pendingPins: pins, pendingPwm, pendingNeo } = sim;
  sim.pendingPins = {}; sim.pendingPwm = {}; sim.pendingNeo = {};
  postEvent({ type: 'state', running: true, pins, pwm: hasPwm ? pendingPwm : undefined, tones: hasTones ? tones : undefined, neopixels: hasNeo ? pendingNeo : undefined, cycles: sim.cpu.cycles });
}

function scheduleNextFrame(sim: SimRuntime): void {
  sim.timerId = self.setTimeout(() => {
    if (runtime !== sim || sim.paused) return;
    const now = performance.now();
    const deltaMs = Math.min(Math.max(now - sim.lastTimestamp, 0), MAX_FRAME_DELTA_MS);
    sim.lastTimestamp = now;
    const targetCycles = sim.cpu.cycles + (deltaMs / 1000) * sim.clockHz;
    while (sim.cpu.cycles < targetCycles) {
      if (sim.skipPcOnce === sim.cpu.pc) sim.skipPcOnce = -1;
      else if (activeBreakpoints.has(sim.cpu.pc)) {
        sim.paused = true;
        flushBatch(sim, true);
        postEvent({ type: 'DEBUG_PAUSED', pc: sim.cpu.pc, regs: readRegisters(sim.cpu) });
        return;
      }
      avrInstruction(sim.cpu);
      sim.cpu.tick();
    }
    flushBatch(sim);
    scheduleNextFrame(sim);
  }, FRAME_MS);
}

function startSimulation(hex: string, clockHz = DEFAULT_CLOCK_HZ): void {
  stopRuntime();
  lastHex = hex;
  lastClockHz = clockHz;
  const cpu = new CPU(parseIntelHex(hex), SRAM_BYTES);
  const adc = new AVRADC(cpu, adcConfig);
  for (const [pin, v] of Object.entries(externalAnalog)) {
    const ch = Number(pin.slice(1));
    if (!Number.isNaN(ch)) adc.channelValues[ch] = v;
  }
  new AVRTimer(cpu, timer0Config);
  new AVRTimer(cpu, timer1Config);
  new AVRTimer(cpu, timer2Config);
  const usart = new AVRUSART(cpu, usart0Config, clockHz);
  const twi = new AVRTWI(cpu, twiConfig, clockHz);
  const i2c = new I2cDisplayController(twi);
  twi.eventHandler = i2c;

  const sim: SimRuntime = {
    cpu, adc, i2c, clockHz, lastTimestamp: performance.now(), timerId: null, paused: false, skipPcOnce: -1,
    pinTargets: new Map(), pwmDecoder: new PwmPulseDecoder(), toneTracker: new ToneTracker(),
    neoTracker: new NeoPixelTracker(), waveformRing: new WaveformRingBuffer(), lastPins: {}, pendingPins: {}, pendingPwm: {}, pendingNeo: {}, serialBuffer: '',
  };
  usart.onByteTransmit = (byte) => { sim.serialBuffer += String.fromCharCode(byte); };
  for (const [config, pinNames] of PORT_DEFINITIONS) attachPortListener(new AVRIOPort(cpu, config), pinNames, sim);
  runtime = sim;
  flushBatch(sim, true);
  scheduleNextFrame(sim);
}

self.onmessage = (event: MessageEvent<SimCommand>) => {
  const command = event.data;
  try {
    if (command.type === 'start') { if (command.breakpointPcs) activeBreakpoints = new Set(command.breakpointPcs); return startSimulation(command.hex, command.clockHz ?? DEFAULT_CLOCK_HZ); }
    if (command.type === 'stop') { stopRuntime(); postEvent({ type: 'state', running: false, pins: {}, cycles: 0 }); return; }
    if (command.type === 'reset') { stopRuntime(); postEvent({ type: 'state', running: false, pins: {}, cycles: 0 }); if (lastHex) startSimulation(lastHex, lastClockHz); return; }
    if (command.type === 'SET_BREAKPOINTS') { activeBreakpoints = new Set(command.pcs); return; }
    if (command.type === 'CONTINUE' && runtime?.paused) { runtime.skipPcOnce = runtime.cpu.pc; runtime.paused = false; runtime.lastTimestamp = performance.now(); scheduleNextFrame(runtime); return; }
    if (command.type === 'STEP' && runtime?.paused) { avrInstruction(runtime.cpu); runtime.cpu.tick(); flushBatch(runtime, true); postEvent({ type: 'DEBUG_PAUSED', pc: runtime.cpu.pc, regs: readRegisters(runtime.cpu) }); return; }
    if (command.type === 'INPUT_PIN') { externalInputs[command.pin] = command.value; const t = runtime?.pinTargets.get(command.pin); t?.port.setPin(t.bit, command.value); return; }
    if (command.type === 'ANALOG_PIN') { externalAnalog[command.pin] = command.voltage; const ch = Number(command.pin.slice(1)); if (runtime && !Number.isNaN(ch)) runtime.adc.channelValues[ch] = command.voltage; return; }
    if (command.type === 'ULTRASONIC_CONFIG') { ultrasonicTracker.setSensors(command.sensors); return; }
    if (command.type === 'DHT_CONFIG') dhtTracker.setSensors(command.sensors);
  } catch (err) {
    stopRuntime();
    postEvent({ type: 'error', message: err instanceof Error ? err.message : 'Simulation worker error' });
  }
};
