import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { BallCollider, RapierRigidBody, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import {
  BURST_SPAWN_INTERVAL_MS,
  computeMarbleSpawnPos,
  createMarbleStepContext,
  MARBLE_ANGULAR_DAMPING,
  MARBLE_COLLIDER_RADIUS_SCALE,
  MARBLE_FRICTION,
  MARBLE_LINEAR_DAMPING,
  MARBLE_RESTITUTION,
  MarbleStepContext,
  stepMarblePhysics,
} from '../../core/marblePhysics';
import { BoardInstance, getBoardsBounds, mmToWorld } from '../../core/skadisGrid';
import { PlacedPiece } from '../../core/validation';
import { computeGeometryParams } from '../../geometry/params';
import { useDesignerStore } from '../../store/useDesignerStore';

interface MarbleEntity {
  id: string;
  spawnPos: [number, number, number];
  color: string;
  spawnedAt: number;
  preferredSplitDir: 1 | -1;
}

const MARBLE_COLORS = ['#38BDF8', '#FB7185', '#FBBF24', '#34D399', '#A78BFA', '#F472B6'];

interface SingleMarbleProps {
  marble: MarbleEntity;
  radiusWorld: number;
  zTrackMm: number;
  finishTrays: PlacedPiece[];
  splitters: PlacedPiece[];
  minBoardYWorld: number;
  onTrackPosition?: (pos: THREE.Vector3) => void;
}

const SingleMarble: React.FC<SingleMarbleProps> = ({
  marble,
  radiusWorld,
  zTrackMm,
  finishTrays,
  splitters,
  minBoardYWorld,
  onTrackPosition,
}) => {
  const bodyRef = useRef<RapierRigidBody>(null);
  const stepCtxRef = useRef<MarbleStepContext>(
    createMarbleStepContext(marble.preferredSplitDir)
  );
  const reportDiagnostic = useDesignerStore((s) => s.reportDiagnostic);
  const incrementFinished = useDesignerStore((s) => s.incrementFinished);
  const simStatus = useDesignerStore((s) => s.simStatus);

  useFrame((_, delta) => {
    const body = bodyRef.current;
    if (!body || simStatus !== 'running') return;

    const t = body.translation();
    if (onTrackPosition) {
      onTrackPosition(new THREE.Vector3(t.x, t.y, t.z));
    }

    const res = stepMarblePhysics(
      body,
      stepCtxRef.current,
      delta,
      finishTrays,
      splitters,
      minBoardYWorld,
      zTrackMm
    );

    if (res.event === 'finished') {
      incrementFinished();
    } else if (res.event === 'derailed') {
      reportDiagnostic({
        id: `${marble.id}-derailed`,
        kind: 'derailed',
        message: 'A marble rolled off the track — check turn alignment or slopes.',
        xMm: res.xMm,
        yMm: res.yMm,
      });
    } else if (res.event === 'stuck') {
      reportDiagnostic({
        id: `${marble.id}-stuck`,
        kind: 'stuck',
        message: `Marble stalled near (${Math.round(res.xMm)} mm, ${Math.round(res.yMm)} mm).`,
        xMm: res.xMm,
        yMm: res.yMm,
      });
    }
  });

  return (
    <RigidBody
      ref={bodyRef}
      position={marble.spawnPos}
      colliders={false}
      ccd
      restitution={MARBLE_RESTITUTION}
      friction={MARBLE_FRICTION}
      linearDamping={MARBLE_LINEAR_DAMPING}
      angularDamping={MARBLE_ANGULAR_DAMPING}
      mass={1}
    >
      {/* Slightly forgiving physics ball radius (90% of visual) glides past sub-mm trimesh seams */}
      <BallCollider args={[radiusWorld * MARBLE_COLLIDER_RADIUS_SCALE]} />
      <mesh castShadow receiveShadow>
        <sphereGeometry args={[radiusWorld, 24, 24]} />
        <meshPhysicalMaterial
          color={marble.color}
          roughness={0.08}
          metalness={0.15}
          clearcoat={1}
          clearcoatRoughness={0.05}
        />
      </mesh>
    </RigidBody>
  );
};

interface PhysicsSimulationProps {
  boards: BoardInstance[];
  pieces: PlacedPiece[];
  activeMarblePosRef: React.MutableRefObject<THREE.Vector3 | null>;
}

export const PhysicsSimulation: React.FC<PhysicsSimulationProps> = ({
  boards,
  pieces,
  activeMarblePosRef,
}) => {
  const simStatus = useDesignerStore((s) => s.simStatus);
  const simRunId = useDesignerStore((s) => s.simRunId);
  const spawnTriggerId = useDesignerStore((s) => s.spawnTriggerId);
  const spawnCount = useDesignerStore((s) => s.spawnCount);
  const marbleDiameterMm = useDesignerStore((s) => s.marbleDiameterMm);
  const mountMode = useDesignerStore((s) => s.mountMode);
  const fitTolerance = useDesignerStore((s) => s.fitTolerance);

  const [marbles, setMarbles] = useState<MarbleEntity[]>([]);
  const lastSpawnTriggerRef = useRef(0);
  const marbleSeqRef = useRef(0);

  const bounds = useMemo(() => getBoardsBounds(boards), [boards]);
  const finishTrays = useMemo(
    () => pieces.filter((p) => p.type === 'finish_tray'),
    [pieces]
  );
  const splitters = useMemo(
    () => pieces.filter((p) => p.type === 'y_splitter'),
    [pieces]
  );

  const zTrackMm = useMemo(() => {
    const p = computeGeometryParams(marbleDiameterMm, mountMode, fitTolerance);
    return p.zTrack;
  }, [marbleDiameterMm, mountMode, fitTolerance]);

  // Clear marbles whenever simulation resets or stops
  useEffect(() => {
    if (simStatus === 'idle') {
      setMarbles([]);
      activeMarblePosRef.current = null;
      lastSpawnTriggerRef.current = spawnTriggerId;
    }
  }, [simStatus, simRunId, spawnTriggerId, activeMarblePosRef]);

  // Spawn marbles ONLY when spawnTriggerId increments (never on Pause -> Resume!)
  useEffect(() => {
    if (simStatus !== 'running' || spawnTriggerId === 0) return;
    if (spawnTriggerId === lastSpawnTriggerRef.current) return;
    lastSpawnTriggerRef.current = spawnTriggerId;

    const starts = pieces.filter((p) => p.type === 'start_funnel');
    const fallback = pieces.length > 0
      ? [pieces.reduce((top, cur) => (cur.yMm > top.yMm ? cur : top), pieces[0])]
      : [];
    const emitters = starts.length > 0 ? starts : fallback;
    if (emitters.length === 0) return;

    const timers: number[] = [];
    for (let i = 0; i < spawnCount; i++) {
      const timer = window.setTimeout(() => {
        const seq = marbleSeqRef.current++;
        const emitter = emitters[i % emitters.length];
        // Tiny horizontal jitter so balls settle naturally
        const jitterX = (Math.random() - 0.5) * 1.2;
        const entity: MarbleEntity = {
          id: `m-${simRunId}-${spawnTriggerId}-${i}-${Date.now()}`,
          spawnPos: computeMarbleSpawnPos(emitter, zTrackMm, jitterX),
          color: MARBLE_COLORS[seq % MARBLE_COLORS.length],
          spawnedAt: performance.now(),
          preferredSplitDir: seq % 2 === 0 ? 1 : -1,
        };
        setMarbles((prev) => [...prev.slice(-18), entity]);
      }, i * BURST_SPAWN_INTERVAL_MS);
      timers.push(timer);
    }

    return () => {
      for (const t of timers) window.clearTimeout(t);
    };
  }, [spawnTriggerId, spawnCount, simRunId, simStatus, pieces, zTrackMm]);

  const radiusWorld = mmToWorld(marbleDiameterMm / 2);

  return (
    <group name="simulated-marbles">
      {marbles.map((m, idx) => (
        <SingleMarble
          key={m.id}
          marble={m}
          radiusWorld={radiusWorld}
          zTrackMm={zTrackMm}
          finishTrays={finishTrays}
          splitters={splitters}
          minBoardYWorld={mmToWorld(bounds.minY)}
          onTrackPosition={
            idx === marbles.length - 1
              ? (pos) => {
                  activeMarblePosRef.current = pos;
                }
              : undefined
          }
        />
      ))}
    </group>
  );
};
