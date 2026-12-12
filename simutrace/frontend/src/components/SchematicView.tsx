import { useMemo } from 'react';
import { DisjointSet, isBoardType } from '../engine/netlist';
import type { CircuitPart, DiagramJson } from '../types/circuit';

interface SchematicViewProps {
  diagram: DiagramJson;
}

interface PlacedNode {
  part: CircuitPart;
  x: number;
  y: number;
  w: number;
  h: number;
  pins: Array<{ name: string; x: number; y: number; side: 'left' | 'right'; net: string }>;
}

function renderSymbol(node: PlacedNode) {
  const { part, x, y, w, h } = node;
  const cx = x + w / 2;
  const cy = y + h / 2;
  if (part.type === 'resistor') {
    return (
      <g stroke="#e2e8f0" strokeWidth={1.6} fill="none">
        <path d={`M ${x} ${cy} L ${x + 22} ${cy} L ${x + 28} ${cy - 8} L ${x + 38} ${cy + 8} L ${x + 48} ${cy - 8} L ${x + 58} ${cy + 8} L ${x + 68} ${cy - 8} L ${x + 74} ${cy} L ${x + w} ${cy}`} />
        <text x={cx} y={cy - 14} textAnchor="middle" fill="#fbbf24" stroke="none" fontSize={10}>{String(part.attrs?.value ?? '220')} Ω</text>
      </g>
    );
  }
  if (part.type === 'led') {
    return (
      <g stroke="#e2e8f0" strokeWidth={1.6} fill="none">
        <line x1={x} y1={cy} x2={cx - 12} y2={cy} />
        <polygon points={`${cx - 12},${cy - 10} ${cx - 12},${cy + 10} ${cx + 10},${cy}`} fill="#1e293b" />
        <line x1={cx + 10} y1={cy - 10} x2={cx + 10} y2={cy + 10} />
        <line x1={cx + 10} y1={cy} x2={x + w} y2={cy} />
        <path d={`M ${cx + 2} ${cy - 14} L ${cx + 10} ${cy - 22} M ${cx + 10} ${cy - 12} L ${cx + 18} ${cy - 20}`} stroke="#f87171" />
      </g>
    );
  }
  if (part.type === 'pushbutton' || part.type === 'slide-switch') {
    return (
      <g stroke="#e2e8f0" strokeWidth={1.6} fill="none">
        <circle cx={x + 26} cy={cy} r={3} fill="#0f172a" />
        <circle cx={x + w - 26} cy={cy} r={3} fill="#0f172a" />
        <line x1={x} y1={cy} x2={x + 23} y2={cy} />
        <line x1={x + w - 23} y1={cy} x2={x + w} y2={cy} />
        <line x1={x + 26} y1={cy - 12} x2={x + w - 26} y2={cy - 12} />
        <line x1={cx} y1={cy - 12} x2={cx} y2={cy - 20} />
      </g>
    );
  }
  if (part.type === 'potentiometer') {
    return (
      <g stroke="#e2e8f0" strokeWidth={1.6} fill="none">
        <path d={`M ${x} ${cy} L ${x + 22} ${cy} L ${x + 28} ${cy - 7} L ${x + 40} ${cy + 7} L ${x + 52} ${cy - 7} L ${x + 64} ${cy + 7} L ${x + 70} ${cy} L ${x + w} ${cy}`} />
        <path d={`M ${cx} ${y + h} L ${cx} ${cy + 10} L ${cx - 4} ${cy + 15} M ${cx} ${cy + 10} L ${cx + 4} ${cy + 15}`} stroke="#38bdf8" />
      </g>
    );
  }
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={4} fill="#0f172a" stroke="#38bdf8" strokeWidth={1.5} />
      <text x={cx} y={y + 15} textAnchor="middle" fill="#7dd3fc" fontSize={10} fontWeight="bold">
        {part.type.toUpperCase()}
      </text>
    </g>
  );
}

export function SchematicView({ diagram }: SchematicViewProps) {
  const { nodes, edges, width, height } = useMemo(() => {
    const uf = new DisjointSet();
    for (const [a, b] of diagram.connections) uf.union(a, b);

    const netNames = new Map<string, string>();
    let netCounter = 1;
    const labelFor = (ep: string) => {
      const root = uf.find(ep);
      if (netNames.has(root)) return netNames.get(root)!;
      const pin = ep.split(':')[1] ?? ep;
      const name = /^(5V|3\.3V|3V3|GND)/.test(pin) ? pin.replace(/\.\d+$/, '') : `N${netCounter++}`;
      netNames.set(root, name);
      return name;
    };
    for (const [a, b] of diagram.connections) {
      if (isBoardType(diagram.parts.find((p) => p.id === a.split(':')[0])?.type ?? 'led')) labelFor(a);
      else if (isBoardType(diagram.parts.find((p) => p.id === b.split(':')[0])?.type ?? 'led')) labelFor(b);
    }

    const partPins = new Map<string, string[]>();
    for (const part of diagram.parts) partPins.set(part.id, []);
    for (const [a, b] of diagram.connections) {
      for (const ep of [a, b]) {
        const [pid, pin] = ep.split(':');
        const list = partPins.get(pid);
        if (list && pin && !list.includes(pin)) list.push(pin);
      }
    }

    const boards = diagram.parts.filter((p) => isBoardType(p.type));
    const peripherals = diagram.parts.filter((p) => !isBoardType(p.type));
    const placed: PlacedNode[] = [];
    const pinPos = new Map<string, { x: number; y: number }>();

    boards.forEach((part, idx) => {
      const pNames = partPins.get(part.id) ?? [];
      const h = Math.max(120, pNames.length * 26 + 34);
      const [x, y, w] = [60, 50 + idx * 240, 140];
      const pins = pNames.map((name, i) => {
        const py = y + 34 + i * 24;
        const px = x + w;
        pinPos.set(`${part.id}:${name}`, { x: px, y: py });
        return { name, x: px, y: py, side: 'right' as const, net: labelFor(`${part.id}:${name}`) };
      });
      placed.push({ part, x, y, w, h, pins });
    });

    peripherals.forEach((part, idx) => {
      const pNames = partPins.get(part.id) ?? [];
      const col = Math.floor(idx / 4);
      const row = idx % 4;
      const [x, y, w] = [340 + col * 220, 55 + row * 120, 110];
      const h = Math.max(54, pNames.length * 22 + 24);
      const pins = pNames.map((name, i) => {
        const isTwoPin = part.type === 'resistor' || part.type === 'led' || part.type === 'potentiometer';
        const side: 'left' | 'right' = isTwoPin && i === 1 ? 'right' : 'left';
        const px = side === 'left' ? x : x + w;
        const py = isTwoPin ? y + h / 2 : y + 26 + i * 20;
        pinPos.set(`${part.id}:${name}`, { x: px, y: py });
        return { name, x: px, y: py, side, net: labelFor(`${part.id}:${name}`) };
      });
      placed.push({ part, x, y, w, h, pins });
    });

    const wireEdges = diagram.connections
      .map(([a, b, color], idx) => {
        const p1 = pinPos.get(a);
        const p2 = pinPos.get(b);
        if (!p1 || !p2) return null;
        const mx = Math.round((p1.x + p2.x) / 2) + ((idx % 5) - 2) * 8;
        return { key: `${a}-${b}-${idx}`, color, net: labelFor(a), d: `M ${p1.x} ${p1.y} L ${mx} ${p1.y} L ${mx} ${p2.y} L ${p2.x} ${p2.y}` };
      })
      .filter((e): e is NonNullable<typeof e> => e !== null);

    return { nodes: placed, edges: wireEdges, width: Math.max(720, 420 + Math.ceil(peripherals.length / 4) * 220), height: Math.max(540, boards.length * 260 + 240) };
  }, [diagram]);

  return (
    <div className="h-full w-full overflow-auto bg-[#07111e]">
      <svg width={width} height={height} className="font-mono">
        <defs>
          <pattern id="sch-grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#102238" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width={width} height={height} fill="url(#sch-grid)" />
        {edges.map((e) => (
          <path key={e.key} d={e.d} fill="none" stroke={e.color === '#1e293b' ? '#94a3b8' : e.color} strokeWidth={1.6} opacity={0.9} />
        ))}
        {nodes.map((node) => (
          <g key={node.part.id}>
            <text x={node.x} y={node.y - 6} fill="#94a3b8" fontSize={10}>{node.part.id}</text>
            {renderSymbol(node)}
            {node.pins.map((pin) => {
              const stubX = pin.side === 'left' ? pin.x - 14 : pin.x + 14;
              return (
                <g key={pin.name}>
                  <line x1={pin.x} y1={pin.y} x2={stubX} y2={pin.y} stroke="#64748b" strokeWidth={1.3} />
                  <circle cx={pin.x} cy={pin.y} r={2.5} fill="#38bdf8" />
                  <text x={pin.side === 'left' ? pin.x + 5 : pin.x - 5} y={pin.y + 3} textAnchor={pin.side === 'left' ? 'start' : 'end'} fill="#cbd5e1" fontSize={9}>{pin.name}</text>
                  <text x={pin.side === 'left' ? stubX - 3 : stubX + 3} y={pin.y - 4} textAnchor={pin.side === 'left' ? 'end' : 'start'} fill="#22d3ee" fontSize={8}>{pin.net}</text>
                </g>
              );
            })}
          </g>
        ))}
      </svg>
    </div>
  );
}
