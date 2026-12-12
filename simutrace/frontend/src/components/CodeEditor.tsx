import Editor, { type OnMount } from '@monaco-editor/react';
import { useEffect, useRef, useState } from 'react';
import { parseDiagramJson } from '../engine/shareLink';
import type { DiagramJson } from '../types/circuit';

interface CodeEditorProps {
  code: string;
  diagram: DiagramJson;
  breakpoints: number[];
  pausedLine: number | null;
  onCodeChange: (value: string) => void;
  onDiagramChange: (diagram: DiagramJson) => void;
  onToggleBreakpoint: (line: number) => void;
}

type EditorTab = 'sketch' | 'diagram';

export function CodeEditor({
  code, diagram, breakpoints, pausedLine, onCodeChange, onDiagramChange, onToggleBreakpoint,
}: CodeEditorProps) {
  const [activeTab, setActiveTab] = useState<EditorTab>('sketch');
  const [jsonText, setJsonText] = useState(() => JSON.stringify(diagram, null, 2));
  const [jsonError, setJsonError] = useState<string | null>(null);
  const lastAppliedJsonRef = useRef('');
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);
  const monacoRef = useRef<Parameters<OnMount>[1] | null>(null);
  const decoIdsRef = useRef<string[]>([]);
  const onToggleRef = useRef(onToggleBreakpoint);
  useEffect(() => {
    onToggleRef.current = onToggleBreakpoint;
  }, [onToggleBreakpoint]);

  useEffect(() => {
    const serialized = JSON.stringify(diagram, null, 2);
    if (serialized === lastAppliedJsonRef.current) return;
    lastAppliedJsonRef.current = serialized;
    setJsonText(serialized);
    setJsonError(null);
  }, [diagram]);

  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;
    if (activeTab !== 'sketch') {
      decoIdsRef.current = editor.deltaDecorations(decoIdsRef.current, []);
      return;
    }
    const nextDecos = [
      ...breakpoints.map((line) => ({
        range: new monaco.Range(line, 1, line, 1),
        options: { isWholeLine: false, glyphMarginClassName: 'sim-bp-glyph', glyphMarginHoverMessage: { value: `Breakpoint at line ${line}` } },
      })),
      ...(pausedLine
        ? [{ range: new monaco.Range(pausedLine, 1, pausedLine, 1), options: { isWholeLine: true, className: 'sim-paused-line' } }]
        : []),
    ];
    decoIdsRef.current = editor.deltaDecorations(decoIdsRef.current, nextDecos);
  }, [activeTab, breakpoints, pausedLine]);

  const handleMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
    editor.onMouseDown((e) => {
      const t = e.target.type;
      const line = e.target.position?.lineNumber;
      if (line && (t === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN || t === monaco.editor.MouseTargetType.GUTTER_LINE_NUMBERS)) {
        onToggleRef.current(line);
      }
    });
  };

  const handleEditorChange = (value: string | undefined) => {
    const next = value ?? '';
    if (activeTab === 'sketch') { onCodeChange(next); return; }
    setJsonText(next);
    try {
      const parsed = parseDiagramJson(next);
      lastAppliedJsonRef.current = JSON.stringify(parsed, null, 2);
      setJsonError(null);
      onDiagramChange(parsed);
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'Invalid JSON');
    }
  };

  return (
    <div className="flex h-full flex-col bg-slate-900">
      <div className="flex items-center justify-between border-b border-slate-800 px-2 pt-1.5 text-xs">
        <div className="flex items-center gap-1">
          {([['sketch', 'sketch.ino'], ['diagram', 'diagram.json']] as const).map(([tab, label]) => (
            <button key={tab} type="button" onClick={() => setActiveTab(tab)} className={`rounded-t border border-b-0 px-3 py-1 font-mono ${activeTab === tab ? 'border-slate-700 bg-slate-950 font-medium text-slate-100' : 'border-transparent text-slate-400 hover:text-slate-200'}`}>
              {label}
            </button>
          ))}
        </div>
        <span className={`px-2 font-mono text-[11px] ${jsonError && activeTab === 'diagram' ? 'text-rose-400' : 'text-slate-400'}`}>
          {activeTab === 'sketch' ? `C++ / AVR · ${breakpoints.length} BP` : jsonError ? 'Invalid JSON' : 'JSON Sync'}
        </span>
      </div>
      <div className="min-h-0 flex-1">
        <Editor
          height="100%"
          path={activeTab === 'sketch' ? 'sketch.ino' : 'diagram.json'}
          language={activeTab === 'sketch' ? 'cpp' : 'json'}
          theme="vs-dark"
          value={activeTab === 'sketch' ? code : jsonText}
          onMount={handleMount}
          onChange={handleEditorChange}
          options={{ minimap: { enabled: false }, fontSize: 13, lineNumbers: 'on', glyphMargin: true, scrollBeyondLastLine: false, automaticLayout: true, tabSize: 2 }}
        />
      </div>
    </div>
  );
}
