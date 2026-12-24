import React from 'react';
import { Plus, Sparkles } from 'lucide-react';
import { BOARD_SIZES } from '../../core/skadisGrid';
import { STARTER_TEMPLATES } from '../../core/templates';
import { useDesignerStore } from '../../store/useDesignerStore';

interface StarterRunsPanelProps {
  onOpenNewModal: () => void;
  onSelectRun?: () => void;
  embedded?: boolean;
}

export const StarterRunsPanel: React.FC<StarterRunsPanelProps> = ({
  onOpenNewModal,
  onSelectRun,
  embedded = false,
}) => {
  const designName = useDesignerStore((s) => s.designName);
  const loadDocument = useDesignerStore((s) => s.loadDocument);

  return (
    <div className={embedded ? 'p-3.5 space-y-3' : 'pointer-events-auto toy-panel p-3 space-y-3'}>
      {/* Big NEW button */}
      <button
        onClick={() => {
          onSelectRun?.();
          onOpenNewModal();
        }}
        className="toy-btn w-full py-3 px-4 text-sm font-black tracking-wide bg-gradient-to-r from-sky-500 to-indigo-500 hover:from-sky-400 hover:to-indigo-400 text-white shadow-md rounded-xl"
      >
        <Plus className="w-5 h-5 stroke-[2.75]" />
        NEW BLANK RUN
      </button>

      {/* Pre-made marble runs list */}
      <div>
        <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 px-0.5">
          <Sparkles className="w-3.5 h-3.5 text-amber-500" />
          Pre-Made Marble Runs
        </div>

        <div className="space-y-1.5 max-h-64 overflow-y-auto pr-0.5">
          {STARTER_TEMPLATES.map((tpl) => {
            const isActive = designName === tpl.name;
            const boardSpec = BOARD_SIZES[tpl.doc.boards[0].size];
            const boardLabel =
              tpl.doc.boards.length > 1
                ? `${tpl.doc.boards.length}× ${boardSpec.shortLabel}`
                : `${boardSpec.shortLabel} cm`;
            return (
              <button
                key={tpl.id}
                onClick={() => {
                  loadDocument(tpl.doc);
                  onSelectRun?.();
                }}
                className={`w-full text-left p-2.5 rounded-xl border-2 transition-all ${
                  isActive
                    ? 'border-sky-500 bg-sky-50/80 dark:bg-sky-950/50 shadow-sm'
                    : 'border-transparent bg-slate-50/80 dark:bg-slate-800/60 hover:border-slate-200 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate">
                    {tpl.name}
                  </span>
                  <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-slate-200/80 dark:bg-slate-700 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                    {boardLabel}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-1 line-clamp-2">
                  {tpl.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
