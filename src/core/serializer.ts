import LZString from 'lz-string';
import { BoardInstance } from './skadisGrid';
import { PlacedPiece } from './validation';

export type MountMode = 'integrated_hooks' | 'separate_clips';
export type FitTolerance = 'tight' | 'standard' | 'loose';

export interface DesignDocument {
  version: 1;
  name: string;
  marbleDiameterMm: number;
  mountMode: MountMode;
  fitTolerance: FitTolerance;
  boards: BoardInstance[];
  pieces: PlacedPiece[];
}

const STORAGE_KEY = 'skadis_marble_run_v1';

export function saveToLocalStorage(doc: DesignDocument): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadFromLocalStorage(): DesignDocument | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DesignDocument;
    if (parsed && parsed.version === 1 && Array.isArray(parsed.boards) && Array.isArray(parsed.pieces)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function encodeDesignToHash(doc: DesignDocument): string {
  const compressed = LZString.compressToEncodedURIComponent(JSON.stringify(doc));
  return `#design=${compressed}`;
}

export function decodeDesignFromHash(hash: string): DesignDocument | null {
  try {
    if (!hash.startsWith('#design=')) return null;
    const payload = hash.slice('#design='.length);
    const json = LZString.decompressFromEncodedURIComponent(payload);
    if (!json) return null;
    const parsed = JSON.parse(json) as DesignDocument;
    if (parsed && parsed.version === 1 && Array.isArray(parsed.boards) && Array.isArray(parsed.pieces)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function parseDesignJson(jsonText: string): DesignDocument {
  const parsed = JSON.parse(jsonText) as DesignDocument;
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.boards) || !Array.isArray(parsed.pieces)) {
    throw new Error('Invalid Skadis Marble Run JSON file.');
  }
  return parsed;
}
