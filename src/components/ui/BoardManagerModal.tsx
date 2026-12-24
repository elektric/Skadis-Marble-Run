import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { BOARD_SIZES, BoardFinish, BoardSizeId } from '../../core/skadisGrid';
import { useDesignerStore } from '../../store/useDesignerStore';

interface BoardManagerModalProps {
  open: boolean;
  onClose: () => void;
}

const FINISHES: Array<{ id: BoardFinish; label: string; swatch: string }> = [
  { id: 'white', label: 'White', swatch: '#F6F5F0' },
  { id: 'birch', label: 'Wood / Birch', swatch: '#DDB892' },
  { id: 'black', label: 'Black', swatch: '#27292E' },
];

export const BoardManagerModal: React.FC<BoardManagerModalProps> = ({ open, onClose }) => {
  const boards = useDesignerStore((s) => s.boards);
  const addBoard = useDesignerStore((s) => s.addBoard);
  const removeBoard = useDesignerStore((s) => s.removeBoard);
  const setBoardFinish = useDesignerStore((s) => s.setBoardFinish);
  const setSingleBoardSize = useDesignerStore((s) => s.setSingleBoardSize);

  const [newSize, setNewSize] = useState<BoardSizeId>('76x56');

  if (!open) return null;

  const currentFinish = boards[0]?.finish ?? 'birch';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-sm p-3 sm:p-4">
      <div className="toy-panel w-full max-w-lg p-4 sm:p-5 space-y-4 max-h-[90dvh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-black text-slate-900 dark:text-white">
              IKEA Skadis Pegboard Setup
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Join 36×56, 56×56, or 76×56 cm boards to expand your marble run canvas.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Finish selector */}
        <div>
          <div className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-1.5">
            Pegboard Finish
          </div>
          <div className="grid grid-cols-3 gap-2">
            {FINISHES.map((f) => (
              <button
                key={f.id}
                onClick={() => setBoardFinish(f.id)}
                className={`flex items-center gap-2 p-2.5 rounded-xl border-2 text-xs font-extrabold transition-all ${
                  currentFinish === f.id
                    ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-slate-900 dark:text-white'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <span
                  className="w-5 h-5 rounded-md border border-black/15 shrink-0"
                  style={{ backgroundColor: f.swatch }}
                />
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Active boards list */}
        <div>
          <div className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-1.5">
            Active Boards ({boards.length})
          </div>
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {boards.map((b, idx) => (
              <div
                key={b.id}
                className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700"
              >
                <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                  Board {idx + 1}
                  <span className="ml-2 font-mono text-[11px] font-normal text-slate-400">
                    ({b.xMm / 10}, {b.yMm / 10} cm)
                  </span>
                </span>
                <div className="flex items-center gap-1.5">
                  <select
                    value={b.size}
                    onChange={(e) => setSingleBoardSize(b.id, e.target.value as BoardSizeId)}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-bold text-slate-800 dark:text-slate-100"
                  >
                    {Object.values(BOARD_SIZES).map((spec) => (
                      <option key={spec.id} value={spec.id}>
                        {spec.label}
                      </option>
                    ))}
                  </select>
                  {boards.length > 1 && (
                    <button
                      onClick={() => removeBoard(b.id)}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      title="Remove board"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Join another board */}
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
              Join Another Board
            </span>
            <select
              value={newSize}
              onChange={(e) => setNewSize(e.target.value as BoardSizeId)}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-bold text-slate-800 dark:text-slate-100"
            >
              {Object.values(BOARD_SIZES).map((spec) => (
                <option key={spec.id} value={spec.id}>
                  {spec.label}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {(['left', 'right', 'top', 'bottom'] as const).map((side) => (
              <button
                key={side}
                onClick={() => addBoard(newSize, side)}
                className="toy-btn py-1.5 text-xs bg-white dark:bg-slate-700 hover:bg-sky-50 dark:hover:bg-slate-600 border border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-100 capitalize"
              >
                <Plus className="w-3 h-3" /> {side}
              </button>
            ))}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            onClick={onClose}
            className="toy-btn px-5 py-2 text-xs bg-slate-900 dark:bg-sky-500 text-white"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
