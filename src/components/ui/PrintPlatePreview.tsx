import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Environment, Grid, OrbitControls } from '@react-three/drei';
import { AlertTriangle, Layers, Loader2 } from 'lucide-react';
import * as THREE from 'three';
import { getTransformedHookOffsets, PIECE_CATALOG, PieceType } from '../../core/catalog';
import { FitTolerance, MountMode } from '../../core/serializer';
import { mmToWorld } from '../../core/skadisGrid';
import { PlacedPiece } from '../../core/validation';
import { manifoldClient, PrintPreviewGeometry } from '../../geometry/manifoldClient';

interface PrintPlatePreviewProps {
  pieces: PlacedPiece[];
  marbleDiameterMm: number;
  mountMode: MountMode;
  fitTolerance: FitTolerance;
}

type BedSizeMm = 256 | 220 | 180;

const BED_PRESETS: Array<{ size: BedSizeMm; label: string }> = [
  { size: 256, label: '256×256 mm' },
  { size: 220, label: '220×220 mm' },
  { size: 180, label: '180×180 mm' },
];

interface LoadedPart {
  key: string;
  label: string;
  color: string;
  geometry: THREE.BufferGeometry;
  sizeMm: [number, number, number];
}

interface PlacedBedItem {
  key: string;
  label: string;
  color: string;
  geometry: THREE.BufferGeometry;
  xMm: number; // relative to bed center
  yMm: number; // relative to bed center (maps to -Z in Three.js)
  rotZRad: number;
  oversized: boolean;
}

/**
 * Packs loaded print-oriented parts onto one or more square build plates of `bedSizeMm`.
 * Automatically rotates oversized long rails 45° diagonally if they fit on the bed diagonal.
 */
function packPartsOntoPlates(parts: LoadedPart[], bedSizeMm: number): PlacedBedItem[][] {
  const margin = 8;
  const gap = 8;
  const usable = bedSizeMm - margin * 2;
  const plates: PlacedBedItem[][] = [];

  // Sort tallest-in-Y first for tighter shelf packing
  const sorted = [...parts].sort((a, b) => Math.max(b.sizeMm[0], b.sizeMm[1]) - Math.max(a.sizeMm[0], a.sizeMm[1]));

  let curPlate: PlacedBedItem[] = [];
  let cursorX = -usable / 2;
  let cursorY = -usable / 2;
  let rowH = 0;

  for (const part of sorted) {
    let w = part.sizeMm[0];
    let h = part.sizeMm[1];
    let rotZRad = 0;
    let oversized = false;

    // Rotate 90° if that makes it fit better horizontally
    if (w > usable && h <= usable) {
      [w, h] = [h, w];
      rotZRad = Math.PI / 2;
    }

    // If still longer than bed edge, check if 45° diagonal fits on its own plate
    if (w > usable || h > usable) {
      const diagLen = Math.hypot(w, h);
      const maxDiag = usable * Math.SQRT2;
      rotZRad = Math.PI / 4;
      oversized = diagLen > maxDiag + 15;
      // Place centered on its own plate
      if (curPlate.length > 0) {
        plates.push(curPlate);
        curPlate = [];
        cursorX = -usable / 2;
        cursorY = -usable / 2;
        rowH = 0;
      }
      plates.push([
        {
          key: part.key,
          label: part.label,
          color: part.color,
          geometry: part.geometry,
          xMm: 0,
          yMm: 0,
          rotZRad,
          oversized,
        },
      ]);
      continue;
    }

    if (cursorX + w > usable / 2 + 0.01) {
      cursorX = -usable / 2;
      cursorY += rowH + gap;
      rowH = 0;
    }

    if (cursorY + h > usable / 2 + 0.01) {
      if (curPlate.length > 0) plates.push(curPlate);
      curPlate = [];
      cursorX = -usable / 2;
      cursorY = -usable / 2;
      rowH = 0;
    }

    curPlate.push({
      key: part.key,
      label: part.label,
      color: part.color,
      geometry: part.geometry,
      xMm: cursorX + w / 2,
      yMm: cursorY + h / 2,
      rotZRad,
      oversized: false,
    });

    cursorX += w + gap;
    rowH = Math.max(rowH, h);
  }

  if (curPlate.length > 0) {
    plates.push(curPlate);
  }
  return plates.length > 0 ? plates : [[]];
}

export const PrintPlatePreview: React.FC<PrintPlatePreviewProps> = ({
  pieces,
  marbleDiameterMm,
  mountMode,
  fitTolerance,
}) => {
  const [bedSizeMm, setBedSizeMm] = useState<BedSizeMm>(256);
  const [activePlateIdx, setActivePlateIdx] = useState(0);
  const [loadedParts, setLoadedParts] = useState<LoadedPart[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    const tasks: Array<Promise<LoadedPart>> = [];

    // Load every placed piece instance (so the preview reflects the full print job)
    pieces.forEach((p, idx) => {
      const item = PIECE_CATALOG[p.type];
      const effMirror = p.mirrored && item.canMirror;
      tasks.push(
        manifoldClient
          .getPrintPreviewPiece(
            p.type as PieceType,
            effMirror,
            marbleDiameterMm,
            mountMode,
            fitTolerance
          )
          .then((res: PrintPreviewGeometry) => ({
            key: `${p.id}-${idx}`,
            label: `${item.shortName}${effMirror ? ' (M)' : ''}`,
            color: p.color,
            geometry: res.geometry,
            sizeMm: res.sizeMm,
          }))
      );
    });

    // Include snap-in clips in separate_clips mode (show up to 12 representative clips)
    if (mountMode === 'separate_clips' && pieces.length > 0) {
      let clipCount = 0;
      for (const p of pieces) {
        const item = PIECE_CATALOG[p.type];
        clipCount += getTransformedHookOffsets(p.type, p.mirrored && item.canMirror).length;
      }
      const previewClips = Math.min(clipCount, 12);
      for (let i = 0; i < previewClips; i++) {
        tasks.push(
          manifoldClient
            .getPrintPreviewClip(marbleDiameterMm, mountMode, fitTolerance)
            .then((res) => ({
              key: `clip-${i}`,
              label: 'Skadis Z-Clip',
              color: '#94A3B8',
              geometry: res.geometry,
              sizeMm: res.sizeMm,
            }))
        );
      }
    }

    Promise.all(tasks)
      .then((res) => {
        if (!cancelled) {
          setLoadedParts(res);
          setActivePlateIdx(0);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pieces, marbleDiameterMm, mountMode, fitTolerance]);

  const plates = useMemo(
    () => packPartsOntoPlates(loadedParts, bedSizeMm),
    [loadedParts, bedSizeMm]
  );

  const safePlateIdx = Math.min(activePlateIdx, Math.max(0, plates.length - 1));
  const currentItems = plates[safePlateIdx] ?? [];
  const hasOversized = currentItems.some((item) => item.oversized);
  const bedWorld = mmToWorld(bedSizeMm);

  return (
    <div className="flex flex-col h-full min-h-[340px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900">
      {/* Preview header bar */}
      <div className="px-3 py-2 bg-slate-800/90 border-b border-slate-700 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-200">
          <Layers className="w-3.5 h-3.5 text-indigo-400" />
          Print Plate Preview
          <span className="text-[11px] font-semibold text-slate-400">
            ({plates.length} {plates.length === 1 ? 'plate' : 'plates'})
          </span>
        </div>

        <div className="flex items-center gap-1">
          {BED_PRESETS.map((b) => (
            <button
              key={b.size}
              onClick={() => {
                setBedSizeMm(b.size);
                setActivePlateIdx(0);
              }}
              className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold transition-colors ${
                bedSizeMm === b.size
                  ? 'bg-indigo-500 text-white'
                  : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
              }`}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>

      {/* 3D Build Plate Canvas */}
      <div className="relative flex-1 min-h-[260px]">
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-900/75 text-xs font-bold text-slate-300 gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
            Arranging build plates...
          </div>
        )}

        <Canvas
          shadows
          dpr={[1, 2]}
          camera={{ position: [0, bedWorld * 0.85, bedWorld * 0.95], fov: 38, near: 0.2, far: 200 }}
        >
          <color attach="background" args={['#0F172A']} />
          <ambientLight intensity={0.65} />
          <directionalLight position={[18, 30, 22]} intensity={1.15} castShadow />
          <directionalLight position={[-18, 15, -16]} intensity={0.4} color="#E0F2FE" />
          <Environment preset="studio" environmentIntensity={0.35} />

          <Suspense fallback={null}>
            {/* Textured PEI build plate slab (top surface at exact y = 0) */}
            <mesh position={[0, -0.18, 0]} receiveShadow>
              <boxGeometry args={[bedWorld, 0.36, bedWorld]} />
              <meshStandardMaterial color="#1E293B" roughness={0.75} metalness={0.25} />
            </mesh>

            {/* Slicer 10 mm / 50 mm build plate grid */}
            <Grid
              position={[0, 0.005, 0]}
              args={[bedWorld, bedWorld]}
              cellSize={mmToWorld(10)}
              cellThickness={0.5}
              cellColor="#334155"
              sectionSize={mmToWorld(50)}
              sectionThickness={1}
              sectionColor="#475569"
              fadeDistance={80}
            />

            {/* Print-oriented parts sitting flat on y = 0 */}
            {currentItems.map((item) => (
              <group
                key={item.key}
                position={[mmToWorld(item.xMm), 0.01, -mmToWorld(item.yMm)]}
                rotation={[0, item.rotZRad, 0]}
              >
                {/* orientForPrintBed outputs Z-up (Z >= 0); rotate -90° around X so Z-up maps to Y-up */}
                <mesh
                  geometry={item.geometry}
                  rotation={[-Math.PI / 2, 0, 0]}
                  castShadow
                  receiveShadow
                >
                  <meshStandardMaterial
                    color={item.oversized ? '#F59E0B' : item.color}
                    roughness={0.42}
                    metalness={0.05}
                  />
                </mesh>
              </group>
            ))}
          </Suspense>

          <OrbitControls
            makeDefault
            target={[0, 0.8, 0]}
            minDistance={bedWorld * 0.4}
            maxDistance={bedWorld * 2.6}
            zoomSpeed={0.45}
            maxPolarAngle={Math.PI * 0.49}
            enableDamping
          />
        </Canvas>

        {/* Bottom overlay hint */}
        <div className="pointer-events-none absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2 text-[10px] font-bold text-slate-300">
          <span className="px-2 py-0.5 rounded-md bg-slate-950/75 backdrop-blur">
            {mountMode === 'separate_clips'
              ? 'Flat backplate down (Z=0) • Drag to orbit'
              : 'Rotated on side for hooks • Drag to orbit'}
          </span>
          {hasOversized && (
            <span className="px-2 py-0.5 rounded-md bg-amber-950/90 border border-amber-600/60 text-amber-200 flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" /> Exceeds {bedSizeMm} mm bed
            </span>
          )}
        </div>
      </div>

      {/* Plate switcher footer */}
      {plates.length > 1 && (
        <div className="px-2.5 py-1.5 bg-slate-800/90 border-t border-slate-700 flex items-center gap-1.5 overflow-x-auto">
          {plates.map((plate, i) => (
            <button
              key={i}
              onClick={() => setActivePlateIdx(i)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold shrink-0 transition-colors ${
                safePlateIdx === i
                  ? 'bg-indigo-500 text-white'
                  : 'bg-slate-700/80 text-slate-300 hover:bg-slate-600'
              }`}
            >
              Plate {i + 1} ({plate.length})
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
