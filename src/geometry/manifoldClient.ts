import * as THREE from 'three';
import { PieceType } from '../core/catalog';
import { FitTolerance, MountMode } from '../core/serializer';
import type { WorkerRequest, WorkerResponse } from './worker';

export interface BuiltPieceGeometry {
  id: number;
  geometry: THREE.BufferGeometry;
  colliderPositions: Float32Array;
  colliderIndices: Uint32Array;
}

export interface PrintPreviewGeometry {
  geometry: THREE.BufferGeometry;
  sizeMm: [number, number, number];
}

export interface StlExportResult {
  stlBuffer: ArrayBuffer;
  triangleCount: number;
  volumeCm3: number;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type WorkerPayload = DistributiveOmit<WorkerRequest, 'id'>;

class ManifoldClient {
  private worker: Worker | null = null;
  private reqId = 1;
  private pending = new Map<
    number,
    { resolve: (res: WorkerResponse) => void; reject: (err: Error) => void }
  >();
  private cache = new Map<string, Promise<BuiltPieceGeometry>>();
  private previewCache = new Map<string, Promise<PrintPreviewGeometry>>();
  private mountedClipCache = new Map<string, Promise<THREE.BufferGeometry>>();

  private ensureWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('./worker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const res = event.data;
        const entry = this.pending.get(res.id);
        if (!entry) return;
        this.pending.delete(res.id);
        if (res.ok) {
          entry.resolve(res);
        } else {
          entry.reject(new Error(res.error));
        }
      };
      this.worker.onerror = (err) => {
        for (const [, p] of this.pending) {
          p.reject(new Error(err.message || 'Manifold worker crashed'));
        }
        this.pending.clear();
      };
    }
    return this.worker;
  }

  private call(req: WorkerPayload): Promise<WorkerResponse> {
    const worker = this.ensureWorker();
    const id = this.reqId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage({ ...req, id });
    });
  }

  getPieceGeometry(
    type: PieceType,
    mirrored: boolean,
    marbleDiameterMm: number,
    mountMode: MountMode,
    fitTolerance: FitTolerance
  ): Promise<BuiltPieceGeometry> {
    const key = `${type}|${mirrored ? 'M' : 'N'}|${marbleDiameterMm}|${mountMode}|${fitTolerance}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const promise = this.call({
      cmd: 'buildPiece',
      type,
      mirrored,
      marbleDiameterMm,
      mountMode,
      fitTolerance,
    }).then((res) => {
      if (!res.ok || res.cmd !== 'buildPiece') {
        throw new Error('Unexpected worker response');
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(res.positions, 3));
      geometry.setIndex(new THREE.BufferAttribute(res.indices, 1));
      geometry.computeVertexNormals();
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();

      return {
        id: this.reqId++,
        geometry,
        colliderPositions: res.colliderPositions,
        colliderIndices: res.colliderIndices,
      };
    });

    this.cache.set(key, promise);
    return promise;
  }

  getMountedClipGeometry(
    marbleDiameterMm: number,
    mountMode: MountMode,
    fitTolerance: FitTolerance
  ): Promise<THREE.BufferGeometry> {
    const key = `MC|${marbleDiameterMm}|${mountMode}|${fitTolerance}`;
    const existing = this.mountedClipCache.get(key);
    if (existing) return existing;

    const promise = this.call({
      cmd: 'buildMountedClip',
      marbleDiameterMm,
      mountMode,
      fitTolerance,
    }).then((res) => {
      if (!res.ok || res.cmd !== 'mountedClip') {
        throw new Error('Failed to build mounted clip geometry');
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(res.positions, 3));
      geometry.setIndex(new THREE.BufferAttribute(res.indices, 1));
      geometry.computeVertexNormals();
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      return geometry;
    });

    this.mountedClipCache.set(key, promise);
    return promise;
  }

  getPrintPreviewPiece(
    type: PieceType,
    mirrored: boolean,
    marbleDiameterMm: number,
    mountMode: MountMode,
    fitTolerance: FitTolerance
  ): Promise<PrintPreviewGeometry> {
    const key = `PP|${type}|${mirrored ? 'M' : 'N'}|${marbleDiameterMm}|${mountMode}|${fitTolerance}`;
    const existing = this.previewCache.get(key);
    if (existing) return existing;

    const promise = this.call({
      cmd: 'buildPrintPreviewPiece',
      type,
      mirrored,
      marbleDiameterMm,
      mountMode,
      fitTolerance,
    }).then((res) => {
      if (!res.ok || res.cmd !== 'printPreview') {
        throw new Error('Failed to build print preview');
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(res.positions, 3));
      geometry.setIndex(new THREE.BufferAttribute(res.indices, 1));
      geometry.computeVertexNormals();
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      return { geometry, sizeMm: res.sizeMm };
    });

    this.previewCache.set(key, promise);
    return promise;
  }

  getPrintPreviewClip(
    marbleDiameterMm: number,
    mountMode: MountMode,
    fitTolerance: FitTolerance
  ): Promise<PrintPreviewGeometry> {
    const key = `PPC|${marbleDiameterMm}|${mountMode}|${fitTolerance}`;
    const existing = this.previewCache.get(key);
    if (existing) return existing;

    const promise = this.call({
      cmd: 'buildPrintPreviewClip',
      marbleDiameterMm,
      mountMode,
      fitTolerance,
    }).then((res) => {
      if (!res.ok || res.cmd !== 'printPreview') {
        throw new Error('Failed to build clip preview');
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(res.positions, 3));
      geometry.setIndex(new THREE.BufferAttribute(res.indices, 1));
      geometry.computeVertexNormals();
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      return { geometry, sizeMm: res.sizeMm };
    });

    this.previewCache.set(key, promise);
    return promise;
  }

  async exportPieceStl(
    type: PieceType,
    mirrored: boolean,
    marbleDiameterMm: number,
    mountMode: MountMode,
    fitTolerance: FitTolerance
  ): Promise<StlExportResult> {
    const res = await this.call({
      cmd: 'exportPieceStl',
      type,
      mirrored,
      marbleDiameterMm,
      mountMode,
      fitTolerance,
    });
    if (!res.ok || res.cmd !== 'exportStl') {
      throw new Error('Failed to export STL');
    }
    return {
      stlBuffer: res.stlBuffer,
      triangleCount: res.triangleCount,
      volumeCm3: res.volumeCm3,
    };
  }

  async exportClipStl(
    marbleDiameterMm: number,
    mountMode: MountMode,
    fitTolerance: FitTolerance
  ): Promise<StlExportResult> {
    const res = await this.call({
      cmd: 'exportClipStl',
      marbleDiameterMm,
      mountMode,
      fitTolerance,
    });
    if (!res.ok || res.cmd !== 'exportStl') {
      throw new Error('Failed to export clip STL');
    }
    return {
      stlBuffer: res.stlBuffer,
      triangleCount: res.triangleCount,
      volumeCm3: res.volumeCm3,
    };
  }
}

export const manifoldClient = new ManifoldClient();
