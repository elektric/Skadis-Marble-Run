import React, { useEffect, useState } from 'react';
import { PieceType } from '../../core/catalog';
import { FitTolerance, MountMode } from '../../core/serializer';
import { mmToWorld } from '../../core/skadisGrid';
import { BuiltPieceGeometry, manifoldClient } from '../../geometry/manifoldClient';

interface PlacementGhostProps {
  type: PieceType;
  mirrored: boolean;
  xMm: number;
  yMm: number;
  valid: boolean;
  marbleDiameterMm: number;
  mountMode: MountMode;
  fitTolerance: FitTolerance;
}

export const PlacementGhost: React.FC<PlacementGhostProps> = ({
  type,
  mirrored,
  xMm,
  yMm,
  valid,
  marbleDiameterMm,
  mountMode,
  fitTolerance,
}) => {
  const [built, setBuilt] = useState<BuiltPieceGeometry | null>(null);

  useEffect(() => {
    let cancelled = false;
    manifoldClient
      .getPieceGeometry(type, mirrored, marbleDiameterMm, mountMode, fitTolerance)
      .then((res) => {
        if (!cancelled) setBuilt(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [type, mirrored, marbleDiameterMm, mountMode, fitTolerance]);

  if (!built) return null;

  return (
    <mesh
      geometry={built.geometry}
      position={[mmToWorld(xMm), mmToWorld(yMm), 0]}
      raycast={() => null}
    >
      <meshStandardMaterial
        color={valid ? '#22C55E' : '#EF4444'}
        transparent
        opacity={0.58}
        roughness={0.35}
        depthWrite={false}
      />
    </mesh>
  );
};
