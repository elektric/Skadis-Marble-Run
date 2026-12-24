import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { useRapier } from '@react-three/rapier';
import { getTransformedHookOffsets, getTransformedPorts } from '../../core/catalog';
import { TRACK_FRICTION, TRACK_RESTITUTION } from '../../core/marblePhysics';
import { FitTolerance, MountMode } from '../../core/serializer';
import { mmToWorld, worldToMm } from '../../core/skadisGrid';
import { PlacedPiece } from '../../core/validation';
import { BuiltPieceGeometry, manifoldClient } from '../../geometry/manifoldClient';
import { computeGeometryParams } from '../../geometry/params';

const noopRaycast = () => null;

interface TrackPieceMeshProps {
  piece: PlacedPiece;
  marbleDiameterMm: number;
  mountMode: MountMode;
  fitTolerance: FitTolerance;
  selected: boolean;
  isValid: boolean;
  isDragging?: boolean;
  anyDragging?: boolean;
  connectedPortKeys: Set<string>;
  showPorts: boolean;
  onSelect: (id: string) => void;
  onStartDrag?: (id: string, grabXMm: number, grabYMm: number) => void;
}

export const TrackPieceMesh: React.FC<TrackPieceMeshProps> = ({
  piece,
  marbleDiameterMm,
  mountMode,
  fitTolerance,
  selected,
  isValid,
  isDragging = false,
  anyDragging = false,
  connectedPortKeys,
  showPorts,
  onSelect,
  onStartDrag,
}) => {
  const [built, setBuilt] = useState<BuiltPieceGeometry | null>(null);
  const [mountedClipGeo, setMountedClipGeo] = useState<THREE.BufferGeometry | null>(null);
  const [hovered, setHovered] = useState(false);
  const { world, rapier } = useRapier();

  useEffect(() => {
    let cancelled = false;
    manifoldClient
      .getPieceGeometry(
        piece.type,
        piece.mirrored,
        marbleDiameterMm,
        mountMode,
        fitTolerance
      )
      .then((res) => {
        if (!cancelled) setBuilt(res);
      })
      .catch((err) => {
        console.error('Failed to build piece geometry:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [piece.type, piece.mirrored, marbleDiameterMm, mountMode, fitTolerance]);

  useEffect(() => {
    if (mountMode !== 'separate_clips') {
      setMountedClipGeo(null);
      return;
    }
    let cancelled = false;
    manifoldClient
      .getMountedClipGeometry(marbleDiameterMm, mountMode, fitTolerance)
      .then((geo) => {
        if (!cancelled) setMountedClipGeo(geo);
      })
      .catch((err) => {
        console.error('Failed to build mounted clip geometry:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [marbleDiameterMm, mountMode, fitTolerance]);

  const hookOffsets = useMemo(
    () => getTransformedHookOffsets(piece.type, piece.mirrored),
    [piece.type, piece.mirrored]
  );

  const ports = useMemo(
    () => getTransformedPorts(piece.type, piece.mirrored),
    [piece.type, piece.mirrored]
  );

  const zTrackWorld = useMemo(() => {
    const p = computeGeometryParams(marbleDiameterMm, mountMode, fitTolerance);
    return mmToWorld(p.zTrack);
  }, [marbleDiameterMm, mountMode, fitTolerance]);

  const posX = mmToWorld(piece.xMm);
  const posY = mmToWorld(piece.yMm);

  // Register a fixed Rapier3D trimesh collider with FIX_INTERNAL_EDGES enabled so marbles
  // never snag on internal mesh triangle edges, and always re-sync cleanly on move/edit.
  useEffect(() => {
    if (!built) return;
    const rbDesc = rapier.RigidBodyDesc.fixed().setTranslation(posX, posY, 0);
    const rb = world.createRigidBody(rbDesc);
    const colDesc = rapier.ColliderDesc.trimesh(
      built.colliderPositions,
      built.colliderIndices,
      rapier.TriMeshFlags.FIX_INTERNAL_EDGES
    )
      .setFriction(TRACK_FRICTION)
      .setRestitution(TRACK_RESTITUTION);
    const col = world.createCollider(colDesc, rb);
    return () => {
      try {
        world.removeCollider(col, false);
        world.removeRigidBody(rb);
      } catch {
        // Ignore if Rapier world was already disposed
      }
    };
  }, [world, rapier, built, posX, posY]);

  if (!built) {
    return null;
  }

  const displayColor = !isValid ? '#EF4444' : piece.color;
  const emissive = selected ? '#38BDF8' : hovered ? '#94A3B8' : '#000000';
  const emissiveIntensity = selected ? 0.35 : hovered ? 0.14 : 0;

  return (
    <group position={[posX, posY, 0]}>
      <mesh
        geometry={built.geometry}
        castShadow={!isDragging}
        receiveShadow
        raycast={anyDragging ? noopRaycast : THREE.Mesh.prototype.raycast}
        onPointerDown={(e) => {
          if (selected && e.button === 0 && onStartDrag) {
            e.stopPropagation();
            onStartDrag(piece.id, worldToMm(e.point.x), worldToMm(e.point.y));
          }
        }}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(piece.id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          document.body.style.cursor = selected ? 'grab' : 'pointer';
        }}
        onPointerOut={() => {
          setHovered(false);
          if (!anyDragging) {
            document.body.style.cursor = 'auto';
          }
        }}
      >
        <meshStandardMaterial
          color={displayColor}
          roughness={0.42}
          metalness={0.05}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
          transparent={isDragging}
          opacity={isDragging ? 0.25 : 1}
        />
      </mesh>

      {/* Seated Universal Z-Clips shown locking through pegboard slots in separate_clips mode */}
      {mountMode === 'separate_clips' &&
        mountedClipGeo &&
        hookOffsets.map((h, idx) => (
          <mesh
            key={`clip-${idx}`}
            geometry={mountedClipGeo}
            position={[mmToWorld(h.dxMm), mmToWorld(h.dyMm), 0]}
            castShadow={!isDragging}
            receiveShadow
            raycast={noopRaycast}
          >
            <meshStandardMaterial
              color="#475569"
              roughness={0.48}
              metalness={0.12}
              transparent={isDragging}
              opacity={isDragging ? 0.25 : 1}
            />
          </mesh>
        ))}

      {/* Port indicators */}
      {(showPorts || selected || hovered) &&
        ports.map((port) => {
          const isConnected = connectedPortKeys.has(`${piece.id}:${port.id}`);
          return (
            <mesh
              key={port.id}
              position={[
                mmToWorld(port.dxMm),
                mmToWorld(port.dyMm + marbleDiameterMm * 0.45),
                zTrackWorld,
              ]}
              raycast={() => null}
            >
              <sphereGeometry args={[mmToWorld(3.2), 12, 12]} />
              <meshStandardMaterial
                color={isConnected ? '#22C55E' : port.kind === 'inlet' ? '#38BDF8' : '#F59E0B'}
                emissive={isConnected ? '#16A34A' : port.kind === 'inlet' ? '#0284C7' : '#D97706'}
                emissiveIntensity={0.6}
              />
            </mesh>
          );
        })}
    </group>
  );
};
