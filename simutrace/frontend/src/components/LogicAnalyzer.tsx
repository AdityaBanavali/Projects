import { useEffect, useMemo, useRef, useState } from 'react';
import { computeChannelStats } from '../engine/peripherals';
import type { WaveformSample } from '../types/circuit';

interface LogicAnalyzerProps {
  probedPins: string[];
  waveforms: Record<string, WaveformSample[]>;
  latestCycle: number;
  clockHz: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onToggleProbe: (pin: string) => void;
  onClearWaveforms: () => void;
}

const ALL_PINS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5'] as const;
const ZOOM_WINDOWS_MS = [10, 25, 50, 100, 250, 500, 1000, 2000] as const;
const TRACE_COLORS = ['#22c55e', '#38bdf8', '#f59e0b', '#e879f9', '#f43f5e', '#a3e635'] as const;

export function LogicAnalyzer({
  probedPins, waveforms, latestCycle, clockHz, collapsed, onToggleCollapse, onToggleProbe, onClearWaveforms,
}: LogicAnalyzerProps) {
  const [zoomIdx, setZoomIdx] = useState(4);
  const [paused, setPaused] = useState(false);
  const [frozenCycle, setFrozenCycle] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const windowMs = ZOOM_WINDOWS_MS[zoomIdx];
  const winEnd = paused ? frozenCycle : latestCycle;
  const winSpanCycles = Math.max(1, Math.round((windowMs / 1000) * clockHz));
  const winStart = Math.max(0, winEnd - winSpanCycles);
  const effectiveEnd = Math.max(winStart + winSpanCycles, winEnd);

  const statsByPin = useMemo(
    () => Object.fromEntries(probedPins.map((pin) => [pin, computeChannelStats(waveforms[pin] ?? [], winStart, effectiveEnd, clockHz)])),
    [probedPins, waveforms, winStart, effectiveEnd, clockHz],
  );

  useEffect(() => {
    if (collapsed) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 320;
    const h = canvas.clientHeight || 120;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i++) {
      const gx = (w / 5) * i;
      ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke();
    }
    if (probedPins.length === 0) return;

    const rowH = h / probedPins.length;
    const labelW = 68;
    const plotW = Math.max(40, w - labelW);
    const toX = (c: number) => labelW + ((c - winStart) / Math.max(1, effectiveEnd - winStart)) * plotW;

    probedPins.forEach((pin, idx) => {
      const top = idx * rowH;
      const yHi = top + 6;
      const yLo = top + rowH - 6;
      const color = TRACE_COLORS[idx % TRACE_COLORS.length];
      const samples = waveforms[pin] ?? [];
      let state = false;
      for (const s of samples) {
        if (s.cycle <= winStart) state = s.high;
        else break;
      }

      ctx.strokeStyle = '#1e293b';
      ctx.beginPath(); ctx.moveTo(0, top + rowH); ctx.lineTo(w, top + rowH); ctx.stroke();
      ctx.fillStyle = color;
      ctx.font = '10px ui-monospace, monospace';
      ctx.fillText(`D${pin}`.replace('DA', 'A'), 6, top + rowH / 2 + 3);

      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      let curX = labelW;
      let curY = state ? yHi : yLo;
      ctx.moveTo(curX, curY);
      for (const s of samples) {
        if (s.cycle <= winStart) continue;
        if (s.cycle > effectiveEnd) break;
        const x = toX(s.cycle);
        ctx.lineTo(x, curY);
        const nextY = s.high ? yHi : yLo;
        ctx.lineTo(x, nextY);
        curX = x; curY = nextY; state = s.high;
      }
      ctx.lineTo(w, curY);
      ctx.stroke();
    });
  }, [collapsed, probedPins, waveforms, winStart, effectiveEnd]);

  const unprobed = ALL_PINS.filter((p) => !probedPins.includes(p));

  return (
    <div className="flex h-full flex-col border-l border-t border-slate-800 bg-slate-950">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-300">
        <div className="flex items-center gap-2">
          <button type="button" onClick={onToggleCollapse} className="font-mono font-medium text-slate-200 hover:text-white">
            {collapsed ? '▸' : '▾'} Logic Analyzer
          </button>
          <select aria-label="Add probe pin" value="" onChange={(e) => { if (e.target.value) onToggleProbe(e.target.value); }} className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-200">
            <option value="">+ Probe Pin</option>
            {unprobed.map((p) => <option key={p} value={p}>{p.startsWith('A') ? p : `Pin ${p}`}</option>)}
          </select>
        </div>
        <div className="flex items-center gap-1.5 font-mono text-[11px]">
          <button type="button" onClick={() => setZoomIdx((i) => Math.max(0, i - 1))} className="rounded bg-slate-800 px-1.5 py-0.5 hover:bg-slate-700" title="Zoom in">-</button>
          <span className="w-12 text-center text-slate-400">{windowMs} ms</span>
          <button type="button" onClick={() => setZoomIdx((i) => Math.min(ZOOM_WINDOWS_MS.length - 1, i + 1))} className="rounded bg-slate-800 px-1.5 py-0.5 hover:bg-slate-700" title="Zoom out">+</button>
          <button type="button" onClick={() => { if (!paused) setFrozenCycle(latestCycle); setPaused((p) => !p); }} className={`rounded px-2 py-0.5 ${paused ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'}`}>
            {paused ? 'Resume' : 'Pause'}
          </button>
          <button type="button" onClick={onClearWaveforms} className="rounded bg-slate-800 px-2 py-0.5 text-slate-200 hover:bg-slate-700">Clear</button>
        </div>
      </div>
      {!collapsed && (
        <div className="flex min-h-0 flex-1 flex-col">
          {probedPins.length > 0 && (
            <div className="flex flex-wrap gap-1.5 border-b border-slate-800/80 bg-slate-900/50 px-2 py-1 font-mono text-[10px]">
              {probedPins.map((pin, idx) => {
                const st = statsByPin[pin] ?? { freqHz: 0, dutyPct: 0 };
                return (
                  <button key={pin} type="button" onClick={() => onToggleProbe(pin)} style={{ borderColor: TRACE_COLORS[idx % TRACE_COLORS.length] }} className="flex items-center gap-1.5 rounded border bg-slate-900 px-1.5 py-0.5 text-slate-200 hover:bg-slate-800">
                    <span>{pin.startsWith('A') ? pin : `D${pin}`}</span>
                    <span className="text-slate-400">{st.freqHz} Hz · {st.dutyPct}%</span>
                    <span className="text-slate-500">×</span>
                  </button>
                );
              })}
            </div>
          )}
          <div className="relative min-h-0 flex-1">
            {probedPins.length === 0 ? (
              <div className="flex h-full items-center justify-center font-mono text-xs text-slate-600">Select + Probe Pin or click a wire/pin in Probe mode.</div>
            ) : (
              <canvas ref={canvasRef} className="h-full w-full" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
