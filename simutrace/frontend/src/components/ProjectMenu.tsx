import { useEffect, useRef, useState } from 'react';

interface ProjectMenuProps {
  onExportJson: () => void;
  onImportFile: (file: File) => void;
  onCopyShareLink: () => Promise<void>;
}

export function ProjectMenu({ onExportJson, onImportFile, onCopyShareLink }: ProjectMenuProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, []);

  const handleCopy = async () => {
    await onCopyShareLink();
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
    setOpen(false);
  };

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700"
      >
        {copied ? 'Link Copied' : 'Project ▾'}
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-1 w-44 rounded border border-slate-700 bg-slate-900 py-1 text-xs shadow-xl">
          <button type="button" onClick={() => { onExportJson(); setOpen(false); }} className="block w-full px-3 py-1.5 text-left text-slate-200 hover:bg-slate-800">
            Export JSON
          </button>
          <button type="button" onClick={() => { fileInputRef.current?.click(); setOpen(false); }} className="block w-full px-3 py-1.5 text-left text-slate-200 hover:bg-slate-800">
            Import JSON
          </button>
          <button type="button" onClick={handleCopy} className="block w-full px-3 py-1.5 text-left text-sky-300 hover:bg-slate-800">
            Copy Share Link
          </button>
        </div>
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onImportFile(file);
        }}
      />
    </div>
  );
}
