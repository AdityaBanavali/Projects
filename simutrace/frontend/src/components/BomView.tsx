import { useMemo } from 'react';
import { PART_CATALOG } from '../engine/partRegistry';
import type { DiagramJson } from '../types/circuit';

interface BomViewProps {
  diagram: DiagramJson;
}

const TYPE_LABEL = new Map(PART_CATALOG.map((item) => [item.type, item.label]));

function csvEscape(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

export function BomView({ diagram }: BomViewProps) {
  const rows = useMemo(() => {
    return diagram.parts.map((part) => {
      const attrs = part.attrs
        ? Object.entries(part.attrs).map(([k, v]) => `${k}=${String(v)}`).join(', ')
        : '—';
      const pins = diagram.connections
        .filter(([a, b]) => a.startsWith(`${part.id}:`) || b.startsWith(`${part.id}:`))
        .map(([a, b]) => {
          if (a.startsWith(`${part.id}:`)) return `${a.slice(part.id.length + 1)} → ${b}`;
          return `${b.slice(part.id.length + 1)} ← ${a}`;
        });
      return {
        id: part.id,
        type: `${TYPE_LABEL.get(part.type) ?? part.type} (${part.type})`,
        attrs,
        connections: pins.length > 0 ? pins.join('; ') : 'Unconnected',
      };
    });
  }, [diagram]);

  const handleDownloadCsv = () => {
    const header = ['Part ID', 'Component Type', 'Attributes', 'Pin Connections'];
    const lines = [
      header.map(csvEscape).join(','),
      ...rows.map((r) => [r.id, r.type, r.attrs, r.connections].map(csvEscape).join(',')),
    ];
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: 'bom.csv' }).click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex h-full flex-col bg-slate-950 p-4">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Bill of Materials</h2>
          <p className="font-mono text-xs text-slate-400">{rows.length} parts · {diagram.connections.length} nets</p>
        </div>
        <button
          type="button"
          onClick={handleDownloadCsv}
          className="rounded border border-sky-700 bg-sky-700/30 px-3 py-1 text-xs font-medium text-sky-200 hover:bg-sky-700/50"
        >
          Download CSV
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-auto rounded border border-slate-800">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 bg-slate-900 text-[11px] text-slate-400 uppercase">
            <tr>
              <th className="border-b border-slate-800 px-3 py-2">Part ID</th>
              <th className="border-b border-slate-800 px-3 py-2">Component Type</th>
              <th className="border-b border-slate-800 px-3 py-2">Attributes</th>
              <th className="border-b border-slate-800 px-3 py-2">Pin Connections</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70 font-mono text-[11px]">
            {rows.map((row) => (
              <tr key={row.id} className="hover:bg-slate-900/50">
                <td className="px-3 py-2 font-semibold text-sky-300">{row.id}</td>
                <td className="px-3 py-2 text-slate-200">{row.type}</td>
                <td className="px-3 py-2 text-amber-200/90">{row.attrs}</td>
                <td className="px-3 py-2 text-slate-300">{row.connections}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
