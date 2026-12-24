import { mmToWorld, worldToMm } from './skadisGrid';
import { PlacedPiece } from './validation';

export const PHYSICS_GRAVITY_Y = -280;
export const PHYSICS_TIME_STEP = 1 / 120;
export const MARBLE_COLLIDER_RADIUS_SCALE = 0.9;
export const MARBLE_FRICTION = 0.015;
export const MARBLE_RESTITUTION = 0.12;
export const MARBLE_LINEAR_DAMPING = 0.01;
export const MARBLE_ANGULAR_DAMPING = 0.01;
export const TRACK_FRICTION = 0.02;
export const TRACK_RESTITUTION = 0.1;
export const BURST_SPAWN_INTERVAL_MS = 950;

export interface RigidBodyLike {
  translation: () => { x: number; y: number; z: number };
  linvel: () => { x: number; y: number; z: number };
  setLinvel: (v: { x: number; y: number; z: number }, wakeUp: boolean) => void;
  wakeUp: () => void;
}

export interface MarbleStepContext {
  preferredSplitDir: 1 | -1;
  stuckSeconds: number;
  nudgeCount: number;
  lastMoveDirX: 1 | -1;
  splitSteeredIds: Set<string>;
  state: 'active' | 'finished' | 'stuck' | 'derailed';
}

export function createMarbleStepContext(preferredSplitDir: 1 | -1): MarbleStepContext {
  return {
    preferredSplitDir,
    stuckSeconds: 0,
    nudgeCount: 0,
    lastMoveDirX: preferredSplitDir,
    splitSteeredIds: new Set(),
    state: 'active',
  };
}

export function computeMarbleSpawnPos(
  emitter: PlacedPiece,
  zTrackMm: number,
  jitterXMm = 0
): [number, number, number] {
  const sx = emitter.mirrored ? -1 : 1;
  const offsetX = emitter.type === 'start_funnel' ? 12 * sx : 0;
  const offsetY = emitter.type === 'start_funnel' ? 28 : 26;
  return [
    mmToWorld(emitter.xMm + offsetX + jitterXMm),
    mmToWorld(emitter.yMm + offsetY),
    mmToWorld(zTrackMm),
  ];
}

export interface MarbleStepResult {
  event: 'none' | 'finished' | 'stuck' | 'derailed';
  xMm: number;
  yMm: number;
}

/**
 * Shared per-frame physics assist and finish/stuck/derail detection used by both
 * the live 3D simulation and automated Rapier3D verification tests.
 */
export function stepMarblePhysics(
  body: RigidBodyLike,
  ctx: MarbleStepContext,
  delta: number,
  finishTrays: PlacedPiece[],
  splitters: PlacedPiece[],
  minBoardYWorld: number,
  zTrackMm: number
): MarbleStepResult {
  const t = body.translation();
  const v = body.linvel();
  const xMm = worldToMm(t.x);
  const yMm = worldToMm(t.y);
  const zMm = worldToMm(t.z);

  if (ctx.state !== 'active') {
    return { event: 'none', xMm, yMm };
  }

  if (Math.abs(v.x) > 1.5) {
    ctx.lastMoveDirX = v.x > 0 ? 1 : -1;
  }

  // 1. Check if inside any finish tray
  for (const tray of finishTrays) {
    const minX = tray.mirrored ? tray.xMm - 145 : tray.xMm - 15;
    const maxX = tray.mirrored ? tray.xMm + 15 : tray.xMm + 145;
    if (xMm >= minX && xMm <= maxX && yMm >= tray.yMm - 42 && yMm <= tray.yMm + 35) {
      ctx.state = 'finished';
      return { event: 'finished', xMm, yMm };
    }
  }

  // 1.5 Soft terminal speed cap prevents fast vertical drops from tunneling into thin 2 mm trimesh walls
  const curSpeed = Math.hypot(v.x, v.y, v.z);
  const MAX_MARBLE_SPEED = 36;
  if (curSpeed > MAX_MARBLE_SPEED) {
    const scale = MAX_MARBLE_SPEED / curSpeed;
    body.setLinvel({ x: v.x * scale, y: v.y * scale, z: v.z * scale }, true);
  }

  // 2. Y-Splitter two-stage natural flow assist:
  //    - Upper open chamber (y in [-14.5, -5.5]): gently steer toward preferredSplitDir BEFORE touching the peak
  //      so marbles cleanly alternate left/right without colliding head-on with the apex.
  //    - Peak/branch zone (y in [-38, -14.5]): ONLY assist if the marble actually slows down (< 4.5)
  //      so we never fight Rapier's contact resolution, committing down whichever side of the ridge it's on.
  for (const sp of splitters) {
    const relX = xMm - sp.xMm;
    const relY = yMm - sp.yMm;
    if (Math.abs(relX) < 18 && relY <= -6.0 && relY >= -38) {
      const zCenterVel = Math.max(-2.5, Math.min(2.5, (zTrackMm - zMm) * 0.9));

      if (relY > -16.5) {
        // Proportional gentle steering in the open chamber above the peak so marbles
        // smoothly alternate left/right without ever slamming into side walls.
        const targetRelX = ctx.preferredSplitDir * 4.8;
        const desiredVx = Math.max(-6.2, Math.min(6.2, (targetRelX - relX) * 1.35));
        if (!ctx.splitSteeredIds.has(sp.id) || Math.abs(v.x - desiredVx) > 2.5) {
          ctx.splitSteeredIds.add(sp.id);
          body.wakeUp();
          body.setLinvel(
            {
              x: desiredVx,
              y: Math.max(-18, Math.min(v.y, -5.0)),
              z: zCenterVel,
            },
            true
          );
        }
      } else {
        // At or below peak height: commit down whichever side of the ridge the marble is on
        const commitDir: 1 | -1 =
          Math.abs(relX) > 1.0 ? (relX > 0 ? 1 : -1) : ctx.preferredSplitDir;
        if (Math.hypot(v.x, v.y) < 5.0 || v.x * commitDir < 2.5) {
          body.wakeUp();
          body.setLinvel(
            {
              x: commitDir * Math.max(6.2, Math.abs(v.x)),
              y: Math.max(-22, Math.min(v.y, -5.0)),
              z: zCenterVel,
            },
            true
          );
        }
      }
    }
  }

  // 3. Check derailed (fell far below board or off the front)
  if (t.y < minBoardYWorld - mmToWorld(90) || t.z > mmToWorld(140) || t.z < -mmToWorld(60)) {
    ctx.state = 'derailed';
    return { event: 'derailed', xMm, yMm };
  }

  // 4. Forgiving anti-snag settle (follows lastMoveDirX instead of alternating jiggle)
  const speed = Math.hypot(v.x, v.y, v.z);
  if (speed < 1.4) {
    ctx.stuckSeconds += delta;
    if (ctx.stuckSeconds > 0.35 && ctx.nudgeCount < 5) {
      ctx.nudgeCount += 1;
      ctx.stuckSeconds = 0;
      const dirSign = ctx.nudgeCount <= 3 ? ctx.lastMoveDirX : -ctx.lastMoveDirX;
      body.wakeUp();
      body.setLinvel(
        {
          x: v.x + dirSign * 2.4,
          y: Math.min(v.y, -2.5),
          z: Math.max(-2.0, Math.min(2.0, (zTrackMm - zMm) * 0.5)),
        },
        true
      );
    } else if (ctx.stuckSeconds > 2.4 && ctx.nudgeCount >= 5) {
      ctx.state = 'stuck';
      return { event: 'stuck', xMm, yMm };
    }
  } else {
    ctx.stuckSeconds = 0;
    if (speed > 4.0) ctx.nudgeCount = 0;
  }

  return { event: 'none', xMm, yMm };
}
