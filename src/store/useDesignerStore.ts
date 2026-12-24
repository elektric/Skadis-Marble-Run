import { create } from 'zustand';
import { PIECE_CATALOG, PieceType } from '../core/catalog';
import {
  BOARD_SIZES,
  BoardFinish,
  BoardInstance,
  BoardSizeId,
} from '../core/skadisGrid';
import {
  decodeDesignFromHash,
  DesignDocument,
  FitTolerance,
  loadFromLocalStorage,
  MountMode,
  saveToLocalStorage,
} from '../core/serializer';
import { STARTER_TEMPLATES } from '../core/templates';
import { PlacedPiece } from '../core/validation';

export type CameraMode = 'orbit' | 'front' | 'follow';
export type SimStatus = 'idle' | 'running' | 'paused';
export type ThemeMode = 'light' | 'dark';

export interface MarbleDiagnostic {
  id: string;
  kind: 'stuck' | 'derailed' | 'finished';
  message: string;
  xMm: number;
  yMm: number;
}

interface HistorySnapshot {
  boards: BoardInstance[];
  pieces: PlacedPiece[];
}

interface DesignerState {
  designName: string;
  marbleDiameterMm: number;
  mountMode: MountMode;
  fitTolerance: FitTolerance;
  boards: BoardInstance[];
  pieces: PlacedPiece[];

  // Editor state
  selectedPieceId: string | null;
  placingType: PieceType | null;
  placingMirrored: boolean;
  placingColor: string;
  theme: ThemeMode;
  cameraMode: CameraMode;

  // Simulation state
  simStatus: SimStatus;
  simRunId: number;
  spawnTriggerId: number;
  spawnCount: number;
  diagnostics: MarbleDiagnostic[];
  finishedCount: number;

  // History
  past: HistorySnapshot[];
  future: HistorySnapshot[];

  // Actions
  setDesignName: (name: string) => void;
  setMarbleDiameter: (mm: number) => void;
  setMountMode: (mode: MountMode) => void;
  setFitTolerance: (tol: FitTolerance) => void;
  toggleTheme: () => void;
  setCameraMode: (mode: CameraMode) => void;

  // Board actions
  addBoard: (size: BoardSizeId, side: 'right' | 'left' | 'top' | 'bottom') => void;
  removeBoard: (id: string) => void;
  setBoardFinish: (finish: BoardFinish) => void;
  setSingleBoardSize: (id: string, size: BoardSizeId) => void;

  // Piece placement & editing
  startPlacing: (type: PieceType | null) => void;
  togglePlacingMirrored: () => void;
  setPlacingColor: (hex: string) => void;
  placePiece: (piece: Omit<PlacedPiece, 'id'>) => void;
  selectPiece: (id: string | null) => void;
  updatePiece: (id: string, patch: Partial<PlacedPiece>) => void;
  deletePiece: (id: string) => void;
  clearPieces: () => void;

  // History
  undo: () => void;
  redo: () => void;

  // Templates & Serialization
  loadDocument: (doc: DesignDocument) => void;
  exportDocument: () => DesignDocument;

  // Simulation
  startSimulation: (burstCount?: number) => void;
  pauseSimulation: () => void;
  resumeSimulation: () => void;
  resetSimulation: () => void;
  spawnMoreMarbles: (count?: number) => void;
  reportDiagnostic: (diag: MarbleDiagnostic) => void;
  incrementFinished: () => void;
}

function getInitialDocument(): DesignDocument {
  if (typeof window !== 'undefined') {
    const fromHash = decodeDesignFromHash(window.location.hash);
    if (fromHash) return fromHash;
    const fromStorage = loadFromLocalStorage();
    if (fromStorage) return fromStorage;
  }
  return structuredClone(STARTER_TEMPLATES[0].doc);
}

function nextId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

const initialDoc = getInitialDocument();

function persistDoc(state: DesignerState): void {
  saveToLocalStorage({
    version: 1,
    name: state.designName,
    marbleDiameterMm: state.marbleDiameterMm,
    mountMode: state.mountMode,
    fitTolerance: state.fitTolerance,
    boards: state.boards,
    pieces: state.pieces,
  });
}

export const useDesignerStore = create<DesignerState>((set, get) => ({
  designName: initialDoc.name,
  marbleDiameterMm: 16,
  mountMode: initialDoc.mountMode,
  fitTolerance: initialDoc.fitTolerance,
  boards: initialDoc.boards,
  pieces: initialDoc.pieces,

  selectedPieceId: null,
  placingType: null,
  placingMirrored: false,
  placingColor: '#3A86FF',
  theme: 'dark',
  cameraMode: 'orbit',

  simStatus: 'idle',
  simRunId: 0,
  spawnTriggerId: 0,
  spawnCount: 1,
  diagnostics: [],
  finishedCount: 0,

  past: [],
  future: [],

  setDesignName: (designName) => {
    set({ designName });
    persistDoc(get());
  },

  setMarbleDiameter: () => {
    set({ marbleDiameterMm: 16, simStatus: 'idle', diagnostics: [], finishedCount: 0 });
    persistDoc(get());
  },

  setMountMode: (mountMode) => {
    set({ mountMode });
    persistDoc(get());
  },

  setFitTolerance: (fitTolerance) => {
    set({ fitTolerance });
    persistDoc(get());
  },

  toggleTheme: () =>
    set((s) => ({ theme: s.theme === 'light' ? 'dark' : 'light' })),

  setCameraMode: (cameraMode) => set({ cameraMode }),

  addBoard: (size, side) => {
    const s = get();
    const spec = BOARD_SIZES[size];
    const finish = s.boards[0]?.finish ?? 'birch';
    let xMm = 0;
    let yMm = 0;

    if (s.boards.length > 0) {
      const minX = Math.min(...s.boards.map((b) => b.xMm));
      const maxX = Math.max(...s.boards.map((b) => b.xMm + BOARD_SIZES[b.size].widthMm));
      const minY = Math.min(...s.boards.map((b) => b.yMm));
      const maxY = Math.max(...s.boards.map((b) => b.yMm + BOARD_SIZES[b.size].heightMm));

      if (side === 'right') {
        xMm = maxX;
        yMm = minY;
      } else if (side === 'left') {
        xMm = minX - spec.widthMm;
        yMm = minY;
      } else if (side === 'top') {
        xMm = minX;
        yMm = maxY;
      } else {
        xMm = minX;
        yMm = minY - spec.heightMm;
      }
    }

    const nextBoards = [...s.boards, { id: nextId('board'), size, xMm, yMm, finish }];
    set({
      boards: nextBoards,
      past: [...s.past.slice(-29), { boards: s.boards, pieces: s.pieces }],
      future: [],
    });
    persistDoc(get());
  },

  removeBoard: (id) => {
    const s = get();
    if (s.boards.length <= 1) return;
    const nextBoards = s.boards.filter((b) => b.id !== id);
    set({
      boards: nextBoards,
      past: [...s.past.slice(-29), { boards: s.boards, pieces: s.pieces }],
      future: [],
    });
    persistDoc(get());
  },

  setBoardFinish: (finish) => {
    const s = get();
    set({ boards: s.boards.map((b) => ({ ...b, finish })) });
    persistDoc(get());
  },

  setSingleBoardSize: (id, size) => {
    const s = get();
    const nextBoards = s.boards.map((b) => (b.id === id ? { ...b, size } : b));
    set({
      boards: nextBoards,
      past: [...s.past.slice(-29), { boards: s.boards, pieces: s.pieces }],
      future: [],
    });
    persistDoc(get());
  },

  startPlacing: (type) => {
    if (!type) {
      set({ placingType: null });
      return;
    }
    const item = PIECE_CATALOG[type];
    set({
      placingType: type,
      selectedPieceId: null,
      placingColor: item.defaultColor,
      placingMirrored: false,
      simStatus: 'idle',
    });
  },

  togglePlacingMirrored: () =>
    set((s) => ({ placingMirrored: !s.placingMirrored })),

  setPlacingColor: (placingColor) => set({ placingColor }),

  placePiece: (piece) => {
    const s = get();
    const newPiece: PlacedPiece = { ...piece, id: nextId('p') };
    set({
      pieces: [...s.pieces, newPiece],
      past: [...s.past.slice(-29), { boards: s.boards, pieces: s.pieces }],
      future: [],
    });
    persistDoc(get());
  },

  selectPiece: (selectedPieceId) =>
    set({ selectedPieceId, placingType: null }),

  updatePiece: (id, patch) => {
    const s = get();
    const nextPieces = s.pieces.map((p) => (p.id === id ? { ...p, ...patch } : p));
    set({
      pieces: nextPieces,
      past: [...s.past.slice(-29), { boards: s.boards, pieces: s.pieces }],
      future: [],
    });
    persistDoc(get());
  },

  deletePiece: (id) => {
    const s = get();
    set({
      pieces: s.pieces.filter((p) => p.id !== id),
      selectedPieceId: s.selectedPieceId === id ? null : s.selectedPieceId,
      past: [...s.past.slice(-29), { boards: s.boards, pieces: s.pieces }],
      future: [],
    });
    persistDoc(get());
  },

  clearPieces: () => {
    const s = get();
    set({
      pieces: [],
      selectedPieceId: null,
      simStatus: 'idle',
      diagnostics: [],
      finishedCount: 0,
      past: [...s.past.slice(-29), { boards: s.boards, pieces: s.pieces }],
      future: [],
    });
    persistDoc(get());
  },

  undo: () => {
    const s = get();
    if (s.past.length === 0) return;
    const prev = s.past[s.past.length - 1];
    set({
      boards: prev.boards,
      pieces: prev.pieces,
      past: s.past.slice(0, -1),
      future: [{ boards: s.boards, pieces: s.pieces }, ...s.future.slice(0, 29)],
      selectedPieceId: null,
    });
    persistDoc(get());
  },

  redo: () => {
    const s = get();
    if (s.future.length === 0) return;
    const next = s.future[0];
    set({
      boards: next.boards,
      pieces: next.pieces,
      past: [...s.past, { boards: s.boards, pieces: s.pieces }],
      future: s.future.slice(1),
      selectedPieceId: null,
    });
    persistDoc(get());
  },

  loadDocument: (doc) => {
    set({
      designName: doc.name,
      marbleDiameterMm: 16,
      mountMode: doc.mountMode,
      fitTolerance: doc.fitTolerance,
      boards: structuredClone(doc.boards),
      pieces: structuredClone(doc.pieces),
      selectedPieceId: null,
      placingType: null,
      simStatus: 'idle',
      diagnostics: [],
      finishedCount: 0,
      past: [],
      future: [],
    });
    persistDoc(get());
  },

  exportDocument: () => {
    const s = get();
    return {
      version: 1,
      name: s.designName,
      marbleDiameterMm: s.marbleDiameterMm,
      mountMode: s.mountMode,
      fitTolerance: s.fitTolerance,
      boards: s.boards,
      pieces: s.pieces,
    };
  },

  startSimulation: (burstCount = 1) =>
    set((s) => ({
      simStatus: 'running',
      simRunId: s.simRunId + 1,
      spawnTriggerId: s.spawnTriggerId + 1,
      spawnCount: burstCount,
      placingType: null,
      selectedPieceId: null,
      diagnostics: [],
      finishedCount: 0,
    })),

  pauseSimulation: () => set({ simStatus: 'paused' }),
  resumeSimulation: () => set({ simStatus: 'running' }),
  resetSimulation: () =>
    set((s) => ({
      simStatus: 'idle',
      simRunId: s.simRunId + 1,
      diagnostics: [],
      finishedCount: 0,
    })),

  spawnMoreMarbles: (count = 1) =>
    set((s) => ({
      simStatus: 'running',
      spawnTriggerId: s.spawnTriggerId + 1,
      spawnCount: count,
    })),

  reportDiagnostic: (diag) =>
    set((s) => ({
      diagnostics: s.diagnostics.some((d) => d.id === diag.id)
        ? s.diagnostics
        : [...s.diagnostics.slice(-4), diag],
    })),

  incrementFinished: () =>
    set((s) => ({ finishedCount: s.finishedCount + 1 })),
}));
