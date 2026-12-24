import React, { useMemo } from 'react';
import * as THREE from 'three';
import { ThreeEvent } from '@react-three/fiber';
import {
  BOARD_SIZES,
  BOARD_THICKNESS_MM,
  BoardFinish,
  BoardInstance,
  BoardSizeId,
  getBoardSlots,
  mmToWorld,
  SLOT_HEIGHT_MM,
  SLOT_WIDTH_MM,
} from '../../core/skadisGrid';

const FINISH_STYLES: Record<BoardFinish, { color: string; roughness: number }> = {
  white: { color: '#F6F5F0', roughness: 0.55 },
  birch: { color: '#DDB892', roughness: 0.68 },
  black: { color: '#27292E', roughness: 0.52 },
};

function createRoundedRectShape(
  x0: number,
  y0: number,
  w: number,
  h: number,
  r: number
): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(x0 + r, y0);
  shape.lineTo(x0 + w - r, y0);
  shape.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
  shape.lineTo(x0 + w, y0 + h - r);
  shape.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
  shape.lineTo(x0 + r, y0 + h);
  shape.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
  shape.lineTo(x0, y0 + r);
  shape.quadraticCurveTo(x0, y0, x0 + r, y0);
  return shape;
}

/**
 * Creates a clockwise stadium (vertical pill) hole path centered at (cx, cy)
 * so Three.js ExtrudeGeometry cuts real through-holes visible from both front and back.
 */
function createStadiumHolePath(
  cx: number,
  cy: number,
  widthWorld: number,
  heightWorld: number
): THREE.Path {
  const r = widthWorld / 2;
  const straight = Math.max(0.001, heightWorld - widthWorld);
  const path = new THREE.Path();
  // Clockwise winding for holes inside a CCW outer shape
  path.absarc(cx, cy + straight / 2, r, Math.PI, 0, true);
  path.absarc(cx, cy - straight / 2, r, 0, Math.PI, true);
  path.closePath();
  return path;
}

function buildPerforatedBoardGeometry(sizeId: BoardSizeId): THREE.ExtrudeGeometry {
  const spec = BOARD_SIZES[sizeId];
  const bevelMm = 0.25;
  const bevelWorld = mmToWorld(bevelMm);
  const innerDepthWorld = mmToWorld(BOARD_THICKNESS_MM - bevelMm * 2);

  // Inset outer contour by bevelWorld so beveled outer size matches exact spec dimensions
  const shape = createRoundedRectShape(
    bevelWorld,
    bevelWorld,
    mmToWorld(spec.widthMm) - bevelWorld * 2,
    mmToWorld(spec.heightMm) - bevelWorld * 2,
    mmToWorld(12) - bevelWorld
  );

  // Add real 5x15mm Skadis through-holes (expanded by 2*bevelMm to compensate for bevel inset)
  const localSlots = getBoardSlots({
    id: 'proto',
    size: sizeId,
    xMm: 0,
    yMm: 0,
    finish: 'birch',
  });
  const holeW = mmToWorld(SLOT_WIDTH_MM + bevelMm * 2);
  const holeH = mmToWorld(SLOT_HEIGHT_MM + bevelMm * 2);

  for (const s of localSlots) {
    shape.holes.push(createStadiumHolePath(mmToWorld(s.xMm), mmToWorld(s.yMm), holeW, holeH));
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepthWorld,
    bevelEnabled: true,
    bevelThickness: bevelWorld,
    bevelSize: bevelWorld,
    bevelSegments: 1,
    curveSegments: 6,
  });

  // ExtrudeGeometry spans z in [-bevelWorld, innerDepthWorld + bevelWorld].
  // Shift so front face sits at EXACT z = 0 and back face at EXACT z = -BOARD_THICKNESS_MM.
  geo.translate(0, 0, -mmToWorld(BOARD_THICKNESS_MM - bevelMm));
  geo.computeVertexNormals();
  return geo;
}

interface SkadisBoardMeshProps {
  boards: BoardInstance[];
  onBoardPointerMove?: (xMm: number, yMm: number) => void;
  onBoardClick?: (xMm: number, yMm: number) => void;
  onBoardPointerLeave?: () => void;
}

export const SkadisBoardMesh: React.FC<SkadisBoardMeshProps> = ({
  boards,
  onBoardPointerMove,
  onBoardClick,
  onBoardPointerLeave,
}) => {
  // Build only the board sizes currently in use (cached across renders)
  const usedSizeKey = boards
    .map((b) => b.size)
    .filter((v, i, a) => a.indexOf(v) === i)
    .sort()
    .join(',');

  const boardGeos = useMemo(() => {
    const map: Partial<Record<BoardSizeId, THREE.ExtrudeGeometry>> = {};
    const sizes = usedSizeKey ? (usedSizeKey.split(',') as BoardSizeId[]) : [];
    for (const id of sizes) {
      map[id] = buildPerforatedBoardGeometry(id);
    }
    return map;
  }, [usedSizeKey]);

  const finish = boards[0]?.finish ?? 'birch';
  const style = FINISH_STYLES[finish];

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (!onBoardPointerMove) return;
    e.stopPropagation();
    onBoardPointerMove(e.point.x / mmToWorld(1), e.point.y / mmToWorld(1));
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (!onBoardClick) return;
    e.stopPropagation();
    onBoardClick(e.point.x / mmToWorld(1), e.point.y / mmToWorld(1));
  };

  return (
    <group name="skadis-boards">
      {boards.map((board) => {
        const spec = BOARD_SIZES[board.size];
        const wWorld = mmToWorld(spec.widthMm);
        const hWorld = mmToWorld(spec.heightMm);
        const geo = boardGeos[board.size];
        if (!geo) return null;

        return (
          <group key={board.id} position={[mmToWorld(board.xMm), mmToWorld(board.yMm), 0]}>
            {/* Perforated Skadis pegboard with real through-holes visible from front & back */}
            <mesh geometry={geo} receiveShadow castShadow raycast={() => null}>
              <meshStandardMaterial
                color={style.color}
                roughness={style.roughness}
                metalness={0.04}
              />
            </mesh>

            {/* Invisible front hit-plane at z=0 so pointer snapping works smoothly even over holes */}
            <mesh
              position={[wWorld / 2, hWorld / 2, 0.001]}
              onPointerMove={handlePointerMove}
              onClick={handleClick}
              onPointerOut={() => onBoardPointerLeave?.()}
            >
              <planeGeometry args={[wWorld, hWorld]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
};
