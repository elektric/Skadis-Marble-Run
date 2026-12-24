import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, OrbitControls } from '@react-three/drei';
import { Physics } from '@react-three/rapier';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  buildSlotMap,
  findNearestSlot,
  getAllSlots,
  getBoardsBounds,
  mmToWorld,
} from '../../core/skadisGrid';
import {
  computePortConnections,
  findMagneticPortSnap,
  validatePlacement,
} from '../../core/validation';
import { useDesignerStore } from '../../store/useDesignerStore';
import { PhysicsSimulation } from './PhysicsSimulation';
import { PlacementGhost } from './PlacementGhost';
import { SkadisBoardMesh } from './SkadisBoardMesh';
import { TrackPieceMesh } from './TrackPieceMesh';

interface CameraRigProps {
  centerWorld: [number, number, number];
  spanWorld: number;
  activeMarblePosRef: React.MutableRefObject<THREE.Vector3 | null>;
  controlsEnabled: boolean;
}

const CameraRig: React.FC<CameraRigProps> = ({
  centerWorld,
  spanWorld,
  activeMarblePosRef,
  controlsEnabled,
}) => {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const cameraMode = useDesignerStore((s) => s.cameraMode);
  const { camera, size } = useThree();
  const desiredPos = useMemo(() => new THREE.Vector3(), []);
  const desiredTarget = useMemo(() => new THREE.Vector3(), []);
  const frontSnappingRef = useRef(false);
  const initialFramedRef = useRef(false);

  // Portrait phones (aspect < 1) need extra camera distance so the full pegboard width fits cleanly
  const aspect = size.width / Math.max(1, size.height);
  const portraitScale = aspect < 1 ? Math.min(2.3, 1 / Math.max(0.42, aspect) * 0.78) : 1;

  // Frame initial camera cleanly on portrait screens as well as desktop
  useEffect(() => {
    if (initialFramedRef.current) return;
    initialFramedRef.current = true;
    const baseDist = Math.max(66, spanWorld * 1.15) * portraitScale;
    camera.position.set(centerWorld[0] + 10, centerWorld[1] + 6, baseDist);
    camera.lookAt(centerWorld[0], centerWorld[1], 0);
  }, [camera, centerWorld, spanWorld, portraitScale]);

  // Trigger a one-time smooth transition when entering Front view;
  // once aligned (or as soon as the user zooms/pans), release control so zooming works freely.
  useEffect(() => {
    if (cameraMode === 'front') {
      frontSnappingRef.current = true;
    } else {
      frontSnappingRef.current = false;
    }
  }, [cameraMode, centerWorld[0], centerWorld[1], spanWorld]);

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    const onUserInteract = () => {
      frontSnappingRef.current = false;
    };
    controls.addEventListener('start', onUserInteract);
    return () => {
      controls.removeEventListener('start', onUserInteract);
    };
  }, []);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    if (cameraMode === 'front' && frontSnappingRef.current) {
      desiredTarget.set(centerWorld[0], centerWorld[1], 0);
      desiredPos.set(
        centerWorld[0],
        centerWorld[1],
        Math.max(58, spanWorld * 1.15) * portraitScale
      );
      camera.position.lerp(desiredPos, Math.min(1, delta * 7));
      controls.target.lerp(desiredTarget, Math.min(1, delta * 7));
      controls.update();
      if (
        camera.position.distanceTo(desiredPos) < 0.35 &&
        controls.target.distanceTo(desiredTarget) < 0.2
      ) {
        camera.position.copy(desiredPos);
        controls.target.copy(desiredTarget);
        controls.update();
        frontSnappingRef.current = false;
      }
    } else if (cameraMode === 'follow' && activeMarblePosRef.current) {
      const mp = activeMarblePosRef.current;
      desiredTarget.copy(mp);
      desiredPos.set(mp.x + 8, mp.y + 6, 30);
      camera.position.lerp(desiredPos, Math.min(1, delta * 4));
      controls.target.lerp(desiredTarget, Math.min(1, delta * 6));
      controls.update();
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={controlsEnabled}
      enableRotate={cameraMode !== 'front'}
      enableZoom
      enablePan
      touches={{
        ONE: cameraMode === 'front' ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN,
      }}
      target={centerWorld}
      minDistance={12}
      maxDistance={420}
      zoomSpeed={0.42}
      rotateSpeed={0.78}
      panSpeed={0.8}
      maxPolarAngle={Math.PI * 0.9}
      enableDamping
      dampingFactor={0.08}
    />
  );
};

export const MarbleRunCanvas: React.FC = () => {
  const boards = useDesignerStore((s) => s.boards);
  const pieces = useDesignerStore((s) => s.pieces);
  const selectedPieceId = useDesignerStore((s) => s.selectedPieceId);
  const placingType = useDesignerStore((s) => s.placingType);
  const placingMirrored = useDesignerStore((s) => s.placingMirrored);
  const placingColor = useDesignerStore((s) => s.placingColor);
  const marbleDiameterMm = useDesignerStore((s) => s.marbleDiameterMm);
  const mountMode = useDesignerStore((s) => s.mountMode);
  const fitTolerance = useDesignerStore((s) => s.fitTolerance);
  const simStatus = useDesignerStore((s) => s.simStatus);
  const theme = useDesignerStore((s) => s.theme);

  const selectPiece = useDesignerStore((s) => s.selectPiece);
  const placePiece = useDesignerStore((s) => s.placePiece);
  const updatePiece = useDesignerStore((s) => s.updatePiece);

  const [ghostPos, setGhostPos] = useState<{ xMm: number; yMm: number; valid: boolean } | null>(
    null
  );
  const [dragState, setDragState] = useState<{
    pieceId: string;
    grabOffsetXMm: number;
    grabOffsetYMm: number;
    xMm: number;
    yMm: number;
    valid: boolean;
  } | null>(null);
  const activeMarblePosRef = useRef<THREE.Vector3 | null>(null);

  const slots = useMemo(() => getAllSlots(boards), [boards]);
  const slotMap = useMemo(() => buildSlotMap(slots), [slots]);
  const bounds = useMemo(() => getBoardsBounds(boards), [boards]);
  const { connectedPortKeys } = useMemo(() => computePortConnections(pieces), [pieces]);

  const pieceValidity = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const p of pieces) {
      const res = validatePlacement(p, slotMap, pieces, p.id);
      map.set(p.id, res.valid);
    }
    return map;
  }, [pieces, slotMap]);

  const computeSnappedPosition = useCallback(
    (
      type: typeof placingType,
      mirrored: boolean,
      cursorXMm: number,
      cursorYMm: number,
      ignorePieceId?: string
    ) => {
      if (!type) return null;

      // 1. Try magnetic port-to-port snap first
      const mag = findMagneticPortSnap(
        type,
        mirrored,
        cursorXMm,
        cursorYMm,
        pieces,
        34,
        ignorePieceId
      );
      if (mag) {
        const check = validatePlacement(
          { type, xMm: mag.xMm, yMm: mag.yMm, mirrored },
          slotMap,
          pieces,
          ignorePieceId
        );
        if (check.valid) {
          return { xMm: mag.xMm, yMm: mag.yMm, valid: true };
        }
      }

      // 2. Otherwise snap to nearest Skadis slot
      const nearest = findNearestSlot(slots, cursorXMm, cursorYMm, 45);
      if (!nearest) return null;
      const check = validatePlacement(
        { type, xMm: nearest.xMm, yMm: nearest.yMm, mirrored },
        slotMap,
        pieces,
        ignorePieceId
      );
      return { xMm: nearest.xMm, yMm: nearest.yMm, valid: check.valid };
    },
    [pieces, slotMap, slots]
  );

  const handleStartDrag = useCallback(
    (pieceId: string, grabXMm: number, grabYMm: number) => {
      if (placingType) return;
      const piece = pieces.find((p) => p.id === pieceId);
      if (!piece) return;
      document.body.style.cursor = 'grabbing';
      setDragState({
        pieceId,
        grabOffsetXMm: grabXMm - piece.xMm,
        grabOffsetYMm: grabYMm - piece.yMm,
        xMm: piece.xMm,
        yMm: piece.yMm,
        valid: true,
      });
    },
    [pieces, placingType]
  );

  // Commit or cancel active drag on pointerup / Escape
  useEffect(() => {
    if (!dragState) return;
    const onPointerUp = () => {
      document.body.style.cursor = 'auto';
      const piece = pieces.find((p) => p.id === dragState.pieceId);
      if (
        piece &&
        dragState.valid &&
        (dragState.xMm !== piece.xMm || dragState.yMm !== piece.yMm)
      ) {
        updatePiece(piece.id, { xMm: dragState.xMm, yMm: dragState.yMm });
      }
      setDragState(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        document.body.style.cursor = 'auto';
        setDragState(null);
      }
    };
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [dragState, pieces, updatePiece]);

  const handleBoardPointerMove = useCallback(
    (xMm: number, yMm: number) => {
      if (dragState) {
        const piece = pieces.find((p) => p.id === dragState.pieceId);
        if (!piece) return;
        const targetX = xMm - dragState.grabOffsetXMm;
        const targetY = yMm - dragState.grabOffsetYMm;
        const snapped = computeSnappedPosition(
          piece.type,
          piece.mirrored,
          targetX,
          targetY,
          piece.id
        );
        if (snapped) {
          setDragState((prev) =>
            prev ? { ...prev, xMm: snapped.xMm, yMm: snapped.yMm, valid: snapped.valid } : null
          );
        }
        return;
      }
      if (!placingType) {
        if (ghostPos) setGhostPos(null);
        return;
      }
      setGhostPos(computeSnappedPosition(placingType, placingMirrored, xMm, yMm));
    },
    [dragState, pieces, placingType, placingMirrored, computeSnappedPosition, ghostPos]
  );

  const handleBoardClick = useCallback(
    (xMm: number, yMm: number) => {
      if (dragState) return;
      if (!placingType) {
        selectPiece(null);
        return;
      }
      const snapped = computeSnappedPosition(placingType, placingMirrored, xMm, yMm);
      if (snapped && snapped.valid) {
        placePiece({
          type: placingType,
          xMm: snapped.xMm,
          yMm: snapped.yMm,
          mirrored: placingMirrored,
          color: placingColor,
        });
      }
    },
    [dragState, placingType, computeSnappedPosition, placePiece, placingMirrored, placingColor, selectPiece]
  );

  const draggedPiece = dragState ? pieces.find((p) => p.id === dragState.pieceId) ?? null : null;

  const centerWorld: [number, number, number] = [
    mmToWorld(bounds.centerX),
    mmToWorld(bounds.centerY),
    0,
  ];
  const spanWorld = Math.max(mmToWorld(bounds.widthMm), mmToWorld(bounds.heightMm));

  return (
    <div className="w-full h-full touch-none">
      <Canvas
        shadows
        dpr={[1, 1.75]}
        camera={{
          position: [centerWorld[0] + 10, centerWorld[1] + 6, Math.max(66, spanWorld * 1.15)],
          fov: 40,
          near: 0.5,
          far: 650,
        }}
        onPointerMissed={() => {
          if (!placingType) selectPiece(null);
        }}
      >
        <color attach="background" args={[theme === 'dark' ? '#0F172A' : '#F4F1EA']} />
        <ambientLight intensity={theme === 'dark' ? 0.55 : 0.72} />
        <directionalLight
          position={[centerWorld[0] + 30, centerWorld[1] + 55, 65]}
          intensity={theme === 'dark' ? 1.2 : 1.15}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-110}
          shadow-camera-right={110}
          shadow-camera-top={80}
          shadow-camera-bottom={-80}
          shadow-bias={-0.0004}
        />
        <directionalLight position={[-30, 20, 35]} intensity={0.4} color="#E0F2FE" />
        <directionalLight position={[centerWorld[0], centerWorld[1] + 20, -50]} intensity={0.45} color="#F8FAFC" />
        <Environment preset="studio" environmentIntensity={theme === 'dark' ? 0.35 : 0.45} />

        <Suspense fallback={null}>
          <Physics
            gravity={[0, -280, 0]}
            paused={simStatus !== 'running'}
            timeStep={1 / 120}
          >
            <SkadisBoardMesh
              boards={boards}
              onBoardPointerMove={handleBoardPointerMove}
              onBoardClick={handleBoardClick}
              onBoardPointerLeave={() => setGhostPos(null)}
            />

            {pieces.map((piece) => (
              <TrackPieceMesh
                key={piece.id}
                piece={piece}
                marbleDiameterMm={marbleDiameterMm}
                mountMode={mountMode}
                fitTolerance={fitTolerance}
                selected={selectedPieceId === piece.id}
                isValid={pieceValidity.get(piece.id) ?? true}
                isDragging={dragState?.pieceId === piece.id}
                anyDragging={Boolean(dragState)}
                connectedPortKeys={connectedPortKeys}
                showPorts={Boolean(placingType) || Boolean(dragState)}
                onSelect={selectPiece}
                onStartDrag={handleStartDrag}
              />
            ))}

            <PhysicsSimulation
              boards={boards}
              pieces={pieces}
              activeMarblePosRef={activeMarblePosRef}
            />
          </Physics>

          {placingType && ghostPos && (
            <PlacementGhost
              type={placingType}
              mirrored={placingMirrored}
              xMm={ghostPos.xMm}
              yMm={ghostPos.yMm}
              valid={ghostPos.valid}
              marbleDiameterMm={marbleDiameterMm}
              mountMode={mountMode}
              fitTolerance={fitTolerance}
            />
          )}

          {dragState && draggedPiece && (
            <PlacementGhost
              type={draggedPiece.type}
              mirrored={draggedPiece.mirrored}
              xMm={dragState.xMm}
              yMm={dragState.yMm}
              valid={dragState.valid}
              marbleDiameterMm={marbleDiameterMm}
              mountMode={mountMode}
              fitTolerance={fitTolerance}
            />
          )}
        </Suspense>

        <ContactShadows
          position={[centerWorld[0], mmToWorld(bounds.minY) - 2, 0]}
          opacity={theme === 'dark' ? 0.4 : 0.25}
          scale={spanWorld * 1.8}
          blur={2.4}
          far={30}
        />

        <CameraRig
          centerWorld={centerWorld}
          spanWorld={spanWorld}
          activeMarblePosRef={activeMarblePosRef}
          controlsEnabled={!dragState}
        />
      </Canvas>
    </div>
  );
};
