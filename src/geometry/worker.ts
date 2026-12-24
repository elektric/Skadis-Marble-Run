import Module, { ManifoldToplevel } from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { PieceType } from '../core/catalog';
import { FitTolerance, MountMode } from '../core/serializer';
import { WORLD_SCALE } from '../core/skadisGrid';
import { buildMountedSkadisClip, buildStandaloneSkadisClip } from './hooks';
import { computeGeometryParams } from './params';
import { buildPieceManifold, orientForPrintBed } from './pieceBuilder';
import { manifoldMeshToBinaryStl } from './stlSerializer';

export type WorkerRequest =
  | {
      id: number;
      cmd: 'buildPiece';
      type: PieceType;
      mirrored: boolean;
      marbleDiameterMm: number;
      mountMode: MountMode;
      fitTolerance: FitTolerance;
    }
  | {
      id: number;
      cmd: 'exportPieceStl';
      type: PieceType;
      mirrored: boolean;
      marbleDiameterMm: number;
      mountMode: MountMode;
      fitTolerance: FitTolerance;
    }
  | {
      id: number;
      cmd: 'buildPrintPreviewPiece';
      type: PieceType;
      mirrored: boolean;
      marbleDiameterMm: number;
      mountMode: MountMode;
      fitTolerance: FitTolerance;
    }
  | {
      id: number;
      cmd: 'buildPrintPreviewClip';
      marbleDiameterMm: number;
      mountMode: MountMode;
      fitTolerance: FitTolerance;
    }
  | {
      id: number;
      cmd: 'buildMountedClip';
      marbleDiameterMm: number;
      mountMode: MountMode;
      fitTolerance: FitTolerance;
    }
  | {
      id: number;
      cmd: 'exportClipStl';
      marbleDiameterMm: number;
      mountMode: MountMode;
      fitTolerance: FitTolerance;
    };

export type WorkerResponse =
  | {
      id: number;
      ok: true;
      cmd: 'buildPiece';
      positions: Float32Array;
      indices: Uint32Array;
      colliderPositions: Float32Array;
      colliderIndices: Uint32Array;
    }
  | {
      id: number;
      ok: true;
      cmd: 'exportStl';
      stlBuffer: ArrayBuffer;
      triangleCount: number;
      volumeCm3: number;
    }
  | {
      id: number;
      ok: true;
      cmd: 'printPreview';
      positions: Float32Array;
      indices: Uint32Array;
      sizeMm: [number, number, number];
    }
  | {
      id: number;
      ok: true;
      cmd: 'mountedClip';
      positions: Float32Array;
      indices: Uint32Array;
    }
  | {
      id: number;
      ok: false;
      error: string;
    };

let wasmPromise: Promise<ManifoldToplevel> | null = null;

async function getWasm(): Promise<ManifoldToplevel> {
  if (!wasmPromise) {
    wasmPromise = Module({
      locateFile: () => wasmUrl,
    }).then((mod) => {
      mod.setup();
      return mod;
    });
  }
  return wasmPromise;
}

function extractScaledMesh(
  mesh: { vertProperties: Float32Array; triVerts: Uint32Array; numProp: number },
  scale: number
): { positions: Float32Array; indices: Uint32Array } {
  const vertCount = mesh.vertProperties.length / mesh.numProp;
  const positions = new Float32Array(vertCount * 3);
  for (let i = 0; i < vertCount; i++) {
    positions[i * 3] = mesh.vertProperties[i * mesh.numProp] * scale;
    positions[i * 3 + 1] = mesh.vertProperties[i * mesh.numProp + 1] * scale;
    positions[i * 3 + 2] = mesh.vertProperties[i * mesh.numProp + 2] * scale;
  }
  const indices = new Uint32Array(mesh.triVerts);
  return { positions, indices };
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    const wasm = await getWasm();
    const params = computeGeometryParams(
      req.marbleDiameterMm,
      req.mountMode,
      req.fitTolerance
    );

    if (req.cmd === 'buildPiece') {
      const visualSolid = buildPieceManifold(wasm, req.type, req.mirrored, params, true);
      const visualMesh = visualSolid.getMesh();
      const { positions, indices } = extractScaledMesh(visualMesh, WORLD_SCALE);
      visualSolid.delete();

      // Collider excludes rear Skadis hooks for cleaner, faster Rapier3D trimesh contacts
      const colliderSolid = buildPieceManifold(wasm, req.type, req.mirrored, params, false);
      const colliderMesh = colliderSolid.getMesh();
      const { positions: colliderPositions, indices: colliderIndices } = extractScaledMesh(
        colliderMesh,
        WORLD_SCALE
      );
      colliderSolid.delete();

      const resp: WorkerResponse = {
        id: req.id,
        ok: true,
        cmd: 'buildPiece',
        positions,
        indices,
        colliderPositions,
        colliderIndices,
      };
      (self as unknown as Worker).postMessage(resp, [
        positions.buffer,
        indices.buffer,
        colliderPositions.buffer,
        colliderIndices.buffer,
      ]);
      return;
    }

    if (req.cmd === 'exportPieceStl') {
      const solid = buildPieceManifold(wasm, req.type, req.mirrored, params, true);
      const printSolid = orientForPrintBed(solid, params, req.type);
      solid.delete();
      const mesh = printSolid.getMesh();
      const volumeCm3 = printSolid.volume() / 1000;
      const stlBuffer = manifoldMeshToBinaryStl(
        mesh.vertProperties,
        mesh.triVerts,
        mesh.numProp,
        `Skadis Marble Run - ${req.type}${req.mirrored ? '_mirrored' : ''}`
      );
      const triangleCount = mesh.triVerts.length / 3;
      printSolid.delete();

      const resp: WorkerResponse = {
        id: req.id,
        ok: true,
        cmd: 'exportStl',
        stlBuffer,
        triangleCount,
        volumeCm3,
      };
      (self as unknown as Worker).postMessage(resp, [stlBuffer]);
      return;
    }

    if (req.cmd === 'exportClipStl') {
      const clip = buildStandaloneSkadisClip(wasm, params);
      const mesh = clip.getMesh();
      const volumeCm3 = clip.volume() / 1000;
      const stlBuffer = manifoldMeshToBinaryStl(
        mesh.vertProperties,
        mesh.triVerts,
        mesh.numProp,
        'Skadis Marble Run - Universal Z-Clip'
      );
      const triangleCount = mesh.triVerts.length / 3;
      clip.delete();

      const resp: WorkerResponse = {
        id: req.id,
        ok: true,
        cmd: 'exportStl',
        stlBuffer,
        triangleCount,
        volumeCm3,
      };
      (self as unknown as Worker).postMessage(resp, [stlBuffer]);
      return;
    }

    if (req.cmd === 'buildPrintPreviewPiece') {
      const solid = buildPieceManifold(wasm, req.type, req.mirrored, params, true);
      const printSolid = orientForPrintBed(solid, params, req.type);
      solid.delete();
      const bb = printSolid.boundingBox();
      const sizeMm: [number, number, number] = [
        bb.max[0] - bb.min[0],
        bb.max[1] - bb.min[1],
        bb.max[2] - bb.min[2],
      ];
      const mesh = printSolid.getMesh();
      const { positions, indices } = extractScaledMesh(mesh, WORLD_SCALE);
      printSolid.delete();

      const resp: WorkerResponse = {
        id: req.id,
        ok: true,
        cmd: 'printPreview',
        positions,
        indices,
        sizeMm,
      };
      (self as unknown as Worker).postMessage(resp, [positions.buffer, indices.buffer]);
      return;
    }

    if (req.cmd === 'buildMountedClip') {
      const clip = buildMountedSkadisClip(wasm, params);
      const mesh = clip.getMesh();
      const { positions, indices } = extractScaledMesh(mesh, WORLD_SCALE);
      clip.delete();

      const resp: WorkerResponse = {
        id: req.id,
        ok: true,
        cmd: 'mountedClip',
        positions,
        indices,
      };
      (self as unknown as Worker).postMessage(resp, [positions.buffer, indices.buffer]);
      return;
    }

    if (req.cmd === 'buildPrintPreviewClip') {
      const clip = buildStandaloneSkadisClip(wasm, params);
      const bb = clip.boundingBox();
      const sizeMm: [number, number, number] = [
        bb.max[0] - bb.min[0],
        bb.max[1] - bb.min[1],
        bb.max[2] - bb.min[2],
      ];
      const mesh = clip.getMesh();
      const { positions, indices } = extractScaledMesh(mesh, WORLD_SCALE);
      clip.delete();

      const resp: WorkerResponse = {
        id: req.id,
        ok: true,
        cmd: 'printPreview',
        positions,
        indices,
        sizeMm,
      };
      (self as unknown as Worker).postMessage(resp, [positions.buffer, indices.buffer]);
      return;
    }
  } catch (err) {
    const resp: WorkerResponse = {
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
    (self as unknown as Worker).postMessage(resp);
  }
};
