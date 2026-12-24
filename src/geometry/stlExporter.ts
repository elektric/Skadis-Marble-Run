import JSZip from 'jszip';
import { getTransformedHookOffsets, PIECE_CATALOG, PieceType } from '../core/catalog';
import { DesignDocument } from '../core/serializer';
import { BOARD_SIZES } from '../core/skadisGrid';
import { manifoldClient } from './manifoldClient';

export interface ExportProgress {
  completed: number;
  total: number;
  currentLabel: string;
}

export interface ExportSummary {
  fileCount: number;
  totalPieces: number;
  clipCount: number;
  estimatedFilamentGrams: number;
}

/**
 * Exports all unique pieces in the design as print-bed-oriented binary STL files
 * packaged into a ZIP archive with a plain-text PRINT_GUIDE.txt & BOM.
 */
export async function exportDesignZip(
  doc: DesignDocument,
  onProgress?: (p: ExportProgress) => void
): Promise<{ blob: Blob; filename: string; summary: ExportSummary }> {
  const zip = new JSZip();
  const partsFolder = zip.folder('parts')!;

  // Deduplicate pieces by (type, mirrored)
  const grouped = new Map<
    string,
    { type: PieceType; mirrored: boolean; count: number; colors: Set<string> }
  >();

  let totalClipCount = 0;

  for (const p of doc.pieces) {
    const item = PIECE_CATALOG[p.type];
    const effectiveMirrored = p.mirrored && item.canMirror;
    const key = `${p.type}__${effectiveMirrored ? 'L' : 'R'}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.count++;
      existing.colors.add(p.color);
    } else {
      grouped.set(key, {
        type: p.type,
        mirrored: effectiveMirrored,
        count: 1,
        colors: new Set([p.color]),
      });
    }
    totalClipCount += getTransformedHookOffsets(p.type, effectiveMirrored).length;
  }

  const entries = Array.from(grouped.values());
  const includeClips = doc.mountMode === 'separate_clips' && totalClipCount > 0;
  const totalSteps = entries.length + (includeClips ? 1 : 0);

  let completed = 0;
  let totalVolumeCm3 = 0;
  const bomLines: string[] = [];

  for (const entry of entries) {
    const item = PIECE_CATALOG[entry.type];
    const suffix = entry.mirrored ? '_mirrored' : '';
    const fileName = `${entry.type}${suffix}_x${entry.count}.stl`;

    onProgress?.({
      completed,
      total: totalSteps,
      currentLabel: `Generating ${item.name}${entry.mirrored ? ' (Mirrored)' : ''}...`,
    });

    const res = await manifoldClient.exportPieceStl(
      entry.type,
      entry.mirrored,
      doc.marbleDiameterMm,
      doc.mountMode,
      doc.fitTolerance
    );
    partsFolder.file(fileName, res.stlBuffer);
    totalVolumeCm3 += res.volumeCm3 * entry.count;
    bomLines.push(
      `  - ${fileName.padEnd(34)} Qty: ${String(entry.count).padStart(2)}  (${res.volumeCm3.toFixed(1)} cm³ each, ${res.triangleCount} tris)`
    );
    completed++;
  }

  if (includeClips) {
    const clipFile = `skadis_z_clip_x${totalClipCount}.stl`;
    onProgress?.({
      completed,
      total: totalSteps,
      currentLabel: 'Generating Universal Skadis Z-Clips...',
    });
    const clipRes = await manifoldClient.exportClipStl(
      doc.marbleDiameterMm,
      doc.mountMode,
      doc.fitTolerance
    );
    partsFolder.file(clipFile, clipRes.stlBuffer);
    totalVolumeCm3 += clipRes.volumeCm3 * totalClipCount;
    bomLines.push(
      `  - ${clipFile.padEnd(34)} Qty: ${String(totalClipCount).padStart(2)}  (${clipRes.volumeCm3.toFixed(1)} cm³ each, flat side-print!)`
    );
    completed++;
  }

  // PLA density ~1.24 g/cm³ with ~35% effective shell/infill factor for 0.4mm nozzle + 15% gyroid
  const estimatedFilamentGrams = Math.round(totalVolumeCm3 * 1.24 * 0.55);

  const guideLines: string[] = [
    '============================================================',
    `  IKEA SKADIS MARBLE RUN — 3D PRINT & ASSEMBLY GUIDE`,
    '============================================================',
    `Design Name:      ${doc.name}`,
    `Marble Diameter:  ${doc.marbleDiameterMm} mm`,
    `Mounting System:  ${doc.mountMode === 'separate_clips' ? 'Universal Flat-Printed Z-Clips (Support-Free)' : 'Integrated Skadis L-Hooks'}`,
    `Fit Tolerance:    ${doc.fitTolerance}`,
    `Est. Filament:    ~${estimatedFilamentGrams} g PLA`,
    '',
    'RECOMMENDED SLICER SETTINGS',
    '  - Material:       PLA or PETG',
    '  - Layer Height:   0.20 mm',
    '  - Perimeters:     3 walls (1.2 mm) — gives solid continuous walls around Z-Clip bends',
    '  - Infill:         15% Gyroid (100% / 3+ walls on Z-Clips)',
    `  - Supports:       ${doc.mountMode === 'separate_clips' ? 'None needed! All track pieces print 100% flat on Z=0 & Z-Clips print flat on side.' : 'Tree supports touching buildplate (for hooks)'}`,
    ...(doc.mountMode === 'separate_clips'
      ? [
          '',
          'Z-CLIP ASSEMBLY (2 EASY OPTIONS)',
          '  Option A (Board-First — Easiest):',
          '    1. Hook the Z-Clips (longer downward tab) into the target IKEA Skadis pegboard slots.',
          '    2. Hold the track piece ~4 mm above its final spot, press flush against the board over the front hooks, and slide straight DOWN ~4 mm to lock.',
          '  Option B (Track-First):',
          '    1. Insert each Z-Clip into the bottom keyhole opening on the back of the track and slide the clip UP ~4 mm into the locking pocket.',
          '    2. Tilt and hook the assembled piece directly into the IKEA Skadis slots.',
        ]
      : []),
    '',
    'PEGBOARD LAYOUT',
    ...doc.boards.map(
      (b, i) =>
        `  Board ${i + 1}: ${BOARD_SIZES[b.size].label} at (${b.xMm} mm, ${b.yMm} mm) — Finish: ${b.finish}`
    ),
    '',
    'PARTS TO PRINT (in /parts)',
    ...bomLines,
    '',
    'PEGBOARD PLACEMENT COORDINATES (Anchor Slot X, Y in mm from bottom-left)',
    ...doc.pieces.map((p, i) => {
      const item = PIECE_CATALOG[p.type];
      return `  ${String(i + 1).padStart(2)}. ${item.name}${p.mirrored && item.canMirror ? ' [Mirrored]' : ''} -> (${p.xMm} mm, ${p.yMm} mm)  Color: ${p.color}`;
    }),
    '',
  ];

  zip.file('PRINT_GUIDE.txt', guideLines.join('\n'));

  onProgress?.({
    completed: totalSteps,
    total: totalSteps,
    currentLabel: 'Packaging ZIP archive...',
  });

  const blob = await zip.generateAsync({ type: 'blob' });
  const safeName = doc.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'skadis-marble-run';

  return {
    blob,
    filename: `${safeName}.zip`,
    summary: {
      fileCount: totalSteps,
      totalPieces: doc.pieces.length,
      clipCount: includeClips ? totalClipCount : 0,
      estimatedFilamentGrams,
    },
  };
}
