import React, { useState } from 'react';
import {
  Camera,
  FlipHorizontal2,
  Layers,
  Pause,
  Play,
  PlusCircle,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { PIECE_CATALOG, PLA_COLORS } from '../../core/catalog';
import { CameraMode, useDesignerStore } from '../../store/useDesignerStore';
import { ComponentPalette } from './ComponentPalette';
import { StarterRunsPanel } from './StarterRunsPanel';

interface MobileDockProps {
  onOpenNewModal: () => void;
}

const CAMERA_CYCLE: CameraMode[] = ['orbit', 'front', 'follow'];

export const MobileDock: React.FC<MobileDockProps> = ({ onOpenNewModal }) => {
  const simStatus = useDesignerStore((s) => s.simStatus);
  const startSimulation = useDesignerStore((s) => s.startSimulation);
  const pauseSimulation = useDesignerStore((s) => s.pauseSimulation);
  const resumeSimulation = useDesignerStore((s) => s.resumeSimulation);
  const resetSimulation = useDesignerStore((s) => s.resetSimulation);
  const spawnMoreMarbles = useDesignerStore((s) => s.spawnMoreMarbles);
  const cameraMode = useDesignerStore((s) => s.cameraMode);
  const setCameraMode = useDesignerStore((s) => s.setCameraMode);
  const pieceCount = useDesignerStore((s) => s.pieces.length);

  const placingType = useDesignerStore((s) => s.placingType);
  const placingMirrored = useDesignerStore((s) => s.placingMirrored);
  const placingColor = useDesignerStore((s) => s.placingColor);
  const startPlacing = useDesignerStore((s) => s.startPlacing);
  const togglePlacingMirrored = useDesignerStore((s) => s.togglePlacingMirrored);
  const setPlacingColor = useDesignerStore((s) => s.setPlacingColor);

  const selectedPieceId = useDesignerStore((s) => s.selectedPieceId);
  const pieces = useDesignerStore((s) => s.pieces);
  const selectPiece = useDesignerStore((s) => s.selectPiece);
  const updatePiece = useDesignerStore((s) => s.updatePiece);
  const deletePiece = useDesignerStore((s) => s.deletePiece);

  const [drawer, setDrawer] = useState<'parts' | 'runs' | null>(null);

  const activePlacing = placingType ? PIECE_CATALOG[placingType] : null;
  const selectedPiece = !placingType
    ? pieces.find((p) => p.id === selectedPieceId) ?? null
    : null;
  const selectedItem = selectedPiece ? PIECE_CATALOG[selectedPiece.type] : null;

  const cycleCamera = () => {
    const idx = CAMERA_CYCLE.indexOf(cameraMode);
    setCameraMode(CAMERA_CYCLE[(idx + 1) % CAMERA_CYCLE.length]);
  };

  return (
    <div className="lg:hidden">
      {/* Slide-up bottom drawer for Track Parts or Pre-made Runs */}
      {drawer && (
        <div
          className="fixed inset-0 z-30 flex flex-col justify-end bg-slate-950/45 backdrop-blur-[2px]"
          onClick={() => setDrawer(null)}
        >
          <div
            className="toy-panel rounded-b-none border-b-0 max-h-[72dvh] flex flex-col overflow-hidden safe-pb"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drag handle + close header */}
            <div className="flex items-center justify-between px-4 pt-2.5 pb-1">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-600 mx-auto" />
              <button
                onClick={() => setDrawer(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                aria-label="Close drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1">
              {drawer === 'parts' ? (
                <ComponentPalette
                  variant="drawer"
                  onPieceChosen={() => setDrawer(null)}
                />
              ) : (
                <StarterRunsPanel
                  embedded
                  onOpenNewModal={onOpenNewModal}
                  onSelectRun={() => setDrawer(null)}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating active placement bar (keeps 3D canvas unobstructed while placing!) */}
      {activePlacing && !drawer && (
        <div className="fixed bottom-[4.75rem] left-2 right-2 z-20 flex justify-center pointer-events-none">
          <div className="pointer-events-auto toy-panel px-3 py-2 w-full max-w-md space-y-2 border-sky-400 dark:border-sky-600">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-black text-sky-700 dark:text-sky-300 truncate">
                  Tap board to place: {activePlacing.shortName}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {activePlacing.canMirror && (
                  <button
                    onClick={togglePlacingMirrored}
                    className={`toy-btn px-2.5 py-1 text-[11px] ${
                      placingMirrored
                        ? 'bg-sky-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5" />
                    {placingMirrored ? 'R→L' : 'L→R'}
                  </button>
                )}
                <button
                  onClick={() => startPlacing(null)}
                  className="toy-btn px-2 py-1 text-[11px] bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" /> Done
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {PLA_COLORS.map((c) => (
                <button
                  key={c.hex}
                  onClick={() => setPlacingColor(c.hex)}
                  title={c.name}
                  className={`w-6 h-6 rounded-full border-2 shrink-0 transition-transform ${
                    placingColor === c.hex
                      ? 'scale-110 border-slate-900 dark:border-white'
                      : 'border-white/70 dark:border-slate-700'
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Floating selected piece quick-inspector bar */}
      {selectedPiece && selectedItem && !drawer && (
        <div className="fixed bottom-[4.75rem] left-2 right-2 z-20 flex justify-center pointer-events-none">
          <div className="pointer-events-auto toy-panel px-3 py-2.5 w-full max-w-md space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-black text-slate-800 dark:text-slate-100 truncate">
                  {selectedItem.name}
                </div>
                <div className="text-[10px] font-semibold text-sky-600 dark:text-sky-400">
                  Drag piece on board to reposition
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {selectedItem.canMirror && (
                  <button
                    onClick={() =>
                      updatePiece(selectedPiece.id, { mirrored: !selectedPiece.mirrored })
                    }
                    className="toy-btn px-2.5 py-1.5 text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5" /> Flip
                  </button>
                )}
                <button
                  onClick={() => deletePiece(selectedPiece.id)}
                  className="toy-btn p-1.5 bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300"
                  aria-label="Remove piece"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => selectPiece(null)}
                  className="toy-btn p-1.5 bg-slate-100 dark:bg-slate-800 text-slate-500"
                  aria-label="Deselect piece"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {PLA_COLORS.map((c) => (
                <button
                  key={c.hex}
                  onClick={() => updatePiece(selectedPiece.id, { color: c.hex })}
                  title={c.name}
                  className={`w-6 h-6 rounded-full border-2 shrink-0 transition-transform ${
                    selectedPiece.color === c.hex
                      ? 'scale-110 border-slate-900 dark:border-white'
                      : 'border-white/70 dark:border-slate-700'
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Persistent thumb-friendly bottom dock */}
      <nav className="pointer-events-none fixed bottom-2 left-2 right-2 z-20 flex justify-center safe-pb">
        <div className="pointer-events-auto toy-panel px-2 py-1.5 flex items-center justify-between gap-1.5 w-full max-w-md">
          {/* Parts drawer button */}
          <button
            onClick={() => setDrawer((d) => (d === 'parts' ? null : 'parts'))}
            className={`toy-btn px-2.5 py-2 text-xs ${
              drawer === 'parts' || activePlacing
                ? 'bg-sky-500 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Parts</span>
          </button>

          {/* Simulation controls */}
          <div className="flex items-center gap-1">
            <button
              onClick={() =>
                simStatus === 'idle' ? startSimulation(1) : spawnMoreMarbles(1)
              }
              disabled={pieceCount === 0}
              className="toy-btn px-2.5 py-2 text-xs bg-emerald-500 hover:bg-emerald-400 text-white shadow-sm"
              title="Drop 1 marble"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>1</span>
            </button>
            <button
              onClick={() =>
                simStatus === 'idle' ? startSimulation(3) : spawnMoreMarbles(3)
              }
              disabled={pieceCount === 0}
              className="toy-btn px-2.5 py-2 text-xs bg-sky-500 hover:bg-sky-400 text-white shadow-sm"
              title="Drop 3 marbles"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>3</span>
            </button>

            {simStatus !== 'idle' && (
              <>
                {simStatus === 'running' ? (
                  <button
                    onClick={pauseSimulation}
                    className="toy-btn p-2 bg-amber-500 text-white"
                    aria-label="Pause simulation"
                  >
                    <Pause className="w-4 h-4 fill-current" />
                  </button>
                ) : (
                  <button
                    onClick={resumeSimulation}
                    className="toy-btn p-2 bg-emerald-600 text-white"
                    aria-label="Resume simulation"
                  >
                    <Play className="w-4 h-4 fill-current" />
                  </button>
                )}
                <button
                  onClick={resetSimulation}
                  className="toy-btn p-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                  aria-label="Reset simulation"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </>
            )}
          </div>

          {/* Camera mode cycler + Runs drawer button */}
          <div className="flex items-center gap-1">
            <button
              onClick={cycleCamera}
              className="toy-btn px-2 py-2 text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 capitalize"
              title="Cycle camera view (Orbit / Front / Follow)"
            >
              <Camera className="w-3.5 h-3.5" />
              <span className="hidden xs:inline sm:inline">{cameraMode}</span>
            </button>

            <button
              onClick={() => setDrawer((d) => (d === 'runs' ? null : 'runs'))}
              className={`toy-btn px-2.5 py-2 text-xs ${
                drawer === 'runs'
                  ? 'bg-indigo-500 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>Runs</span>
            </button>
          </div>
        </div>
      </nav>
    </div>
  );
};
