import React, { useRef, useState } from 'react';
import {
  Camera,
  Check,
  Download,
  FolderOpen,
  Grid2x2,
  Moon,
  Pause,
  Play,
  PlusCircle,
  Redo2,
  RotateCcw,
  Share2,
  Sun,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { encodeDesignToHash, parseDesignJson } from '../../core/serializer';
import { CameraMode, useDesignerStore } from '../../store/useDesignerStore';

interface TopToolbarProps {
  onOpenBoardModal: () => void;
  onOpenExportModal: () => void;
}

export const TopToolbar: React.FC<TopToolbarProps> = ({
  onOpenBoardModal,
  onOpenExportModal,
}) => {
  const designName = useDesignerStore((s) => s.designName);
  const setDesignName = useDesignerStore((s) => s.setDesignName);
  const simStatus = useDesignerStore((s) => s.simStatus);
  const startSimulation = useDesignerStore((s) => s.startSimulation);
  const pauseSimulation = useDesignerStore((s) => s.pauseSimulation);
  const resumeSimulation = useDesignerStore((s) => s.resumeSimulation);
  const resetSimulation = useDesignerStore((s) => s.resetSimulation);
  const spawnMoreMarbles = useDesignerStore((s) => s.spawnMoreMarbles);
  const cameraMode = useDesignerStore((s) => s.cameraMode);
  const setCameraMode = useDesignerStore((s) => s.setCameraMode);
  const theme = useDesignerStore((s) => s.theme);
  const toggleTheme = useDesignerStore((s) => s.toggleTheme);
  const undo = useDesignerStore((s) => s.undo);
  const redo = useDesignerStore((s) => s.redo);
  const canUndo = useDesignerStore((s) => s.past.length > 0);
  const canRedo = useDesignerStore((s) => s.future.length > 0);
  const clearPieces = useDesignerStore((s) => s.clearPieces);
  const loadDocument = useDesignerStore((s) => s.loadDocument);
  const exportDocument = useDesignerStore((s) => s.exportDocument);
  const pieceCount = useDesignerStore((s) => s.pieces.length);

  const [menuOpen, setMenuOpen] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleShareUrl = async () => {
    const hash = encodeDesignToHash(exportDocument());
    window.history.replaceState(null, '', hash);
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    }
  };

  const handleExportJson = () => {
    const doc = exportDocument();
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${doc.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'marble-run'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setMenuOpen(false);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      loadDocument(parseDesignJson(text));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Could not import JSON file.');
    } finally {
      e.target.value = '';
      setMenuOpen(false);
    }
  };

  return (
    <header className="pointer-events-none fixed top-2 sm:top-3 left-2 sm:left-3 right-2 sm:right-3 z-20 flex items-center justify-between gap-1.5 sm:gap-2 safe-pt">
      {/* Left: Brand + Design Name + File + Boards */}
      <div className="pointer-events-auto toy-panel px-2 sm:px-3 py-1.5 sm:py-2 flex items-center gap-1.5 sm:gap-2.5 min-w-0">
        <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-gradient-to-br from-rose-500 via-amber-400 to-teal-400 flex items-center justify-center text-white font-black text-xs sm:text-sm shadow-sm shrink-0">
          S
        </div>
        <input
          value={designName}
          onChange={(e) => setDesignName(e.target.value)}
          aria-label="Design Name"
          className="bg-transparent font-extrabold text-xs sm:text-sm lg:text-base text-slate-800 dark:text-slate-100 w-24 sm:w-36 lg:w-44 min-w-0 focus:outline-none focus:ring-2 focus:ring-sky-400 rounded-lg px-1 sm:px-1.5 py-0.5 truncate"
        />

        <div className="relative">
          <button
            onClick={() => setMenuOpen((o) => !o)}
            className="toy-btn p-1.5 sm:px-2.5 sm:py-1.5 text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
            title="File menu"
          >
            <FolderOpen className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            <span className="hidden md:inline">File</span>
          </button>

          {menuOpen && (
            <div className="absolute left-0 mt-2 w-52 toy-panel p-2 z-50 space-y-1">
              <button
                onClick={handleExportJson}
                className="w-full flex items-center gap-2 px-2.5 py-2 sm:py-1.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" /> Save JSON Backup
              </button>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex items-center gap-2 px-2.5 py-2 sm:py-1.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Upload className="w-3.5 h-3.5" /> Load JSON File
              </button>
              <div className="border-t border-slate-200 dark:border-slate-700 my-1" />
              <button
                onClick={() => {
                  clearPieces();
                  setMenuOpen(false);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 sm:py-1.5 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
              >
                <Trash2 className="w-3.5 h-3.5" /> Clear All Pieces
              </button>
            </div>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportJson}
            className="hidden"
          />
        </div>

        <button
          onClick={onOpenBoardModal}
          className="toy-btn p-1.5 sm:px-2.5 sm:py-1.5 text-xs bg-amber-100 hover:bg-amber-200 dark:bg-amber-900/50 dark:hover:bg-amber-900/80 text-amber-900 dark:text-amber-200"
          title="Configure IKEA Skadis pegboards"
        >
          <Grid2x2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
          <span className="hidden sm:inline">Boards</span>
        </button>
      </div>

      {/* Center: Physics Simulation Controls (desktop only; mobile uses thumb-friendly bottom dock) */}
      <div className="pointer-events-auto hidden lg:flex toy-panel px-2.5 py-1.5 items-center gap-1.5">
        <button
          onClick={() =>
            simStatus === 'idle' ? startSimulation(1) : spawnMoreMarbles(1)
          }
          disabled={pieceCount === 0}
          className="toy-btn px-3 py-1.5 text-xs bg-emerald-500 hover:bg-emerald-400 text-white shadow-sm"
          title="Drop 1 marble and start simulation"
        >
          <PlusCircle className="w-3.5 h-3.5" />
          1 Ball
        </button>

        <button
          onClick={() =>
            simStatus === 'idle' ? startSimulation(3) : spawnMoreMarbles(3)
          }
          disabled={pieceCount === 0}
          className="toy-btn px-3 py-1.5 text-xs bg-sky-500 hover:bg-sky-400 text-white shadow-sm"
          title="Drop 3 marbles in sequence and start simulation"
        >
          <PlusCircle className="w-3.5 h-3.5" />
          3 Balls
        </button>

        {simStatus !== 'idle' && (
          <>
            {simStatus === 'running' ? (
              <button
                onClick={pauseSimulation}
                className="toy-btn px-3 py-1.5 text-xs bg-amber-500 hover:bg-amber-400 text-white"
                title="Pause simulation (Space)"
              >
                <Pause className="w-3.5 h-3.5 fill-current" />
                Pause
              </button>
            ) : (
              <button
                onClick={resumeSimulation}
                className="toy-btn px-3 py-1.5 text-xs bg-emerald-600 hover:bg-emerald-500 text-white"
                title="Resume simulation (Space)"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Resume
              </button>
            )}

            <button
              onClick={resetSimulation}
              className="toy-btn px-2.5 py-1.5 text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
              title="Reset simulation"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </>
        )}

        <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 mx-1 hidden md:block" />

        {/* Camera mode */}
        <div className="hidden md:flex items-center bg-slate-100 dark:bg-slate-800 rounded-xl p-0.5">
          {(['orbit', 'front', 'follow'] as CameraMode[]).map((mode) => (
            <button
              key={mode}
              onClick={() => setCameraMode(mode)}
              className={`px-2 py-1 rounded-lg text-[11px] font-extrabold capitalize transition-colors ${
                cameraMode === mode
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {mode === 'orbit' && <Camera className="w-3 h-3 inline mr-1 -mt-0.5" />}
              {mode}
            </button>
          ))}
        </div>
      </div>

      {/* Right: Undo/Redo, Share, Theme, Export 3D Print */}
      <div className="pointer-events-auto toy-panel px-1.5 sm:px-2.5 py-1.5 flex items-center gap-1 sm:gap-1.5 shrink-0">
        <button
          onClick={undo}
          disabled={!canUndo}
          className="toy-btn p-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
          title="Undo (Ctrl+Z)"
        >
          <Undo2 className="w-4 h-4" />
        </button>
        <button
          onClick={redo}
          disabled={!canRedo}
          className="toy-btn p-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
          title="Redo (Ctrl+Y)"
        >
          <Redo2 className="w-4 h-4" />
        </button>
        <button
          onClick={handleShareUrl}
          className="hidden sm:inline-flex toy-btn p-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
          title="Copy shareable link"
        >
          {copiedShare ? (
            <Check className="w-4 h-4 text-emerald-500" />
          ) : (
            <Share2 className="w-4 h-4" />
          )}
        </button>
        <button
          onClick={toggleTheme}
          className="toy-btn p-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
          title="Toggle light/dark mode"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
        </button>
        <button
          onClick={onOpenExportModal}
          disabled={pieceCount === 0}
          className="toy-btn px-2.5 sm:px-3.5 py-1.5 text-xs bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm"
          title="Export STLs for 3D printing"
        >
          <Download className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
          <span className="hidden sm:inline">Export STLs</span>
          <span className="sm:hidden">STL</span>
        </button>
      </div>
    </header>
  );
};
