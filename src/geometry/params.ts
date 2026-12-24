import { FitTolerance, MountMode } from '../core/serializer';

/**
 * Standard marble size (16 mm) used for all track geometries.
 * Designed with generous clearance so 16 mm marbles and any smaller marbles roll smoothly.
 */
export const STANDARD_MARBLE_DIAMETER_MM = 16;

export interface GeometryParams {
  marbleD: number;
  innerW: number;
  wallT: number;
  outerW: number;
  floorT: number;
  railH: number;
  backplateT: number;
  zTrack: number;
  toleranceMm: number;
  mountMode: MountMode;
}

export const TOLERANCE_MM: Record<FitTolerance, number> = {
  tight: 0.15,
  standard: 0.25,
  loose: 0.4,
};

export function computeGeometryParams(
  _marbleDiameterMm: number,
  mountMode: MountMode,
  fitTolerance: FitTolerance
): GeometryParams {
  const marbleD = STANDARD_MARBLE_DIAMETER_MM;
  const innerW = 21.6;
  const wallT = 2.0;
  const outerW = innerW + wallT * 2;
  const floorT = 2.2;
  const railH = 9.2;
  const backplateT = mountMode === 'separate_clips' ? 6.0 : 3.2;
  const zTrack = backplateT + outerW / 2;
  const toleranceMm = TOLERANCE_MM[fitTolerance];

  return {
    marbleD,
    innerW,
    wallT,
    outerW,
    floorT,
    railH,
    backplateT,
    zTrack,
    toleranceMm,
    mountMode,
  };
}
