import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BomView } from './components/BomView';
import { CircuitCanvas } from './components/CircuitCanvas';
import { CodeEditor } from './components/CodeEditor';
import { ComponentPalette } from './components/ComponentPalette';
import { DebuggerBar } from './components/DebuggerBar';
import { LogicAnalyzer } from './components/LogicAnalyzer';
import { ProjectMenu } from './components/ProjectMenu';
import { SchematicView } from './components/SchematicView';
import { SerialMonitor } from './components/SerialMonitor';
import { autoWireFromCode, checkWiringMismatches, compileSketchApi } from './engine/autoWire';
import { analyzeErc, mergeErcIssues, type ErcIssue } from './engine/erc';
import { resolveEndpointMcuPin, resolveNetlist } from './engine/netlist';
import { createPart, type VisualSyncState } from './engine/partRegistry';
import { resolvePeripherals, syncBuzzerAudio } from './engine/peripherals';
import { CIRCUIT_PRESETS } from './engine/presets';
import { decodeShareHash, encodeShareHash, exportDiagramJson, parseDiagramJson } from './engine/shareLink';
import type { AnalogVoltageMap, AvrRegisters, DiagramJson, LcdState, McuPinMap, PartType, PinStateMap, PwmPulseMap, SimCommand, SimEvent, ToneFreqMap, WaveformSample } from './types/circuit';

const CLOCK_HZ = 16_000_000;
type RightView = 'workbench' | 'schematic' | 'bom';

export function App() {
  const [presetId, setPresetId] = useState(CIRCUIT_PRESETS[0].id);
  const [code, setCode] = useState(CIRCUIT_PRESETS[0].code);
  const [diagram, setDiagram] = useState<DiagramJson>(CIRCUIT_PRESETS[0].diagram);
  const [isRunning, setIsRunning] = useState(false);
  const [isCompiling, setIsCompiling] = useState(false);
  const [mcuPins, setMcuPins] = useState<McuPinMap>({});
  const [pwmPulses, setPwmPulses] = useState<PwmPulseMap>({});
  const [toneMap, setToneMap] = useState<ToneFreqMap>({});
  const [lcdState, setLcdState] = useState<LcdState | null>(null);
  const [oledBuffer, setOledBuffer] = useState<number[] | null>(null);
  const [neopixelRgb, setNeopixelRgb] = useState<[number, number, number] | null>(null);
  const [serialOutput, setSerialOutput] = useState('');
  const [waveforms, setWaveforms] = useState<Record<string, WaveformSample[]>>({});
  const [probedPins, setProbedPins] = useState<string[]>(['13']);
  const [probeMode, setProbeMode] = useState(false);
  const [analyzerCollapsed, setAnalyzerCollapsed] = useState(false);
  const [rightView, setRightView] = useState<RightView>('workbench');
  const [wiringIssues, setWiringIssues] = useState<ErcIssue[]>([]);
  const [wiringNotice, setWiringNotice] = useState<string | null>(null);
  const [breakpoints, setBreakpoints] = useState<number[]>([]);
  const [lineMap, setLineMap] = useState<Record<number, number[]>>({});
  const [debugRegs, setDebugRegs] = useState<AvrRegisters | null>(null);
  const [pressedParts, setPressedParts] = useState<Record<string, boolean>>({});
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [pendingPin, setPendingPin] = useState<string | null>(null);
  const [wireColor, setWireColor] = useState('#22c55e');
  const [cycles, setCycles] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const sentInputsRef = useRef<PinStateMap>({});
  const sentAnalogRef = useRef<AnalogVoltageMap>({});

  useEffect(() => { void decodeShareHash(window.location.hash).then((s) => { if (s) { setCode(s.code); setDiagram(s.diagram); } }).catch(() => setError('Invalid share link payload.')); }, []);

  useEffect(() => {
    const worker = new Worker(new URL('./worker/sim.worker.ts', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<SimEvent>) => {
      const msg = event.data;
      if (msg.type === 'error') { setError(msg.message); setIsRunning(false); setDebugRegs(null); syncBuzzerAudio(0); return; }
      if (msg.type === 'SERIAL_OUT') { setSerialOutput((prev) => prev + msg.data); return; }
      if (msg.type === 'LCD_UPDATE') { setLcdState(msg.state); return; }
      if (msg.type === 'OLED_UPDATE') { setOledBuffer(msg.buffer); return; }
      if (msg.type === 'DEBUG_PAUSED') { setDebugRegs(msg.regs); syncBuzzerAudio(0); return; }
      if (msg.type === 'WAVEFORM_DATA') { setCycles(msg.cycle); setWaveforms((prev) => { const next = { ...prev }; for (const s of msg.samples) next[s.pin] = [...(next[s.pin] ?? []), s].slice(-512); return next; }); return; }
      setError(null); setIsRunning(msg.running);
      if (typeof msg.cycles === 'number') setCycles(msg.cycles);
      if (!msg.running) { setMcuPins({}); setPwmPulses({}); setToneMap({}); setNeopixelRgb(null); setDebugRegs(null); syncBuzzerAudio(0); }
      else {
        if (Object.keys(msg.pins).length > 0) setMcuPins((prev) => ({ ...prev, ...msg.pins }));
        if (msg.pwm) setPwmPulses((prev) => ({ ...prev, ...msg.pwm }));
        if (msg.tones) setToneMap((prev) => ({ ...prev, ...msg.tones }));
        if (msg.neopixels) setNeopixelRgb(Object.values(msg.neopixels).at(-1) ?? null);
      }
    };
    return () => { syncBuzzerAudio(0); worker.terminate(); workerRef.current = null; };
  }, []);

  const sendCommand = useCallback((command: SimCommand) => workerRef.current?.postMessage(command), []);
  const { pinStates, mcuInputs } = useMemo(() => resolveNetlist(diagram, mcuPins, pressedParts), [diagram, mcuPins, pressedParts]);
  const periph = useMemo(() => resolvePeripherals(diagram, pinStates, pwmPulses, toneMap, pressedParts), [diagram, pinStates, pwmPulses, toneMap, pressedParts]);
  const ercReport = useMemo(() => mergeErcIssues(analyzeErc(diagram, mcuPins, pressedParts), wiringIssues), [diagram, mcuPins, pressedParts, wiringIssues]);
  const breakpointPcs = useMemo(() => breakpoints.flatMap((ln) => (lineMap[ln]?.[0] !== undefined ? [lineMap[ln][0]] : [])), [breakpoints, lineMap]);
  const pausedLine = useMemo(() => {
    if (!debugRegs) return null;
    for (const [ln, pcs] of Object.entries(lineMap)) if (pcs.includes(debugRegs.PC)) return Number(ln);
    return null;
  }, [debugRegs, lineMap]);

  useEffect(() => { sendCommand({ type: 'SET_BREAKPOINTS', pcs: breakpointPcs }); }, [breakpointPcs, sendCommand]);
  useEffect(() => { if (ercReport.hasShortCircuit && isRunning) sendCommand({ type: 'stop' }); }, [ercReport.hasShortCircuit, isRunning, sendCommand]);
  useEffect(() => { syncBuzzerAudio(isRunning && !debugRegs ? periph.maxToneHz : 0); }, [isRunning, debugRegs, periph.maxToneHz]);
  useEffect(() => {
    for (const [pin, value] of Object.entries(mcuInputs)) if (sentInputsRef.current[pin] !== value) { sentInputsRef.current[pin] = value; sendCommand({ type: 'INPUT_PIN', pin, value }); }
    for (const [pin, voltage] of Object.entries(periph.analog)) if (sentAnalogRef.current[pin] !== voltage) { sentAnalogRef.current[pin] = voltage; sendCommand({ type: 'ANALOG_PIN', pin, voltage }); }
  }, [mcuInputs, periph.analog, sendCommand]);
  useEffect(() => { sendCommand({ type: 'ULTRASONIC_CONFIG', sensors: periph.ultrasonic }); }, [periph.ultrasonic, sendCommand]);
  useEffect(() => { sendCommand({ type: 'DHT_CONFIG', sensors: periph.dht }); }, [periph.dht, sendCommand]);

  const resetRuntimeState = () => {
    setMcuPins({}); setPwmPulses({}); setToneMap({}); setLcdState(null); setOledBuffer(null); setNeopixelRgb(null);
    setWaveforms({}); setDebugRegs(null); setCycles(0); sentInputsRef.current = {}; sentAnalogRef.current = {}; syncBuzzerAudio(0);
  };
  const applyDiagram = (next: DiagramJson) => { setDiagram(next); setSelectedPartId(null); setPendingPin(null); setPressedParts({}); setWiringIssues([]); setWiringNotice(null); };

  const handleRun = async () => {
    if (ercReport.hasShortCircuit) return;
    setIsCompiling(true); setError(null);
    try {
      const res = await compileSketchApi(code);
      if ('error' in res) { setError(res.error); return; }
      setLineMap(res.lineMap);
      resetRuntimeState();
      const pcs = breakpoints.flatMap((ln) => (res.lineMap[ln]?.[0] !== undefined ? [res.lineMap[ln][0]] : []));
      sendCommand({ type: 'start', hex: res.hex, clockHz: CLOCK_HZ, breakpointPcs: pcs });
    } catch (err) { setError(err instanceof Error ? err.message : 'Failed to reach compiler backend'); }
    finally { setIsCompiling(false); }
  };

  const handleToggleProbe = useCallback((pin: string) => setProbedPins((prev) => (prev.includes(pin) ? prev.filter((p) => p !== pin) : [...prev, pin])), []);
  const handleProbeEndpoint = useCallback((endpoint: string) => { const pin = resolveEndpointMcuPin(diagram, endpoint, pressedParts); if (pin) handleToggleProbe(pin); }, [diagram, pressedParts, handleToggleProbe]);
  const handlePinClick = useCallback((endpoint: string) => {
    setPendingPin((prev) => {
      if (!prev) return endpoint;
      if (prev === endpoint) return null;
      setDiagram((diag) => diag.connections.some(([a, b]) => (a === prev && b === endpoint) || (a === endpoint && b === prev)) ? diag : { ...diag, connections: [...diag.connections, [prev, endpoint, wireColor, []]] });
      return null;
    });
  }, [wireColor]);
  const visualState: VisualSyncState = useMemo(() => ({ pinStates, isRunning, servoAngles: periph.servoAngles, buzzerActive: periph.buzzerActive, lcdState, oledBuffer, neopixelRgb }), [pinStates, isRunning, periph.servoAngles, periph.buzzerActive, lcdState, oledBuffer, neopixelRgb]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-950 text-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-4 py-2">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold tracking-wide text-slate-100">SimuTrace</span>
          <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-xs text-slate-400">ATmega328P · 16 MHz</span>
          <select aria-label="Circuit presets" value={presetId} onChange={(e) => { const p = CIRCUIT_PRESETS.find((x) => x.id === e.target.value); if (!p) return; setPresetId(p.id); setCode(p.code); applyDiagram(p.diagram); setError(null); if (isRunning) sendCommand({ type: 'stop' }); resetRuntimeState(); }} className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-slate-200">
            {CIRCUIT_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
          <button type="button" onClick={async () => { const r = await autoWireFromCode(code); applyDiagram(r.diagram); setRightView('workbench'); setWiringNotice(`Auto-wired ${r.diagram.parts.length} parts (${r.source}).`); }} className="rounded border border-sky-700 bg-sky-900/40 px-2.5 py-1 text-xs font-medium text-sky-200 hover:bg-sky-800/60">Auto-Wire from Code</button>
          <button type="button" onClick={() => { const iss = checkWiringMismatches(code, diagram, pressedParts); setWiringIssues(iss); setWiringNotice(iss.length === 0 ? 'Check Wiring: all sketch pins match diagram.json.' : `Check Wiring: ${iss.length} mismatch(es) highlighted.`); }} className="rounded border border-amber-700 bg-amber-900/30 px-2.5 py-1 text-xs font-medium text-amber-200 hover:bg-amber-800/50">Check Wiring</button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 font-mono text-xs text-slate-400">{isCompiling ? 'Compiling...' : isRunning ? `Running · ${((cycles / CLOCK_HZ) * 1000).toFixed(0)} ms` : 'Stopped'}</span>
          <button type="button" onClick={handleRun} disabled={isRunning || isCompiling || ercReport.hasShortCircuit} className="rounded bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40">{isCompiling ? 'Compiling...' : 'Run'}</button>
          <button type="button" onClick={() => sendCommand({ type: 'stop' })} disabled={!isRunning} className="rounded bg-rose-600 px-3 py-1 text-xs font-medium text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-40">Stop</button>
          <button type="button" onClick={() => { setError(null); resetRuntimeState(); sendCommand({ type: 'reset' }); }} disabled={isCompiling} className="rounded bg-slate-700 px-3 py-1 text-xs font-medium text-slate-100 hover:bg-slate-600 disabled:opacity-40">Reset</button>
          <ProjectMenu onExportJson={() => exportDiagramJson(diagram)} onImportFile={async (file) => { try { applyDiagram(parseDiagramJson(await file.text())); setError(null); } catch (err) { setError(err instanceof Error ? err.message : 'Failed to import diagram JSON.'); } }} onCopyShareLink={async () => { const h = await encodeShareHash(code, diagram); window.history.replaceState(null, '', h); await navigator.clipboard?.writeText(window.location.href); }} />
        </div>
      </header>
      <DebuggerBar regs={debugRegs} pausedLine={pausedLine} onContinue={() => { setDebugRegs(null); sendCommand({ type: 'CONTINUE' }); }} onStep={() => sendCommand({ type: 'STEP' })} />
      {(ercReport.hasShortCircuit || error) && <pre className="max-h-36 overflow-auto whitespace-pre-wrap border-b border-rose-800 bg-rose-950/70 px-4 py-2 font-mono text-xs text-rose-200">{ercReport.hasShortCircuit ? `${ercReport.shortMessage} — simulation halted.` : error}</pre>}
      {wiringNotice && <div className="border-b border-slate-800 bg-slate-900/90 px-4 py-1 font-mono text-xs text-sky-300">{wiringNotice}</div>}
      <main className="flex min-h-0 flex-1 flex-col">
        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-2">
          <section className="min-h-0 border-b border-slate-800 md:border-r md:border-b-0"><CodeEditor code={code} diagram={diagram} breakpoints={breakpoints} pausedLine={pausedLine} onCodeChange={(c) => { setCode(c); setWiringIssues([]); }} onDiagramChange={(d) => { setDiagram(d); setWiringIssues([]); }} onToggleBreakpoint={(ln) => setBreakpoints((prev) => (prev.includes(ln) ? prev.filter((x) => x !== ln) : [...prev, ln].sort((a, b) => a - b)))} /></section>
          <section className="flex min-h-0 flex-col">
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-3 pt-1.5 text-xs">
              <div className="flex items-center gap-1">
                {(['workbench', 'schematic', 'bom'] as const).map((view) => (
                  <button key={view} type="button" onClick={() => setRightView(view)} className={`rounded-t border border-b-0 px-3 py-1 font-medium capitalize ${rightView === view ? 'border-slate-700 bg-slate-950 text-slate-100' : 'border-transparent text-slate-400 hover:text-slate-200'}`}>{view === 'bom' ? 'BOM' : view}</button>
                ))}
              </div>
              {ercReport.issues.length > 0 && <span className="font-mono text-[11px] text-amber-300">ERC: {ercReport.issues.length} issue{ercReport.issues.length > 1 ? 's' : ''}</span>}
            </div>
            {rightView === 'workbench' && (
              <>
                <ComponentPalette selectedPartId={selectedPartId} pendingPin={pendingPin} wireColor={wireColor} probeMode={probeMode} onSelectWireColor={setWireColor} onToggleProbeMode={() => setProbeMode((v) => !v)} onAddPart={(type: PartType) => setDiagram((prev) => ({ ...prev, parts: [...prev.parts, createPart(new Set(prev.parts.map((p) => p.id)), type, prev.parts.length)] }))} onDeleteSelected={() => { if (!selectedPartId) return; setDiagram((prev) => ({ ...prev, parts: prev.parts.filter((p) => p.id !== selectedPartId), connections: prev.connections.filter(([a, b]) => !a.startsWith(`${selectedPartId}:`) && !b.startsWith(`${selectedPartId}:`)) })); setSelectedPartId(null); setPendingPin(null); }} onCancelWire={() => setPendingPin(null)} />
                <div className="min-h-0 flex-1"><CircuitCanvas diagram={diagram} visualState={visualState} ercReport={ercReport} selectedPartId={selectedPartId} pendingPin={pendingPin} probeMode={probeMode} probedPins={probedPins} onSelectPart={(id) => { setSelectedPartId(id); if (!id) setPendingPin(null); }} onMovePart={(id, left, top) => setDiagram((prev) => ({ ...prev, parts: prev.parts.map((p) => (p.id === id ? { ...p, left, top } : p)) }))} onUpdatePartAttr={(id, k, v) => setDiagram((prev) => ({ ...prev, parts: prev.parts.map((p) => (p.id === id ? { ...p, attrs: { ...p.attrs, [k]: v } } : p)) }))} onPinClick={handlePinClick} onProbeEndpoint={handleProbeEndpoint} onDeleteConnection={(idx) => setDiagram((prev) => ({ ...prev, connections: prev.connections.filter((_, i) => i !== idx) }))} onPressChange={(id, pressed) => setPressedParts((prev) => ({ ...prev, [id]: pressed }))} /></div>
              </>
            )}
            {rightView === 'schematic' && <div className="min-h-0 flex-1"><SchematicView diagram={diagram} /></div>}
            {rightView === 'bom' && <div className="min-h-0 flex-1"><BomView diagram={diagram} /></div>}
          </section>
        </div>
        <div className={`grid shrink-0 grid-cols-1 md:grid-cols-2 ${analyzerCollapsed ? 'h-9' : 'h-48'}`}>
          <SerialMonitor output={serialOutput} onAppendOutput={(chunk) => setSerialOutput((prev) => prev + chunk)} onClear={() => setSerialOutput('')} />
          <LogicAnalyzer probedPins={probedPins} waveforms={waveforms} latestCycle={cycles} clockHz={CLOCK_HZ} collapsed={analyzerCollapsed} onToggleCollapse={() => setAnalyzerCollapsed((c) => !c)} onToggleProbe={handleToggleProbe} onClearWaveforms={() => setWaveforms({})} />
        </div>
      </main>
    </div>
  );
}

export default App;
