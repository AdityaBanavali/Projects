import { useEffect, useRef, useState } from 'react';
import { PART_CATALOG } from '../engine/partRegistry';
import type { PartCategory, PartType } from '../types/circuit';

interface ComponentPaletteProps {
  selectedPartId: string | null;
  pendingPin: string | null;
  wireColor: string;
  probeMode: boolean;
  onSelectWireColor: (color: string) => void;
  onToggleProbeMode: () => void;
  onAddPart: (type: PartType) => void;
  onDeleteSelected: () => void;
  onCancelWire: () => void;
}

const CATEGORIES: readonly PartCategory[] = ['Boards', 'Basic', 'Sensors', 'Displays & Actuators'];

const WIRE_COLORS: ReadonlyArray<{ label: string; value: string }> = [
  { label: 'Red', value: '#ef4444' },
  { label: 'Black', value: '#1e293b' },
  { label: 'Green', value: '#22c55e' },
  { label: 'Yellow', value: '#eab308' },
  { label: 'Blue', value: '#3b82f6' },
];

export function ComponentPalette({
  selectedPartId, pendingPin, wireColor, probeMode, onSelectWireColor, onToggleProbeMode, onAddPart, onDeleteSelected, onCancelWire,
}: ComponentPaletteProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState('');
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, []);

  const filtered = PART_CATALOG.filter((item) => item.label.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/80 px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            className="rounded border border-slate-600 bg-slate-800 px-2.5 py-1 font-medium text-slate-100 hover:bg-slate-700"
          >
            + Add Component ▾
          </button>
          {menuOpen && (
            <div className="absolute left-0 z-30 mt-1 w-64 rounded border border-slate-700 bg-slate-900 p-2 shadow-xl">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search components..."
                autoFocus
                className="mb-2 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 outline-none focus:border-sky-500"
              />
              <div className="max-h-72 space-y-2 overflow-auto">
                {CATEGORIES.map((category) => {
                  const items = filtered.filter((i) => i.category === category);
                  if (items.length === 0) return null;
                  return (
                    <div key={category}>
                      <div className="px-1.5 pb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">{category}</div>
                      {items.map((item) => (
                        <button
                          key={item.type}
                          type="button"
                          onClick={() => { onAddPart(item.type); setMenuOpen(false); setQuery(''); }}
                          className="block w-full rounded px-2 py-1 text-left text-xs text-slate-200 hover:bg-slate-800"
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  );
                })}
                {filtered.length === 0 && <div className="px-2 py-1 text-slate-500">No matching parts</div>}
              </div>
            </div>
          )}
        </div>

        <label className="flex items-center gap-1.5 text-slate-300">
          <span className="text-[11px] text-slate-400">Wire Color:</span>
          <select
            aria-label="Wire color"
            value={wireColor}
            onChange={(e) => onSelectWireColor(e.target.value)}
            className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-slate-100"
          >
            {WIRE_COLORS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </label>

        <button
          type="button"
          onClick={onToggleProbeMode}
          className={`rounded border px-2.5 py-1 font-medium ${
            probeMode ? 'border-cyan-500 bg-cyan-500/20 text-cyan-200' : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
          }`}
        >
          {probeMode ? 'Probe: ON' : 'Probe'}
        </button>

        <button
          type="button"
          onClick={onDeleteSelected}
          disabled={!selectedPartId}
          className="rounded border border-rose-900/70 bg-rose-950/60 px-2.5 py-1 font-medium text-rose-200 hover:bg-rose-900/70 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {selectedPartId ? `Delete (${selectedPartId})` : 'Delete'}
        </button>
      </div>

      <div className="flex items-center gap-2 font-mono text-[11px] text-slate-400">
        {pendingPin ? (
          <>
            <span className="text-amber-300">Wire from {pendingPin} → target pin</span>
            <button type="button" onClick={onCancelWire} className="rounded bg-slate-800 px-2 py-0.5 text-slate-200 hover:bg-slate-700">Cancel</button>
          </>
        ) : probeMode ? (
          <span className="text-cyan-300">Click any wire or pin to toggle logic trace</span>
        ) : (
          <span>Drag parts · Click 2 pins to wire · Alt+Click to probe</span>
        )}
      </div>
    </div>
  );
}
