import { createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { applyPartState, attachPartListeners, getPartPinInfo, getPartTag, type VisualSyncState } from '../engine/partRegistry';
import type { ErcIssue, ErcReport } from '../engine/erc';
import type { CircuitPart, DiagramJson, PartPinInfo } from '../types/circuit';
import { PartControls } from './PartControls';

interface CircuitCanvasProps {
  diagram: DiagramJson;
  visualState: VisualSyncState;
  ercReport: ErcReport;
  selectedPartId: string | null;
  pendingPin: string | null;
  probeMode: boolean;
  probedPins: string[];
  onSelectPart: (partId: string | null) => void;
  onMovePart: (partId: string, left: number, top: number) => void;
  onUpdatePartAttr: (partId: string, key: string, value: string | number | boolean) => void;
  onPinClick: (endpoint: string) => void;
  onProbeEndpoint: (endpoint: string) => void;
  onDeleteConnection: (index: number) => void;
  onPressChange: (partId: string, pressed: boolean) => void;
}

interface Point { x: number; y: number; }

function buildManhattanPath(from: Point, to: Point): string {
  if (Math.abs(from.x - to.x) < 1 || Math.abs(from.y - to.y) < 1) return `M ${from.x} ${from.y} L ${to.x} ${to.y}`;
  const midY = Math.round((from.y + to.y) / 2);
  return `M ${from.x} ${from.y} L ${from.x} ${midY} L ${to.x} ${midY} L ${to.x} ${to.y}`;
}

interface PartNodeProps {
  part: CircuitPart;
  visualState: VisualSyncState;
  issues?: ErcIssue[];
  selected: boolean;
  onSelect: (partId: string) => void;
  onMove: (partId: string, left: number, top: number) => void;
  onUpdateAttr: (partId: string, key: string, value: string | number | boolean) => void;
  onPinsReady: (partId: string, pins: PartPinInfo[]) => void;
  onPressChange: (partId: string, pressed: boolean) => void;
}

function PartNode({ part, visualState, issues, selected, onSelect, onMove, onUpdateAttr, onPinsReady, onPressChange }: PartNodeProps) {
  const elRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    const rafId = window.requestAnimationFrame(() => onPinsReady(part.id, getPartPinInfo(el)));
    const detach = attachPartListeners(el, part, onPressChange, onUpdateAttr);
    return () => { window.cancelAnimationFrame(rafId); detach(); };
  }, [part, onPinsReady, onPressChange, onUpdateAttr]);

  useEffect(() => {
    if (elRef.current) applyPartState(elRef.current, part, visualState);
  }, [part, visualState]);

  const startDrag = (e: React.PointerEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (e.button !== 0 || tag === 'INPUT' || tag === 'BUTTON') return;
    e.stopPropagation();
    onSelect(part.id);
    const [sx, sy, ox, oy] = [e.clientX, e.clientY, part.left, part.top];
    let dragging = part.type !== 'pushbutton' && part.type !== 'potentiometer' && part.type !== 'slide-switch';
    const onDrag = (m: PointerEvent) => {
      const [dx, dy] = [m.clientX - sx, m.clientY - sy];
      if (!dragging && Math.hypot(dx, dy) < 6) return;
      dragging = true;
      onMove(part.id, Math.max(8, Math.round(ox + dx)), Math.max(24, Math.round(oy + dy)));
    };
    const onStop = () => { window.removeEventListener('pointermove', onDrag); window.removeEventListener('pointerup', onStop); };
    window.addEventListener('pointermove', onDrag);
    window.addEventListener('pointerup', onStop);
  };

  return (
    <div
      onPointerDown={startDrag}
      onClick={(e) => { e.stopPropagation(); onSelect(part.id); }}
      style={{ position: 'absolute', left: part.left, top: part.top, transform: part.rotate ? `rotate(${part.rotate}deg)` : undefined }}
      className={`cursor-grab select-none active:cursor-grabbing ${selected ? 'rounded ring-1 ring-sky-400/70' : ''}`}
    >
      <span className={`absolute -top-5 left-0 rounded px-1.5 py-0.5 font-mono text-[10px] ${selected ? 'bg-sky-600 text-white' : 'bg-slate-800/90 text-slate-400'}`}>
        {part.id}
      </span>
      {issues && issues.length > 0 && (
        <span
          title={issues.map((i) => i.message).join('\n')}
          className={`group absolute -top-5 right-0 z-20 cursor-help rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${issues.some((i) => i.severity === 'error') ? 'bg-rose-600 text-white' : 'bg-amber-500 text-slate-950'
            }`}
        >
          {issues.some((i) => i.severity === 'error') ? 'ERR' : '!'}
          <span className="pointer-events-none absolute top-5 right-0 hidden w-56 rounded border border-slate-700 bg-slate-900 p-1.5 text-[10px] font-normal whitespace-pre-wrap text-slate-100 shadow-lg group-hover:block">
            {issues.map((i) => i.message).join('\n')}
          </span>
        </span>
      )}
      {createElement(getPartTag(part.type), { ref: elRef })}
      <div onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
        <PartControls part={part} onUpdateAttr={onUpdateAttr} />
      </div>
    </div>
  );
}

export function CircuitCanvas({
  diagram, visualState, ercReport, selectedPartId, pendingPin, probeMode, probedPins,
  onSelectPart, onMovePart, onUpdatePartAttr, onPinClick, onProbeEndpoint, onDeleteConnection, onPressChange,
}: CircuitCanvasProps) {
  const probedSet = useMemo(() => new Set(probedPins), [probedPins]);
  const [pinLayout, setPinLayout] = useState<Record<string, PartPinInfo[]>>({});
  const handlePinsReady = useCallback((partId: string, pins: PartPinInfo[]) => {
    setPinLayout((prev) => ({ ...prev, [partId]: pins }));
  }, []);

  const pinPoints = useMemo(() => {
    const pts: Array<{ endpoint: string; x: number; y: number; active: boolean }> = [];
    for (const part of diagram.parts) {
      for (const pin of pinLayout[part.id] ?? []) {
        const endpoint = `${part.id}:${pin.name}`;
        pts.push({ endpoint, x: part.left + pin.x, y: part.top + pin.y, active: Boolean(visualState.pinStates[endpoint]) });
      }
    }
    return pts;
  }, [diagram.parts, pinLayout, visualState.pinStates]);

  const pointMap = useMemo(() => new Map(pinPoints.map((pt) => [pt.endpoint, pt])), [pinPoints]);

  const wires = useMemo(
    () =>
      diagram.connections
        .map(([from, to, color], index) => {
          const fromPt = pointMap.get(from);
          const toPt = pointMap.get(to);
          if (!fromPt || !toPt) return null;
          return { index, from, key: `${from}-${to}-${index}`, path: buildManhattanPath(fromPt, toPt), color, active: fromPt.active || toPt.active, midX: Math.round((fromPt.x + toPt.x) / 2), midY: Math.round((fromPt.y + toPt.y) / 2) };
        })
        .filter((w): w is NonNullable<typeof w> => w !== null),
    [diagram.connections, pointMap],
  );

  return (
    <div onClick={() => onSelectPart(null)} className="relative h-full w-full overflow-auto bg-slate-950 bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:20px_20px]">
      <div className="relative min-h-[560px] min-w-[680px]">
        {diagram.parts.map((part) => (
          <PartNode key={part.id} part={part} visualState={visualState} issues={ercReport.partIssues[part.id]} selected={selectedPartId === part.id} onSelect={onSelectPart} onMove={onMovePart} onUpdateAttr={onUpdatePartAttr} onPinsReady={handlePinsReady} onPressChange={onPressChange} />
        ))}
        <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
          {wires.map((wire) => {
            const wIssues = ercReport.wireIssues[wire.index];
            const isErr = wIssues?.some((i) => i.severity === 'error');
            return (
              <g key={wire.key}>
                {wIssues && <path d={wire.path} fill="none" stroke={isErr ? '#ef4444' : '#f59e0b'} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" opacity={0.45} />}
                <path d={wire.path} fill="none" stroke={wire.color} strokeWidth={wire.active ? 3 : 2.2} strokeLinecap="round" strokeLinejoin="round" opacity={wire.active ? 1 : 0.85} />
                <path d={wire.path} fill="none" stroke="transparent" strokeWidth={12} className="pointer-events-auto cursor-pointer" onClick={(e) => { e.stopPropagation(); if (probeMode || e.altKey || e.shiftKey) onProbeEndpoint(wire.from); else onDeleteConnection(wire.index); }}>
                  <title>{wIssues ? `${wIssues.map((i) => i.message).join('\n')}\n` : ''}{probeMode ? 'Click to toggle logic probe' : 'Click to remove wire (Alt+Click to probe)'}</title>
                </path>
                {wIssues && (
                  <g className="pointer-events-auto cursor-help">
                    <circle cx={wire.midX} cy={wire.midY} r={7} fill={isErr ? '#dc2626' : '#f59e0b'} stroke="#0f172a" strokeWidth={1.5} />
                    <text x={wire.midX} y={wire.midY + 3.5} textAnchor="middle" fill={isErr ? '#fff' : '#020617'} fontSize={10} fontWeight="bold">!</text>
                    <title>{wIssues.map((i) => i.message).join('\n')}</title>
                  </g>
                )}
              </g>
            );
          })}
          {pinPoints.map((pt) => {
            const isPending = pendingPin === pt.endpoint;
            const [, pinName] = pt.endpoint.split(':');
            const isProbed = probedSet.has(pinName);
            return (
              <circle key={pt.endpoint} cx={pt.x} cy={pt.y} r={isPending || isProbed ? 5.5 : 4.5} fill={isPending ? '#f59e0b' : pt.active ? '#22c55e' : 'rgba(148,163,184,0.25)'} stroke={isPending ? '#fef3c7' : isProbed ? '#22d3ee' : 'rgba(226,232,240,0.65)'} strokeWidth={isPending || isProbed ? 2 : 1} className="pointer-events-auto cursor-crosshair transition-colors hover:fill-sky-400" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); if (probeMode || e.altKey || e.shiftKey) onProbeEndpoint(pt.endpoint); else onPinClick(pt.endpoint); }}>
                <title>{pt.endpoint}</title>
              </circle>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
