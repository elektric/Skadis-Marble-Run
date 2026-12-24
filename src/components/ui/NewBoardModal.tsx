import React, { useState } from 'react';
import { Grid2x2, Plus, X } from 'lucide-react';
import { BOARD_SIZES, BoardFinish, BoardInstance, BoardSizeId } from '../../core/skadisGrid';
import { useDesignerStore } from '../../store/useDesignerStore';

interface NewBoardModalProps {
  open: boolean;
  onClose: () => void;
}

const FINISHES: Array<{ id: BoardFinish; label: string; swatch: string }> = [
  { id: 'birch', label: 'Wood / Birch', swatch: '#DDB892' },
  { id: 'white', label: 'White', swatch: '#F6F5F0' },
  { id: 'black', label: 'Black', swatch: '#27292E' },
];

const SIZE_ORDER: BoardSizeId[] = ['76x56', '56x56', '36x56'];

export const NewBoardModal: React.FC<NewBoardModalProps> = ({ open, onClose }) => {
  const loadDocument = useDesignerStore((s) => s.loadDocument);
  const mountMode = useDesignerStore((s) => s.mountMode);
  const fitTolerance = useDesignerStore((s) => s.fitTolerance);

  const [size, setSize] = useState<BoardSizeId>('76x56');
  const [boardCount, setBoardCount] = useState<1 | 2>(1);
  const [finish, setFinish] = useState<BoardFinish>('birch');
  const [name, setName] = useState('My Marble Run');

  if (!open) return null;

  const handleCreate = () => {
    const spec = BOARD_SIZES[size];
    const boards: BoardInstance[] =
      boardCount === 2
        ? [
            { id: 'board-1', size, xMm: 0, yMm: 0, finish },
            { id: 'board-2', size, xMm: spec.widthMm, yMm: 0, finish },
          ]
        : [{ id: 'board-1', size, xMm: 0, yMm: 0, finish }];

    loadDocument({
      version: 1,
      name: name.trim() || 'My Marble Run',
      marbleDiameterMm: 16,
      mountMode,
      fitTolerance,
      boards,
      pieces: [],
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-sm p-3 sm:p-4">
      <div className="toy-panel w-full max-w-md p-4 sm:p-5 space-y-4 max-h-[90dvh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-900/60 text-sky-600 dark:text-sky-300 flex items-center justify-center">
              <Grid2x2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-900 dark:text-white">
                New Blank Skadis Board
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Choose your IKEA Skadis board size to start from scratch.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Design Name */}
        <div>
          <label className="block text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-1">
            Run Name
          </label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="My Marble Run"
            className="w-full rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        {/* Board Size */}
        <div>
          <div className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-1.5">
            Pegboard Size
          </div>
          <div className="grid grid-cols-3 gap-2">
            {SIZE_ORDER.map((id) => {
              const spec = BOARD_SIZES[id];
              const active = size === id;
              return (
                <button
                  key={id}
                  onClick={() => setSize(id)}
                  className={`p-2.5 rounded-xl border-2 text-left transition-all ${
                    active
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/50 text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <div className="text-xs font-black">{spec.shortLabel} cm</div>
                  <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">
                    {id === '76x56' ? 'Large' : id === '56x56' ? 'Medium' : 'Small'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Layout: 1 vs 2 boards */}
        <div>
          <div className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-1.5">
            Board Layout
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { count: 1 as const, label: 'Single Board', sub: `${BOARD_SIZES[size].widthMm / 10} × 56 cm` },
                { count: 2 as const, label: '2 Side-by-Side', sub: `${(BOARD_SIZES[size].widthMm * 2) / 10} × 56 cm` },
              ]
            ).map((opt) => (
              <button
                key={opt.count}
                onClick={() => setBoardCount(opt.count)}
                className={`p-2.5 rounded-xl border-2 text-left transition-all ${
                  boardCount === opt.count
                    ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/50 text-slate-900 dark:text-white'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <div className="text-xs font-black">{opt.label}</div>
                <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">
                  {opt.sub}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Finish */}
        <div>
          <div className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-1.5">
            Pegboard Finish
          </div>
          <div className="grid grid-cols-3 gap-2">
            {FINISHES.map((f) => (
              <button
                key={f.id}
                onClick={() => setFinish(f.id)}
                className={`flex items-center gap-2 p-2 rounded-xl border-2 text-xs font-extrabold transition-all ${
                  finish === f.id
                    ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/50 text-slate-900 dark:text-white'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <span
                  className="w-4 h-4 rounded-md border border-black/15 shrink-0"
                  style={{ backgroundColor: f.swatch }}
                />
                <span className="truncate">{f.label.split(' ')[0]}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            onClick={onClose}
            className="toy-btn px-4 py-2 text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
          >
            Cancel
          </button>
          <button
            onClick={handleCreate}
            className="toy-btn px-5 py-2 text-xs bg-sky-500 hover:bg-sky-400 text-white shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Create Blank Board
          </button>
        </div>
      </div>
    </div>
  );
};
