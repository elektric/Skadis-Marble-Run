import { getTransformedHookOffsets, getTransformedPorts, PieceType } from './catalog';
import { SlotCoord, slotKey } from './skadisGrid';

export interface PlacedPiece {
  id: string;
  type: PieceType;
  /** Anchor Skadis slot X in global mm */
  xMm: number;
  /** Anchor Skadis slot Y in global mm */
  yMm: number;
  mirrored: boolean;
  color: string;
}

export interface PieceValidation {
  valid: boolean;
  missingSlots: string[];
  collidingSlots: string[];
}

export interface PortConnection {
  fromPieceId: string;
  fromPortId: string;
  toPieceId: string;
  toPortId: string;
  xMm: number;
  yMm: number;
}

export function getPieceSlotKeys(piece: Pick<PlacedPiece, 'type' | 'xMm' | 'yMm' | 'mirrored'>): string[] {
  return getTransformedHookOffsets(piece.type, piece.mirrored).map((h) =>
    slotKey(piece.xMm + h.dxMm, piece.yMm + h.dyMm)
  );
}

export function validatePlacement(
  candidate: Pick<PlacedPiece, 'type' | 'xMm' | 'yMm' | 'mirrored'>,
  slotMap: Map<string, SlotCoord>,
  existingPieces: PlacedPiece[],
  ignorePieceId?: string
): PieceValidation {
  const occupied = new Set<string>();
  for (const p of existingPieces) {
    if (p.id === ignorePieceId) continue;
    for (const k of getPieceSlotKeys(p)) {
      occupied.add(k);
    }
  }

  const missingSlots: string[] = [];
  const collidingSlots: string[] = [];

  for (const k of getPieceSlotKeys(candidate)) {
    if (!slotMap.has(k)) {
      missingSlots.push(k);
    } else if (occupied.has(k)) {
      collidingSlots.push(k);
    }
  }

  return {
    valid: missingSlots.length === 0 && collidingSlots.length === 0,
    missingSlots,
    collidingSlots,
  };
}

export function computePortConnections(pieces: PlacedPiece[]): {
  connections: PortConnection[];
  connectedPortKeys: Set<string>;
} {
  const inletsByPos = new Map<string, Array<{ pieceId: string; portId: string; xMm: number; yMm: number }>>();

  for (const piece of pieces) {
    const ports = getTransformedPorts(piece.type, piece.mirrored);
    for (const port of ports) {
      if (port.kind === 'inlet') {
        const px = piece.xMm + port.dxMm;
        const py = piece.yMm + port.dyMm;
        const key = slotKey(px, py);
        const list = inletsByPos.get(key) ?? [];
        list.push({ pieceId: piece.id, portId: port.id, xMm: px, yMm: py });
        inletsByPos.set(key, list);
      }
    }
  }

  const connections: PortConnection[] = [];
  const connectedPortKeys = new Set<string>();

  for (const piece of pieces) {
    const ports = getTransformedPorts(piece.type, piece.mirrored);
    for (const port of ports) {
      if (port.kind === 'outlet') {
        const px = piece.xMm + port.dxMm;
        const py = piece.yMm + port.dyMm;
        const key = slotKey(px, py);
        const matches = inletsByPos.get(key);
        if (matches) {
          for (const m of matches) {
            if (m.pieceId !== piece.id) {
              connections.push({
                fromPieceId: piece.id,
                fromPortId: port.id,
                toPieceId: m.pieceId,
                toPortId: m.portId,
                xMm: px,
                yMm: py,
              });
              connectedPortKeys.add(`${piece.id}:${port.id}`);
              connectedPortKeys.add(`${m.pieceId}:${m.portId}`);
            }
          }
        }
      }
    }
  }

  return { connections, connectedPortKeys };
}

/**
 * Given a cursor position in mm and a piece type, tries to magnetically snap
 * the piece's inlet to any open outlet (or vice versa) within snapRadiusMm.
 */
export function findMagneticPortSnap(
  type: PieceType,
  mirrored: boolean,
  cursorXMm: number,
  cursorYMm: number,
  existingPieces: PlacedPiece[],
  snapRadiusMm = 32,
  ignorePieceId?: string
): { xMm: number; yMm: number } | null {
  const candidatePorts = getTransformedPorts(type, mirrored);
  let best: { xMm: number; yMm: number } | null = null;
  let bestDistSq = snapRadiusMm * snapRadiusMm;

  for (const existing of existingPieces) {
    if (existing.id === ignorePieceId) continue;
    const existingPorts = getTransformedPorts(existing.type, existing.mirrored);
    for (const ep of existingPorts) {
      const epx = existing.xMm + ep.dxMm;
      const epy = existing.yMm + ep.dyMm;

      for (const cp of candidatePorts) {
        if (cp.kind === ep.kind) continue; // Only snap inlet <-> outlet
        // Anchor needed so that candidate port lands exactly on existing port
        const anchorX = epx - cp.dxMm;
        const anchorY = epy - cp.dyMm;
        const dx = anchorX - cursorXMm;
        const dy = anchorY - cursorYMm;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          best = { xMm: anchorX, yMm: anchorY };
        }
      }
    }
  }

  return best;
}
