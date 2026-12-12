import type { CircuitPart, DiagramJson, WireConnection } from '../types/circuit';
import type { ErcIssue } from './erc';
import { DisjointSet, isBoardType } from './netlist';
import { parseDiagramJson } from './shareLink';

export interface SketchRequirements {
  outputs: string[];
  inputs: Array<{ pin: string; pullup: boolean }>;
  servos: string[];
  analogs: string[];
  tones: string[];
  hasSerial: boolean;
}

const STRIP_COMMENTS = /\/\/.*?$|\/\*[\s\S]*?\*\//gm;
const CONST_RE = /(?:#define\s+|(?:const\s+)?(?:int|uint8_t|byte)\s+)(\w+)\s*=?\s*(A?\d+)\s*;?/g;
const SERVO_DECL_RE = /\bServo\s+(\w+)\s*;/g;
const SERVO_ATTACH_RE = /\b(\w+)\.attach\(\s*(A?\w+)/g;
const PINMODE_RE = /\bpinMode\(\s*(A?\w+)\s*,\s*(OUTPUT|INPUT_PULLUP|INPUT)\s*\)/g;
const ANALOG_RE = /\banalogRead\(\s*(A?\w+)\s*\)/g;
const TONE_RE = /\btone\(\s*(A?\w+)\s*,/g;

function resolvePin(token: string, symbols: Record<string, string>, analogHint = false): string | null {
  const raw = (symbols[token] ?? token).trim();
  if (/^A[0-5]$/.test(raw)) return raw;
  if (/^\d+$/.test(raw)) {
    const n = Number(raw);
    if (analogHint && n >= 0 && n <= 5) return `A${n}`;
    if (n >= 0 && n <= 13) return String(n);
  }
  return null;
}

export function parseSketchRequirements(code: string): SketchRequirements {
  const clean = code.replace(STRIP_COMMENTS, '');
  const symbols: Record<string, string> = {};
  for (const m of clean.matchAll(CONST_RE)) symbols[m[1]] = m[2];

  const servoVars = new Set(Array.from(clean.matchAll(SERVO_DECL_RE), (m) => m[1]));
  const servos: string[] = [];
  for (const m of clean.matchAll(SERVO_ATTACH_RE)) {
    if (!servoVars.has(m[1])) continue;
    const pin = resolvePin(m[2], symbols);
    if (pin && !servos.includes(pin)) servos.push(pin);
  }

  const tones: string[] = [];
  for (const m of clean.matchAll(TONE_RE)) {
    const pin = resolvePin(m[1], symbols);
    if (pin && !tones.includes(pin)) tones.push(pin);
  }

  const outputs: string[] = [];
  const inputs: Array<{ pin: string; pullup: boolean }> = [];
  for (const m of clean.matchAll(PINMODE_RE)) {
    const pin = resolvePin(m[1], symbols);
    if (!pin) continue;
    if (m[2] === 'OUTPUT' && !outputs.includes(pin)) outputs.push(pin);
    else if (m[2] !== 'OUTPUT' && !inputs.some((i) => i.pin === pin)) inputs.push({ pin, pullup: m[2] === 'INPUT_PULLUP' });
  }

  const analogs: string[] = [];
  for (const m of clean.matchAll(ANALOG_RE)) {
    const pin = resolvePin(m[1], symbols, true);
    if (pin && !analogs.includes(pin)) analogs.push(pin);
  }

  return { outputs, inputs, servos, analogs, tones, hasSerial: /\bSerial\.begin\b/.test(clean) };
}

export function buildDiagramFromCode(code: string): DiagramJson {
  const req = parseSketchRequirements(code);
  const parts: CircuitPart[] = [{ id: 'uno', type: 'arduino-uno', top: 130, left: 40 }];
  const connections: WireConnection[] = [];
  const used = new Set<string>();
  let slot = 0;
  const nextPos = () => {
    const col = Math.floor(slot / 3);
    const row = slot++ % 3;
    return { left: 380 + col * 200, top: 45 + row * 120 };
  };

  for (const pin of req.servos) {
    if (used.has(pin)) continue;
    used.add(pin);
    const { left, top } = nextPos();
    const sid = `servo${parts.length}`;
    parts.push({ id: sid, type: 'servo', top, left, attrs: { horn: 'single' } });
    connections.push(['uno:5V', `${sid}:V+`, '#ef4444', []], ['uno:GND.2', `${sid}:GND`, '#1e293b', []], [`uno:${pin}`, `${sid}:PWM`, '#eab308', []]);
  }
  for (const pin of req.tones) {
    if (used.has(pin)) continue;
    used.add(pin);
    const { left, top } = nextPos();
    const bid = `buz${parts.length}`;
    parts.push({ id: bid, type: 'buzzer', top, left });
    connections.push([`uno:${pin}`, `${bid}:1`, '#eab308', []], [`${bid}:2`, 'uno:GND.1', '#1e293b', []]);
  }
  for (const pin of req.outputs) {
    if (used.has(pin)) continue;
    used.add(pin);
    const { left, top } = nextPos();
    const rid = `r${parts.length}`;
    const lid = `led${parts.length}`;
    parts.push({ id: rid, type: 'resistor', top: top + 30, left, attrs: { value: '220' } });
    parts.push({ id: lid, type: 'led', top, left: left + 90, attrs: { color: 'red', label: `D${pin}` } });
    connections.push([`uno:${pin}`, `${rid}:1`, '#22c55e', []], [`${rid}:2`, `${lid}:A`, '#22c55e', []], [`${lid}:C`, 'uno:GND.1', '#1e293b', []]);
  }
  for (const { pin, pullup } of req.inputs) {
    if (used.has(pin)) continue;
    used.add(pin);
    const { left, top } = nextPos();
    const bid = `btn${parts.length}`;
    parts.push({ id: bid, type: 'pushbutton', top, left, attrs: { color: 'blue', label: `D${pin}` } });
    if (pullup) connections.push([`uno:${pin}`, `${bid}:1.l`, '#3b82f6', []], [`${bid}:2.l`, 'uno:GND.2', '#1e293b', []]);
    else {
      const rid = `r${parts.length}`;
      parts.push({ id: rid, type: 'resistor', top: top + 55, left, attrs: { value: '10000' } });
      connections.push(['uno:5V', `${bid}:1.l`, '#ef4444', []], [`${bid}:2.l`, `uno:${pin}`, '#3b82f6', []], [`uno:${pin}`, `${rid}:1`, '#3b82f6', []], [`${rid}:2`, 'uno:GND.2', '#1e293b', []]);
    }
  }
  for (const pin of req.analogs) {
    if (used.has(pin)) continue;
    used.add(pin);
    const { left, top } = nextPos();
    const pid = `pot${parts.length}`;
    parts.push({ id: pid, type: 'potentiometer', top, left, attrs: { value: 512 } });
    connections.push(['uno:5V', `${pid}:VCC`, '#ef4444', []], [`${pid}:SIG`, `uno:${pin}`, '#22c55e', []], ['uno:GND.3', `${pid}:GND`, '#1e293b', []]);
  }
  return { version: 1, author: 'SimuTrace', editor: 'simutrace', parts, connections };
}

export async function autoWireFromCode(code: string): Promise<{ diagram: DiagramJson; source: string }> {
  try {
    const res = await fetch('/api/autowire', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, use_ollama: true }) });
    if (res.ok) {
      const data = (await res.json()) as { diagram?: unknown; source?: string };
      if (data.diagram) return { diagram: parseDiagramJson(JSON.stringify(data.diagram)), source: data.source ?? 'backend' };
    }
  } catch {}
  return { diagram: buildDiagramFromCode(code), source: 'local-parser' };
}

export function checkWiringMismatches(code: string, diagram: DiagramJson, pressedParts: Record<string, boolean>): ErcIssue[] {
  const req = parseSketchRequirements(code);
  const uf = new DisjointSet();
  for (const [a, b] of diagram.connections) uf.union(a, b);
  for (const p of diagram.parts) {
    if (p.type === 'pushbutton') { uf.union(`${p.id}:1.l`, `${p.id}:1.r`); uf.union(`${p.id}:2.l`, `${p.id}:2.r`); if (pressedParts[p.id]) uf.union(`${p.id}:1.l`, `${p.id}:2.l`); }
    else if (p.type === 'resistor') uf.union(`${p.id}:1`, `${p.id}:2`);
  }
  const board = diagram.parts.find((p) => isBoardType(p.type));
  if (!board) return [{ id: 'mis-no-board', code: 'FLOATING_INPUT', severity: 'warning', message: 'No microcontroller board found in diagram.json.', wireIndices: [] }];

  const issues: ErcIssue[] = [];
  const wired = new Set(diagram.connections.flatMap(([a, b]) => [a, b]));
  const wiresForNet = (ep: string) => diagram.connections.reduce<number[]>((acc, [a, b], i) => (uf.find(a) === uf.find(ep) || uf.find(b) === uf.find(ep) ? [...acc, i] : acc), []);
  const hasPartOnNet = (ep: string, types: readonly string[]) => diagram.parts.some((p) => types.includes(p.type) && Array.from(wired).some((w) => w.startsWith(`${p.id}:`) && uf.find(w) === uf.find(ep)));

  for (const pin of req.servos) {
    if (!hasPartOnNet(`${board.id}:${pin}`, ['servo'])) issues.push({ id: `mis-srv-${pin}`, code: 'FLOATING_INPUT', severity: 'warning', message: `Sketch attaches Servo to pin ${pin}, but no servo is wired to ${board.id}:${pin}.`, partId: board.id, wireIndices: wiresForNet(`${board.id}:${pin}`) });
  }
  for (const pin of req.outputs) {
    if (!req.servos.includes(pin) && !wired.has(`${board.id}:${pin}`)) issues.push({ id: `mis-out-${pin}`, code: 'FLOATING_INPUT', severity: 'warning', message: `Sketch sets pin ${pin} as OUTPUT, but ${board.id}:${pin} is unwired in diagram.json.`, partId: board.id, wireIndices: [] });
  }
  for (const { pin } of req.inputs) {
    if (!wired.has(`${board.id}:${pin}`)) issues.push({ id: `mis-in-${pin}`, code: 'FLOATING_INPUT', severity: 'warning', message: `Sketch sets pin ${pin} as INPUT, but ${board.id}:${pin} is unwired in diagram.json.`, partId: board.id, wireIndices: [] });
  }
  for (const pin of req.analogs) {
    if (!hasPartOnNet(`${board.id}:${pin}`, ['potentiometer', 'photoresistor'])) issues.push({ id: `mis-ana-${pin}`, code: 'FLOATING_INPUT', severity: 'warning', message: `Sketch calls analogRead(${pin}), but no analog sensor/potentiometer is wired to ${board.id}:${pin}.`, partId: board.id, wireIndices: wiresForNet(`${board.id}:${pin}`) });
  }
  return issues;
}

export async function compileSketchApi(code: string): Promise<{ hex: string; lineMap: Record<number, number[]> } | { error: string }> {
  const res = await fetch('/api/compile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, fqbn: 'arduino:avr:uno' }) });
  const data = (await res.json()) as { success?: boolean; hex?: string | null; stderr?: string; detail?: string; line_map?: Record<string, number[]> };
  if (!res.ok || !data.success || !data.hex) return { error: data.stderr || data.detail || `Compilation failed (HTTP ${res.status})` };
  const lineMap: Record<number, number[]> = {};
  for (const [k, v] of Object.entries(data.line_map ?? {})) {
    const ln = Number(k);
    if (!Number.isNaN(ln) && Array.isArray(v)) lineMap[ln] = v;
  }
  return { hex: data.hex, lineMap };
}
