import type { CircuitPart } from '../types/circuit';

interface PartControlsProps {
  part: CircuitPart;
  onUpdateAttr: (partId: string, key: string, value: string | number | boolean) => void;
}

export function PartControls({ part, onUpdateAttr }: PartControlsProps) {
  if (part.type === 'ultrasonic') {
    const distance = Number(part.attrs?.distance ?? 100);
    return (
      <div className="mt-2 flex items-center gap-2 rounded border border-slate-700 bg-slate-900/95 px-2 py-1 font-mono text-[10px] text-slate-200">
        <input type="range" min={2} max={400} value={distance} onChange={(e) => onUpdateAttr(part.id, 'distance', Number(e.target.value))} className="h-1.5 w-24 cursor-pointer accent-sky-400" />
        <span className="w-12 text-right">{distance} cm</span>
      </div>
    );
  }
  if (part.type === 'dht22') {
    const temp = Number(part.attrs?.temp ?? 24);
    const humidity = Number(part.attrs?.humidity ?? 50);
    return (
      <div className="mt-1.5 space-y-1 rounded border border-slate-700 bg-slate-900/95 px-2 py-1 font-mono text-[10px] text-slate-200">
        <div className="flex items-center gap-2">
          <input type="range" min={-40} max={80} value={temp} onChange={(e) => onUpdateAttr(part.id, 'temp', Number(e.target.value))} className="h-1.5 w-20 cursor-pointer accent-amber-400" />
          <span className="w-10 text-right">{temp}°C</span>
        </div>
        <div className="flex items-center gap-2">
          <input type="range" min={0} max={100} value={humidity} onChange={(e) => onUpdateAttr(part.id, 'humidity', Number(e.target.value))} className="h-1.5 w-20 cursor-pointer accent-sky-400" />
          <span className="w-10 text-right">{humidity}%</span>
        </div>
      </div>
    );
  }
  if (part.type === 'pir-sensor') {
    const motion = Boolean(part.attrs?.motion);
    return (
      <button
        type="button"
        onClick={() => onUpdateAttr(part.id, 'motion', !motion)}
        className={`mt-1.5 w-full rounded border px-2 py-0.5 font-mono text-[10px] ${
          motion ? 'border-amber-500 bg-amber-500/20 text-amber-200' : 'border-slate-700 bg-slate-900 text-slate-300'
        }`}
      >
        {motion ? 'Motion: ON' : 'Trigger Motion'}
      </button>
    );
  }
  if (part.type === 'photoresistor') {
    const lux = Number(part.attrs?.lux ?? 512);
    return (
      <div className="mt-1.5 flex items-center gap-2 rounded border border-slate-700 bg-slate-900/95 px-2 py-1 font-mono text-[10px] text-slate-200">
        <input type="range" min={0} max={1023} value={lux} onChange={(e) => onUpdateAttr(part.id, 'lux', Number(e.target.value))} className="h-1.5 w-20 cursor-pointer accent-yellow-400" />
        <span className="w-11 text-right">LDR {lux}</span>
      </div>
    );
  }
  return null;
}
