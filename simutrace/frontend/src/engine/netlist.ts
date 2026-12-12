import type { DiagramJson, McuPinMap, PartType, PinStateMap } from '../types/circuit';

const MCU_GPIO_PINS = [
  '0', '1', '2', '3', '4', '5', '6', '7',
  '8', '9', '10', '11', '12', '13',
  'A0', 'A1', 'A2', 'A3', 'A4', 'A5',
] as const;

const HIGH_RAILS = ['5V', '5V.2', '3.3V', '3V3'] as const;
const GND_RAILS = ['GND.1', 'GND.2', 'GND.3'] as const;

export function isBoardType(type: PartType): boolean {
  return type === 'arduino-uno' || type === 'arduino-nano' || type === 'esp32';
}

export class DisjointSet {
  private parent = new Map<string, string>();
  private rank = new Map<string, number>();

  find(node: string): string {
    const existing = this.parent.get(node);
    if (existing === undefined) {
      this.parent.set(node, node);
      this.rank.set(node, 0);
      return node;
    }
    if (existing === node) return node;
    const root = this.find(existing);
    this.parent.set(node, root);
    return root;
  }

  union(a: string, b: string): void {
    const rootA = this.find(a);
    const rootB = this.find(b);
    if (rootA === rootB) return;
    const rankA = this.rank.get(rootA) ?? 0;
    const rankB = this.rank.get(rootB) ?? 0;
    if (rankA < rankB) this.parent.set(rootA, rootB);
    else if (rankA > rankB) this.parent.set(rootB, rootA);
    else {
      this.parent.set(rootB, rootA);
      this.rank.set(rootA, rankA + 1);
    }
  }

  nodes(): string[] {
    return Array.from(this.parent.keys());
  }
}

export interface NetlistResolution {
  pinStates: PinStateMap;
  mcuInputs: PinStateMap;
}

export function resolveNetlist(
  diagram: DiagramJson,
  mcuPins: McuPinMap,
  pressedParts: Record<string, boolean>,
): NetlistResolution {
  const uf = new DisjointSet();
  const resistors = diagram.parts.filter((p) => p.type === 'resistor');
  const boards = diagram.parts.filter((p) => isBoardType(p.type));

  for (const [from, to] of diagram.connections) uf.union(from, to);

  for (const part of diagram.parts) {
    if (part.type === 'pushbutton') {
      uf.union(`${part.id}:1.l`, `${part.id}:1.r`);
      uf.union(`${part.id}:2.l`, `${part.id}:2.r`);
      if (pressedParts[part.id]) uf.union(`${part.id}:1.l`, `${part.id}:2.l`);
    } else if (part.type === 'slide-switch') {
      const pos = Number(part.attrs?.value ?? 0);
      uf.union(`${part.id}:2`, `${part.id}:${pos === 1 ? '3' : '1'}`);
    } else if (part.type === 'resistor') {
      uf.find(`${part.id}:1`);
      uf.find(`${part.id}:2`);
    } else if (part.type === 'led') {
      uf.find(`${part.id}:A`);
      uf.find(`${part.id}:C`);
    }
  }

  const strong = new Map<string, boolean>();
  const weak = new Map<string, boolean>();

  for (const board of boards) {
    for (const rail of HIGH_RAILS) strong.set(uf.find(`${board.id}:${rail}`), true);
    for (const rail of GND_RAILS) strong.set(uf.find(`${board.id}:${rail}`), false);
    for (const pin of MCU_GPIO_PINS) {
      const root = uf.find(`${board.id}:${pin}`);
      const mode = mcuPins[pin];
      if (mode === 'high') strong.set(root, true);
      else if (mode === 'low') strong.set(root, false);
      else if (mode === 'pullup') weak.set(root, true);
    }
  }

  for (const part of diagram.parts) {
    if (part.type === 'pir-sensor') {
      strong.set(uf.find(`${part.id}:OUT`), Boolean(part.attrs?.motion));
    } else if (part.type === 'photoresistor') {
      strong.set(uf.find(`${part.id}:DO`), Number(part.attrs?.lux ?? 512) < 512);
    }
  }

  for (let pass = 0; pass <= resistors.length; pass++) {
    let changed = false;
    for (const r of resistors) {
      const net1 = uf.find(`${r.id}:1`);
      const net2 = uf.find(`${r.id}:2`);
      if (net1 === net2) continue;
      const v1 = strong.get(net1) ?? weak.get(net1);
      const v2 = strong.get(net2) ?? weak.get(net2);
      if (v1 !== undefined && strong.get(net2) === undefined && weak.get(net2) === undefined) {
        weak.set(net2, v1);
        changed = true;
      }
      if (v2 !== undefined && strong.get(net1) === undefined && weak.get(net1) === undefined) {
        weak.set(net1, v2);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const pinStates: PinStateMap = {};
  for (const node of uf.nodes()) {
    const val = strong.get(uf.find(node)) ?? weak.get(uf.find(node));
    if (val !== undefined) pinStates[node] = val;
  }

  const mcuInputs: PinStateMap = {};
  for (const board of boards) {
    for (const pin of MCU_GPIO_PINS) {
      const mode = mcuPins[pin];
      if (mode !== 'high' && mode !== 'low') {
        mcuInputs[pin] = Boolean(pinStates[`${board.id}:${pin}`]);
      }
    }
  }

  return { pinStates, mcuInputs };
}

export function resolveEndpointMcuPin(
  diagram: DiagramJson,
  endpoint: string,
  pressedParts: Record<string, boolean>,
): string | null {
  const uf = new DisjointSet();
  for (const [from, to] of diagram.connections) uf.union(from, to);
  for (const part of diagram.parts) {
    if (part.type === 'pushbutton') {
      uf.union(`${part.id}:1.l`, `${part.id}:1.r`);
      uf.union(`${part.id}:2.l`, `${part.id}:2.r`);
      if (pressedParts[part.id]) uf.union(`${part.id}:1.l`, `${part.id}:2.l`);
    } else if (part.type === 'resistor') {
      uf.union(`${part.id}:1`, `${part.id}:2`);
    }
  }
  const targetNet = uf.find(endpoint);
  for (const board of diagram.parts.filter((p) => isBoardType(p.type))) {
    for (const pin of MCU_GPIO_PINS) {
      if (uf.find(`${board.id}:${pin}`) === targetNet) return pin;
    }
  }
  return null;
}
