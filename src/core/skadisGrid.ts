export const SLOT_WIDTH_MM = 5;
export const SLOT_HEIGHT_MM = 15;
export const SAME_ROW_PITCH_MM = 40;
export const ROW_SPACING_MM = 20;
export const ROW_STAGGER_MM = 20;
export const BOARD_THICKNESS_MM = 5;

export const BOARD_MARGIN_X_MM = 20;
export const BOARD_MARGIN_Y_MM = 30;

/** 1 Three.js / Rapier world unit = 10 mm (1 cm) for optimal physics numerical stability */
export const WORLD_SCALE = 0.1;

export function mmToWorld(mm: number): number {
  return mm * WORLD_SCALE;
}

export function worldToMm(world: number): number {
  return world / WORLD_SCALE;
}

export type BoardSizeId = '36x56' | '56x56' | '76x56';
export type BoardFinish = 'white' | 'birch' | 'black';

export interface BoardSizeSpec {
  id: BoardSizeId;
  label: string;
  shortLabel: string;
  widthMm: number;
  heightMm: number;
}

export const BOARD_SIZES: Record<BoardSizeId, BoardSizeSpec> = {
  '36x56': {
    id: '36x56',
    label: '36 × 56 cm (Small)',
    shortLabel: '36×56',
    widthMm: 360,
    heightMm: 560,
  },
  '56x56': {
    id: '56x56',
    label: '56 × 56 cm (Medium)',
    shortLabel: '56×56',
    widthMm: 560,
    heightMm: 560,
  },
  '76x56': {
    id: '76x56',
    label: '76 × 56 cm (Large)',
    shortLabel: '76×56',
    widthMm: 760,
    heightMm: 560,
  },
};

export interface BoardInstance {
  id: string;
  size: BoardSizeId;
  /** Bottom-left corner X in global mm */
  xMm: number;
  /** Bottom-left corner Y in global mm */
  yMm: number;
  finish: BoardFinish;
}

export interface SlotCoord {
  key: string;
  boardId: string;
  /** Global slot center X in mm */
  xMm: number;
  /** Global slot center Y in mm */
  yMm: number;
  /** Local column index on the 20mm lattice (0-based) */
  localCol: number;
  /** Local row index on the 20mm lattice (0-based from bottom) */
  localRow: number;
}

export function slotKey(xMm: number, yMm: number): string {
  return `${Math.round(xMm)},${Math.round(yMm)}`;
}

/**
 * Generates all vertical 5x15mm IKEA Skadis slot centers for a single board.
 * Even rows start at x = BOARD_MARGIN_X_MM (20mm) with 40mm spacing.
 * Odd rows are staggered by +20mm (starting at 40mm) with 40mm spacing.
 * Vertical rows start at y = BOARD_MARGIN_Y_MM (30mm) with 20mm spacing.
 */
export function getBoardSlots(board: BoardInstance): SlotCoord[] {
  const spec = BOARD_SIZES[board.size];
  const slots: SlotCoord[] = [];
  const maxLocalX = spec.widthMm - BOARD_MARGIN_X_MM;
  const maxLocalY = spec.heightMm - BOARD_MARGIN_Y_MM;

  let localRow = 0;
  for (let ly = BOARD_MARGIN_Y_MM; ly <= maxLocalY + 0.01; ly += ROW_SPACING_MM) {
    const isStaggered = localRow % 2 === 1;
    const startX = BOARD_MARGIN_X_MM + (isStaggered ? ROW_STAGGER_MM : 0);
    for (let lx = startX; lx <= maxLocalX + 0.01; lx += SAME_ROW_PITCH_MM) {
      const localCol = Math.round((lx - BOARD_MARGIN_X_MM) / ROW_STAGGER_MM);
      const xMm = board.xMm + lx;
      const yMm = board.yMm + ly;
      slots.push({
        key: slotKey(xMm, yMm),
        boardId: board.id,
        xMm,
        yMm,
        localCol,
        localRow,
      });
    }
    localRow++;
  }

  return slots;
}

export function getAllSlots(boards: BoardInstance[]): SlotCoord[] {
  const result: SlotCoord[] = [];
  for (const board of boards) {
    result.push(...getBoardSlots(board));
  }
  return result;
}

export function buildSlotMap(slots: SlotCoord[]): Map<string, SlotCoord> {
  const map = new Map<string, SlotCoord>();
  for (const s of slots) {
    map.set(s.key, s);
  }
  return map;
}

export function findNearestSlot(
  slots: SlotCoord[],
  xMm: number,
  yMm: number,
  maxDistMm = 35
): SlotCoord | null {
  let best: SlotCoord | null = null;
  let bestDistSq = maxDistMm * maxDistMm;
  for (const s of slots) {
    const dx = s.xMm - xMm;
    const dy = s.yMm - yMm;
    const dSq = dx * dx + dy * dy;
    if (dSq <= bestDistSq) {
      bestDistSq = dSq;
      best = s;
    }
  }
  return best;
}

export interface BoardsBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  widthMm: number;
  heightMm: number;
  centerX: number;
  centerY: number;
}

export function getBoardsBounds(boards: BoardInstance[]): BoardsBounds {
  if (boards.length === 0) {
    return {
      minX: 0,
      minY: 0,
      maxX: 760,
      maxY: 560,
      widthMm: 760,
      heightMm: 560,
      centerX: 380,
      centerY: 280,
    };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const b of boards) {
    const spec = BOARD_SIZES[b.size];
    minX = Math.min(minX, b.xMm);
    minY = Math.min(minY, b.yMm);
    maxX = Math.max(maxX, b.xMm + spec.widthMm);
    maxY = Math.max(maxY, b.yMm + spec.heightMm);
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    widthMm: maxX - minX,
    heightMm: maxY - minY,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
  };
}
