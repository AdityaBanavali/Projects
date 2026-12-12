import type { AvrRegisters } from '../types/circuit';

interface DebuggerBarProps {
  regs: AvrRegisters | null;
  pausedLine: number | null;
  onContinue: () => void;
  onStep: () => void;
}

const hex8 = (v: number) => `0x${(v & 0xff).toString(16).toUpperCase().padStart(2, '0')}`;
const hex16 = (v: number) => `0x${(v & 0xffff).toString(16).toUpperCase().padStart(4, '0')}`;

export function DebuggerBar({ regs, pausedLine, onContinue, onStep }: DebuggerBarProps) {
  if (!regs) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-700/60 bg-amber-950/40 px-4 py-1.5 font-mono text-xs text-amber-100">
      <div className="flex items-center gap-2">
        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-semibold text-amber-300">
          PAUSED {pausedLine ? `L${pausedLine}` : ''}
        </span>
        <button type="button" onClick={onContinue} className="rounded bg-emerald-700 px-2.5 py-0.5 text-[11px] font-medium text-white hover:bg-emerald-600">
          Continue
        </button>
        <button type="button" onClick={onStep} className="rounded bg-sky-700 px-2.5 py-0.5 text-[11px] font-medium text-white hover:bg-sky-600">
          Step
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-amber-200">
        <span>PORTB:{hex8(regs.PORTB)}</span>
        <span>PORTC:{hex8(regs.PORTC)}</span>
        <span>PORTD:{hex8(regs.PORTD)}</span>
        <span>DDRB:{hex8(regs.DDRB)}</span>
        <span>PC:{hex16(regs.PC)}</span>
        <span>SP:{hex16(regs.SP)}</span>
      </div>
    </div>
  );
}
