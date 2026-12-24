import React from 'react';
import { FlipHorizontal2, Trash2, X } from 'lucide-react';
import { PIECE_CATALOG, PLA_COLORS } from '../../core/catalog';
import { useDesignerStore } from '../../store/useDesignerStore';

export const PieceInspector: React.FC = () => {
  const selectedPieceId = useDesignerStore((s) => s.selectedPieceId);
  const pieces = useDesignerStore((s) => s.pieces);
  const selectPiece = useDesignerStore((s) => s.selectPiece);
  const updatePiece = useDesignerStore((s) => s.updatePiece);
  const deletePiece = useDesignerStore((s) => s.deletePiece);

  const piece = pieces.find((p) => p.id === selectedPieceId);
  if (!piece) return null;

  const item = PIECE_CATALOG[piece.type];

  return (
    <div className="pointer-events-auto toy-panel p-3.5 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[10px] font-black uppercase tracking-wider text-sky-500">
            Selected Piece
          </div>
          <h3 className="text-sm font-black text-slate-800 dark:text-slate-100">
            {item.name}
          </h3>
          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            Slot ({piece.xMm} mm, {piece.yMm} mm)
          </div>
          <div className="text-[11px] text-sky-600 dark:text-sky-400 font-semibold mt-0.5">
            Drag piece on board to move
          </div>
        </div>
        <button
          onClick={() => selectPiece(null)}
          className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {item.canMirror && (
        <button
          onClick={() => updatePiece(piece.id, { mirrored: !piece.mirrored })}
          className="toy-btn w-full py-2 text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100"
        >
          <FlipHorizontal2 className="w-3.5 h-3.5" />
          Flip Direction ({piece.mirrored ? 'R → L' : 'L → R'})
        </button>
      )}

      <div>
        <div className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 mb-1.5">
          PLA Filament Color
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PLA_COLORS.map((c) => (
            <button
              key={c.hex}
              onClick={() => updatePiece(piece.id, { color: c.hex })}
              title={c.name}
              className={`w-6 h-6 rounded-full border-2 transition-transform ${
                piece.color === c.hex
                  ? 'scale-110 border-slate-900 dark:border-white'
                  : 'border-white/70 dark:border-slate-700'
              }`}
              style={{ backgroundColor: c.hex }}
            />
          ))}
        </div>
      </div>

      <button
        onClick={() => deletePiece(piece.id)}
        className="toy-btn w-full py-2 text-xs bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-300"
      >
        <Trash2 className="w-3.5 h-3.5" />
        Remove Piece <kbd className="text-[10px] opacity-70">[Del]</kbd>
      </button>
    </div>
  );
};
