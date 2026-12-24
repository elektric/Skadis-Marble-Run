import type { Manifold, ManifoldToplevel, Vec2 } from 'manifold-3d';
import { BOARD_THICKNESS_MM, SLOT_WIDTH_MM } from '../core/skadisGrid';
import { OffsetMm } from '../core/catalog';
import { GeometryParams } from './params';

/**
 * Generates a smooth 2D rounded-rectangle / stadium (pill) polygon centered at (0, 0).
 */
export function makeRoundedRectPoints(
  width: number,
  height: number,
  radius: number,
  cornerSegs = 6
): Vec2[] {
  const hw = width / 2;
  const hh = height / 2;
  const r = Math.min(radius, hw - 0.05, hh - 0.05);
  const pts: Vec2[] = [];

  const corners: Array<[number, number, number, number]> = [
    [hw - r, hh - r, 0, Math.PI / 2],
    [-hw + r, hh - r, Math.PI / 2, Math.PI],
    [-hw + r, -hh + r, Math.PI, (3 * Math.PI) / 2],
    [hw - r, -hh + r, (3 * Math.PI) / 2, Math.PI * 2],
  ];

  for (const [cx, cy, a0, a1] of corners) {
    for (let i = 0; i <= cornerSegs; i++) {
      const a = a0 + ((a1 - a0) * i) / cornerSegs;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  }
  return pts;
}

/**
 * Builds a sleek, minimally-sized rounded pill/stadium mounting boss at (0, 0, 0..thickness)
 * with a subtle front chamfer so connectors look refined instead of blocky squares.
 */
function buildMountingBoss(
  wasm: ManifoldToplevel,
  width: number,
  height: number,
  thickness: number
): Manifold {
  const { Manifold, CrossSection } = wasm;
  const r = Math.min(width / 2 - 0.1, height / 2 - 0.1, 4.8);
  const baseProfile = new CrossSection([makeRoundedRectPoints(width, height, r, 6)]);
  const chamfer = Math.min(0.8, thickness * 0.25);

  const mainExtrude = Manifold.extrude(
    baseProfile,
    thickness - chamfer,
    1,
    0,
    [1, 1],
    false
  );
  const topScaleX = Math.max(0.75, (width - chamfer * 2) / width);
  const topScaleY = Math.max(0.75, (height - chamfer * 2) / height);
  const bevelTop = Manifold.extrude(
    baseProfile,
    chamfer,
    1,
    0,
    [topScaleX, topScaleY],
    false
  ).translate([0, 0, thickness - chamfer]);
  baseProfile.delete();

  const boss = Manifold.union([mainExtrude, bevelTop]);
  mainExtrude.delete();
  bevelTop.delete();
  return boss;
}

/**
 * Builds a snug-fitting IKEA Skadis L-hook centered at (0, 0) on the z=0 plane,
 * extending into z < 0 to lock into a 5x15mm vertical slot (y in [-7.5, +7.5]) on a 5mm board.
 * Uses a tight 0.30 mm rear taper (4.95 mm tip -> 4.65 mm root at standard tol) and a long
 * 6.8 mm rear drop (10.45 mm total vertical span << 15 mm slot) to pull the track firmly flush
 * against the pegboard with zero pull-away.
 */
export function buildIntegratedHook(wasm: ManifoldToplevel, params: GeometryParams): Manifold {
  const { Manifold, CrossSection } = wasm;
  const tol = params.toleranceMm;
  const dt = tol - 0.25; // 0 at standard, -0.10 at tight, +0.15 at loose
  const hookW = Math.min(4.8, Math.max(4.1, SLOT_WIDTH_MM - 0.15 - tol)); // 4.60 mm at standard (snug in 5.0 mm slot)
  const zBackRoot = -(BOARD_THICKNESS_MM - 0.35 + dt * 0.5); // -4.65 mm at standard (clamps board tightly)
  const zBackTip = -(BOARD_THICKNESS_MM - 0.05 + Math.max(0, dt) * 0.6); // -4.95 mm smooth entry tip
  const tabThickness = 2.6;
  const zRear = zBackTip - tabThickness;
  const yTop = -1.55;
  const yNeckBot = -5.2; // 3.65 mm strong vertical neck resting cleanly at bottom of 15 mm slot
  const yTabBot = -12.0; // long 6.8 mm rear drop (total height 10.45 mm << 15 mm slot) for strong grip

  // Profile in YZ plane (2D X = 3D Z, 2D Y = 3D Y), CCW winding.
  // Extends +1.4 mm into +Z to fuse solidly into the mounting boss.
  const profile = new CrossSection([
    [
      [1.4, yNeckBot],
      [1.4, yTop],
      [zRear + 1.0, yTop],
      [zRear, yTop - 1.0],
      [zRear, yTabBot + 1.0],
      [zRear + 1.0, yTabBot],
      [zBackTip + 0.3, yTabBot],
      [zBackTip, yTabBot + 0.4],
      [zBackRoot, yNeckBot],
    ],
  ]);

  // Extrude along Z by hookW centered, then rotate Y by -90°: (x2d, y2d, zExt) -> (-zExt, y2d, x2d)
  const solid = Manifold.extrude(profile, hookW, 1, 0, [1, 1], true).rotate([0, -90, 0]);
  profile.delete();
  return solid;
}

/**
 * Builds the recessed open-bottom L-keyhole slot cutter subtracted from each mounting boss in
 * Separate Z-Clip mode.
 *
 * The socket uses crisp nominal dimensions (4.88 mm wide, 2.35 mm internal pocket depth behind
 * the 2.0 mm retaining bridge) while fitTolerance tunes the Z-Clip itself — so you can fine-tune
 * fit by reprinting only the small Z-Clips without reprinting track pieces!
 */
export function buildClipSocketCutter(wasm: ManifoldToplevel, _params: GeometryParams): Manifold {
  const { Manifold, CrossSection } = wasm;
  const slotW = 4.88; // snug sliding width for 4.60 mm standard (4.70 tight / 4.45 loose) Z-Clip
  const zBridge = 2.0; // solid 2.0 mm retaining bridge on Z = 0 face
  const zPocketBack = 4.35; // 2.35 mm deep locking pocket (leaves 1.65 mm solid front wall in 6.0 mm boss)

  // Profile in YZ plane (2D X = 3D Z, 2D Y = 3D Y), CCW winding:
  // Open-bottom entry mouth at y = [-9.6, -1.4], internal locking pocket up to y = +2.8 behind bridge.
  const profile = new CrossSection([
    [
      [-0.5, -9.6],
      [zPocketBack, -9.6],
      [zPocketBack, 2.8],
      [zBridge, 2.8],
      [zBridge, -1.4],
      [-0.5, -1.4],
    ],
  ]);

  // Rotate Y by -90° maps 2D X -> 3D +Z (strictly INTO the boss!) and 2D Y -> 3D Y!
  const cutter = Manifold.extrude(profile, slotW, 1, 0, [1, 1], true).rotate([0, -90, 0]);
  profile.delete();
  return cutter;
}

/**
 * Builds the Universal Flat-Printed Skadis Z-Clip in its MOUNTED orientation
 * (centered at (0,0,0), front upward tapered hook seated snugly inside the track boss at z > 0,
 * rear compact downward Skadis L-hook hugging the 5 mm pegboard at z < 0).
 *
 * Uniform flat side-print thickness (4.60 mm standard / 4.70 mm tight / 4.45 mm loose) with
 * gentle anti-rattle tapers on BOTH hooks so there is zero play in the track or the pegboard.
 */
export function buildMountedSkadisClip(wasm: ManifoldToplevel, params: GeometryParams): Manifold {
  const { Manifold, CrossSection } = wasm;
  const tol = params.toleranceMm;
  const dt = tol - 0.25; // 0 at standard, -0.10 at tight, +0.15 at loose
  const clipW = Math.min(4.8, Math.max(4.2, SLOT_WIDTH_MM - 0.15 - tol)); // 4.60 mm standard (23 x 0.20mm layers)

  // Rear Skadis L-hook (z < 0): tighter neck (4.65 mm root -> 4.95 mm tip) pulls the track flush
  // against the pegboard, and a longer 6.8 mm drop (10.45 mm total height) maximizes rear grip!
  const zBoardBackRoot = -(BOARD_THICKNESS_MM - 0.35 + dt * 0.5); // -4.65 mm at standard (eliminates pull-away)
  const zBoardBackTip = -(BOARD_THICKNESS_MM - 0.05 + Math.max(0, dt) * 0.6); // -4.95 mm smooth entry tip
  const zRearOuter = zBoardBackTip - 2.6; // rigid 2.6 mm rear spine (-7.55 mm total rear protrusion)
  const yNeckBot = -5.2;
  const yNeckTop = -1.55 - Math.max(0, dt) * 0.5; // crisp 0.15 mm clearance below -1.4 mm bridge lip
  const yRearDrop = -12.0; // long 6.8 mm drop below neck (10.45 mm total rear height << 15 mm slot)

  // Front Track-Locking Tapered Hook (z > 0): easy lead-in at tip, wedges snugly at full seat!
  const zTrackNeck = 2.08 + dt * 0.4; // 2.08 mm at standard (0.08 mm behind 2.0 mm retaining bridge)
  const zTrackTipTop = 4.05 - dt * 0.5; // 4.05 mm at tip (0.30 mm easy insertion lead-in in 4.35 mm pocket)
  const zTrackTipBot = 4.26 - dt * 0.6; // 4.26 mm at root (0.09 mm snug anti-rattle lock at full seat!)
  const yFrontTop = 2.45; // locks 3.85 mm behind bridge (0.35 mm headroom below y = +2.8 pocket ceiling)

  // Single continuous CCW 2D Z-hook profile in YZ plane (2D X = 3D Z, 2D Y = 3D Y)
  const profile = new CrossSection([
    [
      // Start at bottom of front upward wedge hook -> go CCW
      [zTrackTipBot - 0.5, yNeckBot],
      [zTrackTipBot, yNeckBot + 0.5],
      [zTrackTipBot, yNeckTop],
      [zTrackTipTop, yFrontTop - 0.7],
      [zTrackTipTop - 0.7, yFrontTop],
      [zTrackNeck + 0.35, yFrontTop],
      [zTrackNeck, yFrontTop - 0.4],
      [zTrackNeck, yNeckTop],
      // Top edge across z = 0 to compact rear Skadis L-hook
      [zRearOuter + 1.0, yNeckTop],
      [zRearOuter, yNeckTop - 1.0],
      // Rear Skadis hook outer edge going down
      [zRearOuter, yRearDrop + 1.0],
      [zRearOuter + 1.0, yRearDrop],
      [zBoardBackTip + 0.3, yRearDrop],
      [zBoardBackTip, yRearDrop + 0.4],
      // Tapered inner face hugs the back of the 5 mm pegboard as the clip seats down
      [zBoardBackRoot, yNeckBot],
    ],
  ]);

  // Rotate Y by -90°: (x2d, y2d, zExt) -> (-zExt, y2d, x2d) => 2D X maps to 3D +Z!
  const mounted = Manifold.extrude(profile, clipW, 1, 0, [1, 1], true).rotate([0, -90, 0]);
  profile.delete();
  return mounted;
}

/**
 * Builds the standalone Universal Skadis Z-Clip oriented 100% FLAT ON ITS SIDE
 * (Z in [0, 4.60 mm] at standard tolerance) for support-free, maximum-strength 3D printing.
 */
export function buildStandaloneSkadisClip(wasm: ManifoldToplevel, params: GeometryParams): Manifold {
  const mounted = buildMountedSkadisClip(wasm, params);

  // Rotate +90° around Y so the uniform 4.4 mm X-thickness lies flat along Z (0..4.4 mm)!
  const printOriented = mounted.rotate([0, 90, 0]);
  mounted.delete();

  const bb = printOriented.boundingBox();
  const grounded = printOriented.translate([
    -(bb.min[0] + bb.max[0]) / 2,
    -(bb.min[1] + bb.max[1]) / 2,
    -bb.min[2],
  ]);
  printOriented.delete();
  return grounded;
}

/**
 * Applies sleek, minimally-sized rounded mounting bosses and either integrated Skadis hooks
 * or recessed Z-clip keyhole sockets at every specified hook offset.
 */
export function attachSkadisMounting(
  wasm: ManifoldToplevel,
  body: Manifold,
  hookOffsets: OffsetMm[],
  params: GeometryParams,
  includeHooks = true
): Manifold {
  const { Manifold } = wasm;

  const padW = params.mountMode === 'separate_clips' ? 12.0 : 9.4;
  const padH = params.mountMode === 'separate_clips' ? 18.0 : 15.0;
  const bossTemplate = buildMountingBoss(wasm, padW, padH, params.backplateT);

  const pads = hookOffsets.map((h) => bossTemplate.translate([h.dxMm, h.dyMm, 0]));
  bossTemplate.delete();

  const withPads = Manifold.union([body, ...pads]);
  for (const p of pads) p.delete();

  if (!includeHooks) {
    return withPads;
  }

  if (params.mountMode === 'integrated_hooks') {
    const hookTemplate = buildIntegratedHook(wasm, params);
    const hooks = hookOffsets.map((h) => hookTemplate.translate([h.dxMm, h.dyMm, 0]));
    hookTemplate.delete();
    const res = Manifold.union([withPads, ...hooks]);
    withPads.delete();
    for (const h of hooks) h.delete();
    return res;
  } else {
    const cutterTemplate = buildClipSocketCutter(wasm, params);
    const cutters = hookOffsets.map((h) => cutterTemplate.translate([h.dxMm, h.dyMm, 0]));
    cutterTemplate.delete();
    const cutUnion = Manifold.union(cutters);
    for (const c of cutters) c.delete();
    const res = withPads.subtract(cutUnion);
    withPads.delete();
    cutUnion.delete();
    return res;
  }
}
