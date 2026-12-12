import { useEffect, useRef, useState } from 'react';
import { WebSerialBridge, isWebSerialSupported } from '../engine/webSerial';

interface SerialMonitorProps {
  output: string;
  onAppendOutput: (chunk: string) => void;
  onClear: () => void;
}

export function SerialMonitor({ output, onAppendOutput, onClear }: SerialMonitorProps) {
  const [autoScroll, setAutoScroll] = useState(true);
  const [connected, setConnected] = useState(false);
  const [serialErr, setSerialErr] = useState<string | null>(null);
  const [txLine, setTxLine] = useState('');
  const containerRef = useRef<HTMLPreElement | null>(null);
  const bridgeRef = useRef<WebSerialBridge | null>(null);

  useEffect(() => {
    if (autoScroll && containerRef.current) containerRef.current.scrollTop = containerRef.current.scrollHeight;
  }, [output, autoScroll]);

  useEffect(() => () => { void bridgeRef.current?.disconnect(); }, []);

  const toggleRealBoard = async () => {
    setSerialErr(null);
    if (!bridgeRef.current) bridgeRef.current = new WebSerialBridge();
    if (connected) {
      await bridgeRef.current.disconnect();
      setConnected(false);
      return;
    }
    try {
      await bridgeRef.current.connect(
        9600,
        (chunk) => onAppendOutput(chunk),
        () => setConnected(false),
        (msg) => setSerialErr(msg),
      );
      setConnected(bridgeRef.current.isConnected);
    } catch (err) {
      if ((err as { name?: string })?.name !== 'NotFoundError') {
        setSerialErr(err instanceof Error ? err.message : 'Failed to connect USB board.');
      }
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txLine || !bridgeRef.current?.isConnected) return;
    await bridgeRef.current.write(`${txLine}\n`);
    onAppendOutput(`> ${txLine}\n`);
    setTxLine('');
  };

  return (
    <div className="flex h-full flex-col border-t border-slate-800 bg-slate-950">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-400">
        <span className="font-mono font-medium text-slate-200">Serial Monitor</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleRealBoard}
            title={isWebSerialSupported() ? 'Stream UART with a physical USB Arduino' : 'Requires Chrome/Edge WebSerial'}
            className={`rounded border px-2 py-0.5 text-[11px] font-medium ${
              connected ? 'border-emerald-500 bg-emerald-600/20 text-emerald-200' : 'border-slate-700 bg-slate-800 text-sky-300 hover:bg-slate-700'
            }`}
          >
            {connected ? 'Disconnect Board' : 'Connect Real Board'}
          </button>
          <label className="flex cursor-pointer items-center gap-1 text-[11px] select-none">
            <input type="checkbox" checked={autoScroll} onChange={(e) => setAutoScroll(e.target.checked)} className="accent-emerald-500" />
            <span>Autoscroll</span>
          </label>
          <button type="button" onClick={onClear} className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700">Clear</button>
        </div>
      </div>

      {serialErr && <div className="border-b border-rose-900 bg-rose-950/60 px-3 py-1 font-mono text-[11px] text-rose-200">{serialErr}</div>}

      <pre ref={containerRef} className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words p-3 font-mono text-xs text-emerald-300">
        {output || <span className="text-slate-600">No serial output yet.</span>}
      </pre>

      {connected && (
        <form onSubmit={handleSend} className="flex border-t border-slate-800 bg-slate-900/70">
          <input
            type="text"
            value={txLine}
            onChange={(e) => setTxLine(e.target.value)}
            placeholder="Send UART line to board..."
            className="min-w-0 flex-1 bg-transparent px-3 py-1 font-mono text-xs text-slate-100 outline-none"
          />
          <button type="submit" className="bg-sky-700 px-3 py-1 text-xs font-medium text-white hover:bg-sky-600">Send</button>
        </form>
      )}
    </div>
  );
}
