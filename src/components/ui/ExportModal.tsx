import React, { useMemo, useState } from 'react';
import { CheckCircle2, Download, Loader2, Package, Wrench, X } from 'lucide-react';
import { getTransformedHookOffsets, PIECE_CATALOG } from '../../core/catalog';
import { FitTolerance, MountMode } from '../../core/serializer';
import { exportDesignZip, ExportProgress, ExportSummary } from '../../geometry/stlExporter';
import { useDesignerStore } from '../../store/useDesignerStore';
import { PrintPlatePreview } from './PrintPlatePreview';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({ open, onClose }) => {
  const pieces = useDesignerStore((s) => s.pieces);
  const marbleDiameterMm = useDesignerStore((s) => s.marbleDiameterMm);
  const mountMode = useDesignerStore((s) => s.mountMode);
  const setMountMode = useDesignerStore((s) => s.setMountMode);
  const fitTolerance = useDesignerStore((s) => s.fitTolerance);
  const setFitTolerance = useDesignerStore((s) => s.setFitTolerance);
  const exportDocument = useDesignerStore((s) => s.exportDocument);

  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [doneSummary, setDoneSummary] = useState<ExportSummary | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stats = useMemo(() => {
    const uniqueKeys = new Set<string>();
    let totalClips = 0;
    for (const p of pieces) {
      const item = PIECE_CATALOG[p.type];
      const m = p.mirrored && item.canMirror;
      uniqueKeys.add(`${p.type}-${m ? 'M' : 'N'}`);
      totalClips += getTransformedHookOffsets(p.type, m).length;
    }
    return {
      uniquePieces: uniqueKeys.size,
      totalPieces: pieces.length,
      totalClips,
    };
  }, [pieces]);

  if (!open) return null;

  const handleDownload = async () => {
    setExporting(true);
    setErrorMsg(null);
    setDoneSummary(null);
    try {
      const doc = exportDocument();
      const { blob, filename, summary } = await exportDesignZip(doc, (p) => setProgress(p));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      setDoneSummary(summary);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-sm p-2.5 sm:p-4">
      <div className="toy-panel w-full max-w-4xl p-3.5 sm:p-5 space-y-4 max-h-[92dvh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-900/60 text-indigo-600 dark:text-indigo-300 flex items-center justify-center">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-900 dark:text-white">
                Export for 3D Printing
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Inspect print bed orientation below, then download watertight binary STLs + assembly guide.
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

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Interactive 3D Print Plate Preview */}
          <div className="lg:col-span-7">
            <PrintPlatePreview
              pieces={pieces}
              marbleDiameterMm={marbleDiameterMm}
              mountMode={mountMode}
              fitTolerance={fitTolerance}
            />
          </div>

          {/* Right: Print Settings & Export */}
          <div className="lg:col-span-5 space-y-3.5 flex flex-col justify-between">
            <div className="space-y-3.5">

        {/* Mounting System Toggle */}
        <div>
          <div className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-1.5">
            Skadis Mounting System
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                {
                  id: 'separate_clips' as MountMode,
                  title: 'Universal Z-Clips (Support-Free)',
                  desc: 'Flat 4.6 mm side-printed tapered double-hooks lock snugly into track keyhole slots and hug 5 mm Skadis holes with zero play.',
                },
                {
                  id: 'integrated_hooks' as MountMode,
                  title: 'Integrated L-Hooks',
                  desc: 'Single-part prints with compact Skadis L-hooks built in. No separate clip assembly needed.',
                },
              ]
            ).map((opt) => (
              <button
                key={opt.id}
                onClick={() => setMountMode(opt.id)}
                className={`text-left p-3 rounded-xl border-2 transition-all ${
                  mountMode === opt.id
                    ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
                }`}
              >
                <div className="text-xs font-black text-slate-900 dark:text-white">
                  {opt.title}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                  {opt.desc}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Fit Tolerance */}
        <div>
          <div className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
            <Wrench className="w-3.5 h-3.5" /> Printer Fit Tolerance
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'tight' as FitTolerance, label: 'Tight (0.15 mm)' },
                { id: 'standard' as FitTolerance, label: 'Standard (0.25 mm)' },
                { id: 'loose' as FitTolerance, label: 'Loose (0.40 mm)' },
              ]
            ).map((t) => (
              <button
                key={t.id}
                onClick={() => setFitTolerance(t.id)}
                className={`py-2 px-2 rounded-xl border-2 text-xs font-extrabold transition-colors ${
                  fitTolerance === t.id
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-200'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Summary card */}
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 grid grid-cols-3 gap-2 text-center">
          <div>
            <div className="text-lg font-black text-slate-900 dark:text-white">
              {stats.totalPieces}
            </div>
            <div className="text-[11px] font-bold text-slate-500">
              Track Pieces ({stats.uniquePieces} STLs)
            </div>
          </div>
          <div>
            <div className="text-lg font-black text-slate-900 dark:text-white">
              {mountMode === 'separate_clips' ? stats.totalClips : 'Built-in'}
            </div>
            <div className="text-[11px] font-bold text-slate-500">
              {mountMode === 'separate_clips' ? 'Skadis Z-Clips' : 'Skadis Hooks'}
            </div>
          </div>
          <div>
            <div className="text-lg font-black text-slate-900 dark:text-white">
              {marbleDiameterMm} mm
            </div>
            <div className="text-[11px] font-bold text-slate-500">
              Marble Size
            </div>
          </div>
        </div>

        {/* Progress / Status */}
        {exporting && progress && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-indigo-600 dark:text-indigo-300">
              <span className="flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {progress.currentLabel}
              </span>
              <span>
                {progress.completed}/{progress.total}
              </span>
            </div>
            <div className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
              <div
                className="h-full bg-indigo-500 transition-all duration-200"
                style={{
                  width: `${Math.round((progress.completed / Math.max(1, progress.total)) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

        {doneSummary && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center gap-2.5 text-xs font-bold text-emerald-800 dark:text-emerald-200">
            <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
            <span>
              Exported {doneSummary.fileCount} watertight STL files (~{doneSummary.estimatedFilamentGrams} g PLA) + PRINT_GUIDE.txt!
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 text-xs font-bold text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={onClose}
                className="toy-btn px-4 py-2 text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
              >
                Close
              </button>
              <button
                onClick={handleDownload}
                disabled={exporting || pieces.length === 0}
                className="toy-btn px-5 py-2 text-xs bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm"
              >
                {exporting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Building STLs...
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" /> Download STL ZIP
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
