import type { DiagramJson, McuPinMap } from '../types/circuit';
import { DisjointSet, isBoardType } from './netlist';

export type ErcSeverity = 'error' | 'warning';

export interface ErcIssue {
  id: string;
  code: 'SHORT_CIRCUIT' | 'LED_NO_RESISTOR' | 'FLOATING_INPUT';
  severity: ErcSeverity;
  message: string;
  partId?: string;
  wireIndices: number[];
}

export interface ErcReport {
  issues: ErcIssue[];
  partIssues: Record<string, ErcIssue[]>;
  wireIssues: Record<number, ErcIssue[]>;
  hasShortCircuit: boolean;
  shortMessage: string | null;
}

const HIGH_RAILS = new Set(['5V', '5V.2', '3.3V', '3V3']);
const GND_RAILS = new Set(['GND.1', 'GND.2', 'GND.3', 'GND']);

function buildConductiveNets(diagram: DiagramJson, pressedParts: Record<string, boolean>): DisjointSet {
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

function wiresOnNet(diagram: DiagramJson, uf: DisjointSet, netRoot: string): number[] {
  const indices: number[] = [];
  diagram.connections.forEach(([from, to], idx) => {
    if (uf.find(from) === netRoot || uf.find(to) === netRoot) indices.push(idx);
  });
  return indices;
}

export function analyzeErc(
  diagram: DiagramJson,
  mcuPins: McuPinMap,
  pressedParts: Record<string, boolean>,
): ErcReport {
  const uf = buildConductiveNets(diagram, pressedParts);
  const issues: ErcIssue[] = [];
  const boards = diagram.parts.filter((p) => isBoardType(p.type));
  const wiredEndpoints = new Set(diagram.connections.flatMap(([a, b]) => [a, b]));

  const highNets = new Set<string>();
  const gndNets = new Set<string>();
  const boardGpioNets = new Set<string>();
  const resistorNets = new Set<string>();
  const drivenNets = new Set<string>();

  for (const b of boards) {
    for (const r of HIGH_RAILS) {
      const root = uf.find(`${b.id}:${r}`);
      highNets.add(root);
      drivenNets.add(root);
    }
    for (const g of GND_RAILS) {
      const root = uf.find(`${b.id}:${g}`);
      gndNets.add(root);
      drivenNets.add(root);
    }
    for (const ep of wiredEndpoints) {
      if (!ep.startsWith(`${b.id}:`)) continue;
      const pin = ep.slice(b.id.length + 1);
      if (HIGH_RAILS.has(pin) || GND_RAILS.has(pin)) continue;
      const root = uf.find(ep);
      boardGpioNets.add(root);
      const mode = mcuPins[pin];
      if (mode === 'high' || mode === 'low') drivenNets.add(root);
    }
  }

  for (const part of diagram.parts) {
    if (part.type === 'resistor') {
      resistorNets.add(uf.find(`${part.id}:1`));
      resistorNets.add(uf.find(`${part.id}:2`));
    } else if (part.type === 'pir-sensor' || part.type === 'photoresistor') {
      drivenNets.add(uf.find(`${part.id}:${part.type === 'pir-sensor' ? 'OUT' : 'DO'}`));
    }
  }

  // 1. Short circuits: 5V / 3.3V shorted directly to GND
  let shortMessage: string | null = null;
  for (const b of boards) {
    for (const r of HIGH_RAILS) {
      const root = uf.find(`${b.id}:${r}`);
      if (gndNets.has(root)) {
        const msg = `Short circuit: ${b.id}:${r} is directly connected to GND`;
        shortMessage = msg;
        issues.push({
          id: `short-${b.id}-${r}`,
          code: 'SHORT_CIRCUIT',
          severity: 'error',
          message: msg,
          partId: b.id,
          wireIndices: wiresOnNet(diagram, uf, root),
        });
      }
    }
  }

  // 2. LED without series resistor
  for (const part of diagram.parts) {
    if (part.type !== 'led') continue;
    const anodeNet = uf.find(`${part.id}:A`);
    const cathodeNet = uf.find(`${part.id}:C`);
    const anodeDriven = highNets.has(anodeNet) || boardGpioNets.has(anodeNet);
    const cathodeGrounded = gndNets.has(cathodeNet) || boardGpioNets.has(cathodeNet);
    if (anodeDriven && cathodeGrounded) {
      const wireIndices = Array.from(new Set([
        ...wiresOnNet(diagram, uf, anodeNet),
        ...wiresOnNet(diagram, uf, cathodeNet),
      ]));
      issues.push({
        id: `led-res-${part.id}`,
        code: 'LED_NO_RESISTOR',
        severity: 'warning',
        message: `LED ${part.id} has no series current-limiting resistor in its net path`,
        partId: part.id,
        wireIndices,
      });
    }
  }

  // 3. Floating digital INPUT pins (no INPUT_PULLUP, no pull-up/down resistor, no active driver)
  for (const b of boards) {
    for (const ep of wiredEndpoints) {
      if (!ep.startsWith(`${b.id}:`)) continue;
      const pin = ep.slice(b.id.length + 1);
      if (HIGH_RAILS.has(pin) || GND_RAILS.has(pin) || mcuPins[pin] !== 'input') continue;
      const net = uf.find(ep);
      if (!drivenNets.has(net) && !resistorNets.has(net)) {
        issues.push({
          id: `float-${b.id}-${pin}`,
          code: 'FLOATING_INPUT',
          severity: 'warning',
          message: `Pin ${ep} is in INPUT mode and floating (add INPUT_PULLUP or a pull-up/down resistor)`,
          partId: b.id,
          wireIndices: wiresOnNet(diagram, uf, net),
        });
      }
    }
  }

  const partIssues: Record<string, ErcIssue[]> = {};
  const wireIssues: Record<number, ErcIssue[]> = {};
  for (const issue of issues) {
    if (issue.partId) (partIssues[issue.partId] ??= []).push(issue);
    for (const idx of issue.wireIndices) (wireIssues[idx] ??= []).push(issue);
  }

  return { issues, partIssues, wireIssues, hasShortCircuit: shortMessage !== null, shortMessage };
}

export function mergeErcIssues(base: ErcReport, extra: ErcIssue[]): ErcReport {
  if (extra.length === 0) return base;
  const partIssues: Record<string, ErcIssue[]> = { ...base.partIssues };
  const wireIssues: Record<number, ErcIssue[]> = { ...base.wireIssues };
  for (const issue of extra) {
    if (issue.partId) partIssues[issue.partId] = [...(partIssues[issue.partId] ?? []), issue];
    for (const idx of issue.wireIndices) wireIssues[idx] = [...(wireIssues[idx] ?? []), issue];
  }
  return { ...base, issues: [...base.issues, ...extra], partIssues, wireIssues };
}
