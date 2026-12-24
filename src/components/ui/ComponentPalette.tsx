import React, { useState } from 'react';
import { FlipHorizontal2, Layers, X } from 'lucide-react';
import {
  PIECE_CATALOG,
  PIECE_LIST,
  PieceCategory,
  PLA_COLORS,
} from '../../core/catalog';
import { useDesignerStore } from '../../store/useDesignerStore';

const CATEGORIES: Array<{ id: PieceCategory | 'all'; label: string }> = [
  { id: 'all', label: `All (${PIECE_LIST.length})` },
  { id: 'start', label: 'Start' },
  { id: 'track', label: 'Rails' },
  { id: 'turn', label: 'Turns' },
  { id: 'drop', label: 'Drops' },
  { id: 'special', label: 'Special' },
  { id: 'finish', label: 'Finish' },
];

interface ComponentPaletteProps {
  variant?: 'sidebar' | 'drawer';
  onPieceChosen?: () => void;
}

export const ComponentPalette: React.FC<ComponentPaletteProps> = ({
  variant = 'sidebar',
  onPieceChosen,
}) => {
  const placingType = useDesignerStore((s) => s.placingType);
  const placingMirrored = useDesignerStore((s) => s.placingMirrored);
  const placingColor = useDesignerStore((s) => s.placingColor);
  const startPlacing = useDesignerStore((s) => s.startPlacing);
  const togglePlacingMirrored = useDesignerStore((s) => s.togglePlacingMirrored);
  const setPlacingColor = useDesignerStore((s) => s.setPlacingColor);

  const [category, setCategory] = useState<PieceCategory | 'all'>('all');

  const visiblePieces =
    category === 'all'
      ? PIECE_LIST
      : PIECE_LIST.filter((p) => p.category === category);

  const activeItem = placingType ? PIECE_CATALOG[placingType] : null;

  const panelContent = (
    <div
      className={
        variant === 'sidebar'
          ? 'pointer-events-auto toy-panel flex flex-col max-h-full overflow-hidden'
          : 'flex flex-col max-h-full overflow-hidden'
      }
    >
      <div className="px-3.5 pt-3 pb-2 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-sky-500" />
            Track Parts
          </h2>
          <span className="text-[11px] font-bold text-slate-400">
            {variant === 'drawer' ? 'Tap to place' : 'Click to place'}
          </span>
        </div>

        <div className="flex flex-wrap gap-1 mt-2">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              onClick={() => setCategory(c.id)}
              className={`px-2.5 py-1 lg:px-2 lg:py-0.5 rounded-lg text-[11px] font-extrabold transition-colors ${
                category === c.id
                  ? 'bg-slate-800 dark:bg-sky-500 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Piece list */}
      <div
        className={
          variant === 'drawer'
            ? 'p-2.5 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-2 flex-1'
            : 'p-2 overflow-y-auto space-y-1.5 flex-1'
        }
      >
        {visiblePieces.map((item) => {
          const isSelected = placingType === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                const next = isSelected ? null : item.id;
                startPlacing(next);
                if (next && onPieceChosen) onPieceChosen();
              }}
              className={`w-full text-left p-2.5 rounded-xl border-2 transition-all flex items-start gap-2.5 ${
                isSelected
                  ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/50 shadow-sm'
                  : 'border-transparent hover:border-slate-200 dark:hover:border-slate-700 bg-slate-50/80 dark:bg-slate-800/50'
              }`}
            >
              <span
                className="w-4 h-4 rounded-md shrink-0 mt-0.5 shadow-inner border border-black/10"
                style={{ backgroundColor: item.defaultColor }}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate">
                    {variant === 'drawer' ? item.shortName : item.name}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5 line-clamp-2">
                  {item.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Active placement controls (shown inside desktop sidebar) */}
      {variant === 'sidebar' && activeItem && (
        <div className="p-3 bg-sky-50 dark:bg-slate-800/90 border-t-2 border-sky-200 dark:border-slate-700 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-sky-900 dark:text-sky-200 truncate">
              Placing: {activeItem.shortName}
            </span>
            <button
              onClick={() => startPlacing(null)}
              className="p-1 rounded-lg hover:bg-sky-200/70 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
              title="Cancel (Esc)"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {activeItem.canMirror && (
            <button
              onClick={togglePlacingMirrored}
              className={`toy-btn w-full py-1.5 text-xs ${
                placingMirrored
                  ? 'bg-sky-600 text-white'
                  : 'bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-600'
              }`}
            >
              <FlipHorizontal2 className="w-3.5 h-3.5" />
              {placingMirrored ? 'Mirrored (R → L)' : 'Normal (L → R)'}
              <kbd className="ml-1 text-[10px] opacity-70">[M]</kbd>
            </button>
          )}

          <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
            {PLA_COLORS.map((c) => (
              <button
                key={c.hex}
                onClick={() => setPlacingColor(c.hex)}
                title={c.name}
                className={`w-5 h-5 rounded-full border-2 transition-transform ${
                  placingColor === c.hex
                    ? 'scale-110 border-slate-900 dark:border-white'
                    : 'border-white/70 dark:border-slate-700'
                }`}
                style={{ backgroundColor: c.hex }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );

  if (variant === 'drawer') {
    return panelContent;
  }

  return (
    <aside className="pointer-events-none hidden lg:flex fixed left-3 top-20 bottom-3 z-10 flex-col gap-2 w-64">
      {panelContent}
    </aside>
  );
};
