import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { MarbleRunCanvas } from './components/scene/MarbleRunCanvas';
import { BoardManagerModal } from './components/ui/BoardManagerModal';
import { ComponentPalette } from './components/ui/ComponentPalette';
import { ExportModal } from './components/ui/ExportModal';
import { MobileDock } from './components/ui/MobileDock';
import { NewBoardModal } from './components/ui/NewBoardModal';
import { PieceInspector } from './components/ui/PieceInspector';
import { StarterRunsPanel } from './components/ui/StarterRunsPanel';
import { TopToolbar } from './components/ui/TopToolbar';
import { useDesignerStore } from './store/useDesignerStore';

export const App: React.FC = () => {
  const theme = useDesignerStore((s) => s.theme);
  const diagnostics = useDesignerStore((s) => s.diagnostics);
  const finishedCount = useDesignerStore((s) => s.finishedCount);
  const simStatus = useDesignerStore((s) => s.simStatus);

  const [boardModalOpen, setBoardModalOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [newModalOpen, setNewModalOpen] = useState(false);

  // Sync dark class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      const state = useDesignerStore.getState();

      if (e.key === 'Escape') {
        state.startPlacing(null);
        state.selectPiece(null);
      } else if (e.key.toLowerCase() === 'm') {
        if (state.placingType) {
          state.togglePlacingMirrored();
        } else if (state.selectedPieceId) {
          const p = state.pieces.find((x) => x.id === state.selectedPieceId);
          if (p) state.updatePiece(p.id, { mirrored: !p.mirrored });
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (state.selectedPieceId) {
          state.deletePiece(state.selectedPieceId);
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) state.redo();
        else state.undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        state.redo();
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (state.simStatus === 'idle') state.startSimulation(1);
        else if (state.simStatus === 'running') state.pauseSimulation();
        else state.resumeSimulation();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#F4F1EA] dark:bg-slate-950 font-sans">
      <MarbleRunCanvas />

      <TopToolbar
        onOpenBoardModal={() => setBoardModalOpen(true)}
        onOpenExportModal={() => setExportModalOpen(true)}
      />

      <ComponentPalette />

      {/* Right sidebar (desktop): NEW button + Pre-made Runs + Selected Piece Inspector */}
      <aside className="pointer-events-none hidden lg:flex fixed right-3 top-20 bottom-14 z-10 w-64 flex-col gap-2.5 overflow-y-auto">
        <StarterRunsPanel onOpenNewModal={() => setNewModalOpen(true)} />
        <PieceInspector />
      </aside>

      {/* Mobile & tablet bottom dock + slide-up drawers */}
      <MobileDock onOpenNewModal={() => setNewModalOpen(true)} />

      {/* Live simulation feedback badges */}
      {simStatus !== 'idle' && (finishedCount > 0 || diagnostics.length > 0) && (
        <div className="fixed top-16 lg:top-auto lg:bottom-4 right-2 sm:right-4 z-20 flex flex-col items-end gap-1.5 sm:gap-2 max-w-[260px] sm:max-w-xs pointer-events-none">
          {finishedCount > 0 && (
            <div className="toy-panel px-3.5 py-2 flex items-center gap-2 text-xs font-extrabold text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              {finishedCount} {finishedCount === 1 ? 'marble' : 'marbles'} reached the Finish Tray!
            </div>
          )}
          {diagnostics.slice(-2).map((d) => (
            <div
              key={d.id}
              className="toy-panel px-3.5 py-2 flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-700"
            >
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
              <span>{d.message}</span>
            </div>
          ))}
        </div>
      )}

      {/* Subtle shortcut hint bar at bottom center */}
      <div className="pointer-events-none fixed bottom-3 left-1/2 -translate-x-1/2 z-10 hidden lg:flex items-center gap-3 px-3.5 py-1.5 rounded-full bg-white/80 dark:bg-slate-900/80 backdrop-blur border border-slate-200/80 dark:border-slate-700/80 text-[11px] font-bold text-slate-500 dark:text-slate-400">
        <span>Drag: Orbit</span>
        <span>•</span>
        <span>Right-Drag: Pan</span>
        <span>•</span>
        <span>Scroll: Zoom</span>
        <span>•</span>
        <span>M: Mirror</span>
        <span>•</span>
        <span>Space: Play/Pause</span>
      </div>

      <BoardManagerModal open={boardModalOpen} onClose={() => setBoardModalOpen(false)} />
      <ExportModal open={exportModalOpen} onClose={() => setExportModalOpen(false)} />
      <NewBoardModal open={newModalOpen} onClose={() => setNewModalOpen(false)} />
    </div>
  );
};

export default App;
