import type { Manifold, ManifoldToplevel, Vec3 } from 'manifold-3d';
import { getTransformedHookOffsets, PIECE_CATALOG, PieceType } from '../core/catalog';
import { attachSkadisMounting } from './hooks';
import { GeometryParams } from './params';

/**
 * Standard extra inner width (mm) used uniformly across all vertical-drop collars/tubes
 * so drop_out_elbow, vertical_drop, drop_in_elbow, and y_splitter mate 100% flush.
 */
const VERTICAL_PORT_EXTRA_W = 2.0;

/**
 * Small clearance inset (mm) applied at every inlet/outlet port plane so adjacent
 * pieces have a realistic 0.5 mm 3D-print seam and ZERO coplanar z-fighting/flickering.
 */
const PORT_GAP_MM = 0.25;

interface PathStation {
  x: number;
  y: number;
  railH?: number;
  extraInnerW?: number;
  /** Optional Z lift (mm) of the rear outer wall above Z=0 (e.g. 45° relief at outlet ports to clear the next piece's mounting boss). */
  rearLift?: number;
}

/**
 * No-op pass-through: because all mounting brackets sit on the top side inset away from
 * port endpoints, outlet ends no longer need rear boss relief and stay 100% flat on Z = 0
 * with zero floating overhangs during 3D printing!
 */
function applyOutletBossRelief(
  stations: PathStation[],
  _params: GeometryParams
): PathStation[] {
  return stations;
}

/**
 * Evaluates a cubic Bezier curve in 2D into `segments + 1` smooth stations.
 */
function sampleCubicBezier(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  segments: number,
  railHFn?: (t: number) => number
): PathStation[] {
  const out: PathStation[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const u = 1 - t;
    const x =
      u * u * u * p0[0] +
      3 * u * u * t * p1[0] +
      3 * u * t * t * p2[0] +
      t * t * t * p3[0];
    const y =
      u * u * u * p0[1] +
      3 * u * u * t * p1[1] +
      3 * u * t * t * p2[1] +
      t * t * t * p3[1];
    out.push(railHFn ? { x, y, railH: railHFn(t) } : { x, y });
  }
  return out;
}

/**
 * Computes paired outer/inner cross-section vertices (K = 8 pairs) for a sleek,
 * 100% support-free 44° V-channel profile in local (u = Z offset from zTrack, v = normal offset):
 * - Rear outer wall sits flush on Z = 0 (build plate) with zero air gap.
 * - Both the inner and outer front walls rise at <= 44° as Z increases, completely eliminating
 *   horizontal top-wall overhangs when printed flat on the build plate!
 */
function computeRoundedChannelPairs(
  params: GeometryParams,
  railH: number,
  extraInnerW = 0,
  rearLift = 0
): { outer: Array<[number, number]>; inner: Array<[number, number]> } {
  const hwOut = (params.outerW + extraInnerW) / 2;
  const hwIn = (params.innerW + extraInnerW) / 2;
  const fT = params.floorT;

  // Rear outer face sits flush on the build plate (z = 0 => u = -params.zTrack),
  // lifted by `rearLift` at outlet port reliefs to clear the adjacent piece's mounting boss.
  const uRearBed = Math.min(-hwOut + 0.15, -params.zTrack + rearLift);

  // Narrow flat bottom cradle at v = 0; front & rear inner walls flare outward at <= 44°
  // so every layer on the front wall is 100% self-supporting when printed flat on Z = 0!
  const halfFlatIn = Math.max(1.4, 1.6 + extraInnerW * 0.2);
  // Keep front wall angle <= 44° (du / dv >= 1.04) even when railH is taller on banked turns
  const vSlope = Math.max(4.0, railH);
  const uFrontInTop = Math.max(hwIn, halfFlatIn + vSlope * 1.04);
  const uFrontOutTop = uFrontInTop + params.wallT;
  const uRearInTop = -hwIn;

  // Outer front bottom starts at u = halfFlatIn + wallT * 0.7 and climbs parallel at <= 44°
  const uFrontOutBot = halfFlatIn + params.wallT * 0.7;
  const vFrontOutMid = Math.min(railH - 0.8, (uFrontOutTop - uFrontOutBot) * 0.94 - fT);

  const outer: Array<[number, number]> = [
    [uRearBed, railH],
    [uRearBed, (railH - fT) * 0.4],
    [uRearBed, -fT],
    [0, -fT],
    [uFrontOutBot, -fT],
    [(uFrontOutBot + uFrontOutTop) * 0.5, (vFrontOutMid - fT) * 0.5],
    [uFrontOutTop, Math.max(-fT + 1.0, vFrontOutMid)],
    [uFrontOutTop, railH],
  ];

  const inner: Array<[number, number]> = [
    [uRearInTop, railH],
    [(uRearInTop - halfFlatIn) * 0.5, railH * 0.5],
    [-halfFlatIn, 0],
    [0, 0],
    [halfFlatIn, 0],
    [(halfFlatIn + uFrontInTop) * 0.35, railH * 0.35],
    [(halfFlatIn + uFrontInTop) * 0.7, railH * 0.7],
    [uFrontInTop, railH],
  ];

  return { outer, inner };
}

/**
 * Sweeps the smooth rounded U-channel profile along any 2D path in the XY plane,
 * producing a guaranteed-watertight, smooth-flowing Manifold solid with zero seams.
 *
 * `normalSign = +1` places the channel opening along left-normal (-ty, tx).
 * `normalSign = -1` places the channel opening along right-normal (ty, -tx).
 */
function sweepChannelAlongPath(
  wasm: ManifoldToplevel,
  stations: PathStation[],
  params: GeometryParams,
  normalSign: 1 | -1 = 1
): Manifold {
  const M = stations.length;
  const K = 8;
  const ringLen = K * 2;

  const verts: number[] = [];
  const tris: number[] = [];

  const pushTri = (a: number, b: number, c: number) => {
    if (normalSign === 1) {
      tris.push(a, b, c);
    } else {
      tris.push(a, c, b);
    }
  };

  for (let i = 0; i < M; i++) {
    const cur = stations[i];
    let tx = 0;
    let ty = 0;
    if (i === 0) {
      tx = stations[1].x - cur.x;
      ty = stations[1].y - cur.y;
    } else if (i === M - 1) {
      tx = cur.x - stations[M - 2].x;
      ty = cur.y - stations[M - 2].y;
    } else {
      const dx1 = cur.x - stations[i - 1].x;
      const dy1 = cur.y - stations[i - 1].y;
      const l1 = Math.hypot(dx1, dy1) || 1;
      const dx2 = stations[i + 1].x - cur.x;
      const dy2 = stations[i + 1].y - cur.y;
      const l2 = Math.hypot(dx2, dy2) || 1;
      tx = dx1 / l1 + dx2 / l2;
      ty = dy1 / l1 + dy2 / l2;
    }
    const tLen = Math.hypot(tx, ty) || 1;
    tx /= tLen;
    ty /= tLen;

    const nx = -ty * normalSign;
    const ny = tx * normalSign;

    const rH = cur.railH ?? params.railH;
    const { outer, inner } = computeRoundedChannelPairs(
      params,
      rH,
      cur.extraInnerW ?? 0,
      cur.rearLift ?? 0
    );

    // Ring layout: [outer[0..K-1], inner[K-1..0]]
    for (let k = 0; k < K; k++) {
      const [u, v] = outer[k];
      verts.push(cur.x + v * nx, cur.y + v * ny, params.zTrack + u);
    }
    for (let k = K - 1; k >= 0; k--) {
      const [u, v] = inner[k];
      verts.push(cur.x + v * nx, cur.y + v * ny, params.zTrack + u);
    }
  }

  // Side quads connecting station i to station i+1
  for (let i = 0; i < M - 1; i++) {
    const row0 = i * ringLen;
    const row1 = (i + 1) * ringLen;
    for (let j = 0; j < ringLen; j++) {
      const jNext = (j + 1) % ringLen;
      const a0 = row0 + j;
      const b0 = row0 + jNext;
      const a1 = row1 + j;
      const b1 = row1 + jNext;
      pushTri(a0, a1, b1);
      pushTri(a0, b1, b0);
    }
  }

  // Start cap (i = 0)
  for (let k = 0; k < K - 1; k++) {
    const o0 = k;
    const o1 = k + 1;
    const in1 = ringLen - 1 - (k + 1);
    const in0 = ringLen - 1 - k;
    pushTri(o0, o1, in1);
    pushTri(o0, in1, in0);
  }

  // End cap (i = M - 1)
  const last = (M - 1) * ringLen;
  for (let k = 0; k < K - 1; k++) {
    const o0 = last + k;
    const o1 = last + k + 1;
    const in1 = last + ringLen - 1 - (k + 1);
    const in0 = last + ringLen - 1 - k;
    pushTri(o0, in0, in1);
    pushTri(o0, in1, o1);
  }

  const mesh = new wasm.Mesh({
    numProp: 3,
    vertProperties: new Float32Array(verts),
    triVerts: new Uint32Array(tris),
  });
  const solid = new wasm.Manifold(mesh);
  return solid;
}

/**
 * Helper to create a sleek, rounded U-channel straight segment between (x0, y0) and (x1, y1),
 * optionally inset from the endpoints so connected pieces never z-fight.
 */
function buildChannelSegment(
  wasm: ManifoldToplevel,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  params: GeometryParams,
  startInset = PORT_GAP_MM,
  endInset = PORT_GAP_MM
): Manifold {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;

  const sx = x0 + ux * startInset;
  const sy = y0 + uy * startInset;
  const ex = x1 - ux * endInset;
  const ey = y1 - uy * endInset;

  return sweepChannelAlongPath(
    wasm,
    applyOutletBossRelief(
      [
        { x: sx, y: sy },
        { x: ex, y: ey },
      ],
      params
    ),
    params,
    1
  );
}

/**
 * Builds a slim, rounded-end structural rib flush on the backplate plane (z = 0..backplateT)
 * connecting two Skadis hook bosses so multi-tier pieces print as one rigid, support-free unit.
 */
function buildBackplateRib(
  wasm: ManifoldToplevel,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  params: GeometryParams,
  width = 5.6
): Manifold {
  const { Manifold } = wasm;
  const r = width / 2;
  const n0 = Manifold.cylinder(params.backplateT, r, r, 14, false).translate([x0, y0, 0]);
  const n1 = Manifold.cylinder(params.backplateT, r, r, 14, false).translate([x1, y1, 0]);
  const rib = Manifold.hull([n0, n1]);
  n0.delete();
  n1.delete();
  return rib;
}

/**
 * Builds a sleek, minimal tapered structural strut connecting a Skadis hook boss at (hx, hy)
 * directly to the rear outer wall of the track at (tx, ty) using Manifold.hull.
 * Minimizes filament usage and avoids blocky rectangular backplates.
 */
function buildTaperedStrut(
  wasm: ManifoldToplevel,
  hx: number,
  hy: number,
  tx: number,
  ty: number,
  params: GeometryParams,
  radius = 3.4
): Manifold {
  const { Manifold } = wasm;
  // Stay strictly behind the widest possible inner bore (vertical tubes have +VERTICAL_PORT_EXTRA_W)
  // AND start BOTH ends flush at Z = 0 so the strut prints 100% flat on the build plate with zero overhangs!
  const zBackWall = Math.min(
    params.backplateT,
    params.zTrack - (params.innerW + VERTICAL_PORT_EXTRA_W) / 2 - 0.5
  );
  const strutH = Math.max(2.4, zBackWall);
  const rearNode = Manifold.cylinder(strutH, radius, radius, 16, false).translate([
    hx,
    hy,
    0,
  ]);
  const frontNode = Manifold.cylinder(
    strutH,
    radius * 0.88,
    radius * 0.88,
    16,
    false
  ).translate([tx, ty, 0]);

  const strut = Manifold.hull([rearNode, frontNode]);
  rearNode.delete();
  frontNode.delete();
  return strut;
}

/**
 * Builds a sleek, support-free front-slotted vertical tube segment centered at (cx, zTrack).
 * The rear outer wall extends flush to Z = 0 (build plate) and the front viewing slot
 * uses a 45° chamfered arch so it prints cleanly flat on the bed OR upright with zero supports.
 */
function buildRoundedVerticalTube(
  wasm: ManifoldToplevel,
  cx: number,
  yTop: number,
  yBot: number,
  params: GeometryParams
): Manifold {
  const { Manifold, CrossSection } = wasm;
  const rIn = params.innerW / 2;
  const rOut = params.outerW / 2;
  const h = yTop - yBot;
  const yBed = -params.zTrack; // 2D Y maps to 3D Z offset from zTrack -> yBed sits flush at Z = 0!
  const slotHalfX = rIn * 0.5;
  const frontY = rOut * 0.86;
  const innerFrontY = rIn * 0.86;
  const chIn = rIn * 0.32;

  // 2D cross-section in (X, Z_rel): flat rear base at yBed (Z=0), 45° chamfered side-to-front arch,
  // and 45° octagonal inner bore so overhangs never exceed 45° in any print orientation.
  const pts: Array<[number, number]> = [
    [-slotHalfX, frontY],
    [-rOut, frontY - (rOut - slotHalfX)],
    [-rOut, yBed],
    [rOut, yBed],
    [rOut, frontY - (rOut - slotHalfX)],
    [slotHalfX, frontY],
    [slotHalfX, innerFrontY],
    [rIn, innerFrontY - (rIn - slotHalfX)],
    [rIn, -rIn + chIn],
    [rIn - chIn, -rIn],
    [-rIn + chIn, -rIn],
    [-rIn, -rIn + chIn],
    [-rIn, innerFrontY - (rIn - slotHalfX)],
    [-slotHalfX, innerFrontY],
  ];

  const profile = new CrossSection([pts]);
  // Extrude along +Z by h, rotate +90 around X so +Z -> -Y and 2D +Y -> +Z (front viewing slot!)
  const tube = Manifold.extrude(profile, h, 1, 0, [1, 1], false)
    .rotate([90, 0, 0])
    .translate([cx, yTop, params.zTrack]);
  profile.delete();
  return tube;
}

/**
 * Builds an exact-matching octagonal bore cutter (including the front viewing slot)
 * for buildRoundedVerticalTube so boolean clearing leaves ZERO internal ledges or slivers.
 */
function buildVerticalBoreCutter(
  wasm: ManifoldToplevel,
  cx: number,
  yTop: number,
  yBot: number,
  params: GeometryParams
): Manifold {
  const { Manifold, CrossSection } = wasm;
  const rIn = params.innerW / 2;
  const rOut = params.outerW / 2;
  const h = yTop - yBot;
  const slotHalfX = rIn * 0.5;
  const frontY = rOut * 0.86 + 3.0;
  const innerFrontY = rIn * 0.86;
  const chIn = rIn * 0.32;

  // CCW polygon matching the exact inner bore of buildRoundedVerticalTube + open front viewing slot
  const pts: Array<[number, number]> = [
    [-slotHalfX, frontY],
    [-slotHalfX, innerFrontY],
    [-rIn, innerFrontY - (rIn - slotHalfX)],
    [-rIn, -rIn + chIn],
    [-rIn + chIn, -rIn],
    [rIn - chIn, -rIn],
    [rIn, -rIn + chIn],
    [rIn, innerFrontY - (rIn - slotHalfX)],
    [slotHalfX, innerFrontY],
    [slotHalfX, frontY],
  ];

  const profile = new CrossSection([pts]);
  const cutter = Manifold.extrude(profile, h, 1, 0, [1, 1], false)
    .rotate([90, 0, 0])
    .translate([cx, yTop, params.zTrack]);
  profile.delete();
  return cutter;
}

/**
 * Builds a straight sloped rail from (0, 0) to (endX, endY) with minimal tapered hook struts.
 */
function buildStraightTrack(
  wasm: ManifoldToplevel,
  type: PieceType,
  endX: number,
  endY: number,
  params: GeometryParams,
  hookOffsets?: Array<{ dxMm: number; dyMm: number }>
): Manifold {
  const { Manifold } = wasm;
  const channel = buildChannelSegment(wasm, 0, 0, endX, endY, params);
  const hooks = hookOffsets ?? PIECE_CATALOG[type].hookOffsets;

  const dx = endX;
  const dy = endY;
  const lenSq = dx * dx + dy * dy || 1;

  const struts = hooks.map((h) => {
    // Project hook onto track centerline (clamped away from port ends by 8mm)
    const tRaw = (h.dxMm * dx + h.dyMm * dy) / lenSq;
    const margin = 8 / Math.sqrt(lenSq);
    const t = Math.max(margin, Math.min(1 - margin, tRaw));
    const tx = dx * t;
    const ty = dy * t + params.railH * 0.15;
    return buildTaperedStrut(wasm, h.dxMm, h.dyMm, tx, ty, params, 3.6);
  });

  const res = Manifold.union([channel, ...struts]);
  channel.delete();
  for (const s of struts) s.delete();
  return res;
}

/**
 * Standard Start Funnel (fixed 16 mm marble spec)
 * Single continuous flared starter cradle that curves smoothly from a tall wide receiving cup
 * down a steep ~38° launch slide into the exact standard outlet at (60, -20).
 * Zero boolean rim cuts — impossible for marbles to snag or stall.
 */
function buildStartFunnel(wasm: ManifoldToplevel, params: GeometryParams): Manifold {
  const { Manifold } = wasm;

  const backCup = sampleCubicBezier(
    [-2, 26],
    [0, 14],
    [6, 5],
    [18, -3.5],
    10
  );
  const launchChute = sampleCubicBezier(
    [18, -3.5],
    [30, -12],
    [44, -16.8],
    [54, -18.8],
    10
  );
  const rawPts = [...backCup, ...launchChute.slice(1)];
  const stations: PathStation[] = rawPts.map((pt, idx) => {
    const t = idx / (rawPts.length - 1);
    const flare = Math.pow(1 - t, 1.4);
    return {
      ...pt,
      railH: params.railH + 11.0 * flare,
      extraInnerW: 5.8 * flare,
    };
  });
  stations.push({
    x: 60 - PORT_GAP_MM * 0.98,
    y: -20 + PORT_GAP_MM * 0.2,
    railH: params.railH,
    extraInnerW: 0,
  });

  const cradle = sweepChannelAlongPath(wasm, applyOutletBossRelief(stations, params), params, 1);

  // Flat Z=0 struts connecting top-side hooks (20,20) & (40,0) to the cradle back
  const strutLeft = buildTaperedStrut(wasm, 20, 20, 12, 8, params, 3.8);
  const strutRight = buildTaperedStrut(wasm, 40, 0, 40, -14, params, 3.8);

  const res = Manifold.union([cradle, strutLeft, strutRight]);
  cradle.delete();
  strutLeft.delete();
  strutRight.delete();
  return res;
}

/**
 * Standard 180° Switchback Turn (fixed 16 mm marble spec)
 * Clean curved entry ramp dropping smoothly into a wide-clearance C-curved turnaround bowl.
 */
function buildSwitchback180(wasm: ManifoldToplevel, params: GeometryParams): Manifold {
  const { Manifold } = wasm;

  // 1. Sleek curved entry ramp starting flush at standard width (extraInnerW = 0) at (0,0)
  // and flaring smoothly to +2.0 mm clearance into the drop-in opening.
  const entryRaw = sampleCubicBezier(
    [PORT_GAP_MM * 0.98, -PORT_GAP_MM * 0.2],
    [10, -2.2],
    [18, -4.0],
    [25, -6.8],
    10
  );
  const entryStations: PathStation[] = entryRaw.map((pt, i) => ({
    ...pt,
    extraInnerW: 2.0 * (i / (entryRaw.length - 1)),
  }));
  const entryRamp = sweepChannelAlongPath(wasm, entryStations, params, 1);

  // 2. Continuous C-curved turnaround scoop (+2.0 mm clearance around the bank)
  // tapering cleanly back to exact standard width (extraInnerW = 0) at outlet (0, -40).
  const bankBoost = 3.8;
  const scoopUpper = sampleCubicBezier(
    [44, 8],
    [53.5, -2],
    [54.5, -24],
    [40, -33.5],
    14,
    (t) => params.railH + bankBoost * Math.sin(Math.min(1, t + 0.15) * Math.PI * 0.85)
  ).map((pt) => ({ ...pt, extraInnerW: 2.0 }));

  const scoopLowerRaw = sampleCubicBezier(
    [40, -33.5],
    [29, -36.8],
    [14, -38.4],
    [PORT_GAP_MM * 0.98, -40 + PORT_GAP_MM * 0.2],
    10,
    (t) => params.railH + bankBoost * (1 - t) * 0.55
  );
  const scoopLower: PathStation[] = scoopLowerRaw.map((pt, i) => ({
    ...pt,
    extraInnerW: 2.0 * (1 - i / (scoopLowerRaw.length - 1)),
  }));
  const scoopStations = [...scoopUpper, ...scoopLower.slice(1)];
  const scoopAndExit = sweepChannelAlongPath(
    wasm,
    applyOutletBossRelief(scoopStations, params),
    params,
    -1
  );

  // 3. Flat Z=0 struts + slim backplate truss tying top-side hooks (20,20), (40,0), (20,-20) into one rigid unit
  const s1 = buildTaperedStrut(wasm, 20, 20, 18, -2.5, params, 3.6);
  const s2 = buildTaperedStrut(wasm, 40, 0, 46, -2, params, 3.6);
  const s3 = buildTaperedStrut(wasm, 20, -20, 18, -4.5, params, 3.4);
  const s4 = buildTaperedStrut(wasm, 20, -20, 22, -36.0, params, 3.4);
  const s5 = buildTaperedStrut(wasm, 20, -20, 48, -20, params, 3.4);
  const r1 = buildBackplateRib(wasm, 20, 20, 40, 0, params, 5.4);
  const r2 = buildBackplateRib(wasm, 40, 0, 20, -20, params, 5.4);

  const merged = Manifold.union([entryRamp, scoopAndExit, s1, s2, s3, s4, s5, r1, r2]);
  entryRamp.delete();
  scoopAndExit.delete();
  s1.delete();
  s2.delete();
  s3.delete();
  s4.delete();
  s5.delete();
  r1.delete();
  r2.delete();
  return merged;
}

/**
 * Procedural: Vertical Drop Chute (80 mm straight drop from (0,0) to (0,-80))
 * Sleek cylindrical front-slotted C-tube with generous inner clearance and minimal tapered struts.
 */
function buildVerticalDrop(wasm: ManifoldToplevel, params: GeometryParams): Manifold {
  const { Manifold } = wasm;
  const tubeParams: GeometryParams = {
    ...params,
    innerW: params.innerW + VERTICAL_PORT_EXTRA_W,
    outerW: params.outerW + VERTICAL_PORT_EXTRA_W,
  };
  const tube = buildRoundedVerticalTube(
    wasm,
    0,
    -PORT_GAP_MM,
    -80 + PORT_GAP_MM,
    tubeParams
  );
  // Flat Z=0 upper flanking struts connecting (-20,-20) & (20,-20) cleanly to the rear of the chute
  const sL = buildTaperedStrut(wasm, -20, -20, -6, -20, params, 3.6);
  const sR = buildTaperedStrut(wasm, 20, -20, 6, -20, params, 3.6);
  const res = Manifold.union([tube, sL, sR]);
  tube.delete();
  sL.delete();
  sR.delete();
  return res;
}

/**
 * Procedural: Drop-In Elbow (vertical top inlet at (0,0) -> sloped +X outlet at (60,-60))
 * Matches standard vertical drop collar at top and tapers smoothly to exact standard rail width at (60,-60).
 */
function buildDropInElbow(wasm: ManifoldToplevel, params: GeometryParams): Manifold {
  const { Manifold, CrossSection } = wasm;
  const vertParams: GeometryParams = {
    ...params,
    innerW: params.innerW + VERTICAL_PORT_EXTRA_W,
    outerW: params.outerW + VERTICAL_PORT_EXTRA_W,
  };
  const hwIn = vertParams.innerW / 2;
  const hwOut = vertParams.outerW / 2;

  // Compact top front-slotted entry collar matching vertical_drop / drop_out_elbow flush
  const entryCollar = buildRoundedVerticalTube(wasm, 0, -PORT_GAP_MM, -16, vertParams);

  // Smooth quarter-circle swept channel tapering from +VERTICAL_PORT_EXTRA_W in the bend
  // down to 0 (exact standard rail width) at the (60, -60) outlet.
  // railH ramps smoothly from 3.5 mm at the collar seam to full railH so there is no jagged lip.
  const rawCurve = sampleCubicBezier(
    [-hwIn, -14],
    [-hwIn, -41],
    [12, -52.5],
    [54, -58.8],
    18,
    (t) => {
      const rampIn = Math.min(1, t / 0.22);
      return 3.5 + (params.railH - 3.5) * rampIn;
    }
  );
  const curveStations: PathStation[] = [
    ...rawCurve.map((pt, i) => {
      const t = i / (rawCurve.length - 1);
      // Keep full +2.0 mm clearance through the bend (t <= 0.55), then taper smoothly to 0 at exit
      const extra =
        t <= 0.55 ? VERTICAL_PORT_EXTRA_W : VERTICAL_PORT_EXTRA_W * (1 - (t - 0.55) / 0.45);
      return { ...pt, extraInnerW: Math.max(0, extra) };
    }),
    {
      x: 60 - PORT_GAP_MM * 0.98,
      y: -60 + PORT_GAP_MM * 0.2,
      railH: params.railH,
      extraInnerW: 0,
    },
  ];
  const sweep = sweepChannelAlongPath(
    wasm,
    applyOutletBossRelief(curveStations, params),
    params,
    1
  );

  // Continuous sculpted Z = 0 rear wall sealing the entire elbow bend cleanly (strictly behind bore)
  const rearDepth = Math.max(params.backplateT, params.zTrack - hwIn);
  const rearSilhouette = new CrossSection([
    [
      [-hwOut, -PORT_GAP_MM],
      [-hwOut, -32],
      [-6, -46],
      [12, -54],
      [56, -60.5],
      [56, -52.5],
      [20, -42],
      [hwOut, -22],
      [hwOut, -PORT_GAP_MM],
    ],
  ]);
  const rearBody = Manifold.extrude(rearSilhouette, rearDepth, 1, 0, [1, 1], false);
  rearSilhouette.delete();

  // Flat Z=0 struts to top-side hooks (-20,-20), (20,-20), (40,-40)
  const s1 = buildTaperedStrut(wasm, -20, -20, -8, -20, params, 3.6);
  const s2 = buildTaperedStrut(wasm, 20, -20, 8, -20, params, 3.6);
  const s3 = buildTaperedStrut(wasm, 40, -40, 40, -56, params, 3.6);
  const r1 = buildBackplateRib(wasm, 20, -20, 40, -40, params, 5.4);

  const merged = Manifold.union([entryCollar, sweep, rearBody, s1, s2, s3, r1]);
  entryCollar.delete();
  sweep.delete();
  rearBody.delete();
  s1.delete();
  s2.delete();
  s3.delete();
  r1.delete();

  // Clear only the vertical entry collar bore (y = +2..-16.5) with an exact octagonal cutter
  const innerClear = buildVerticalBoreCutter(wasm, 0, 2, -16.5, vertParams);

  const res = merged.subtract(innerClear);
  merged.delete();
  innerClear.delete();
  return res;
}

/**
 * Procedural: Drop-Out Elbow (sloped +X inlet at (0,0) -> vertical drop outlet at (40,-40))
 * Single seamless, continuous 90° curved chute: the entry V-channel curves smoothly into
 * the left shaft wall, the continuous curved hood sweeps down into the right shaft wall,
 * and a flush Z=0 sculpted rear body unites the entire elbow into one clean solid piece.
 */
function buildDropOutElbow(wasm: ManifoldToplevel, params: GeometryParams): Manifold {
  const { Manifold, CrossSection } = wasm;
  const vertParams: GeometryParams = {
    ...params,
    innerW: params.innerW + VERTICAL_PORT_EXTRA_W,
    outerW: params.outerW + VERTICAL_PORT_EXTRA_W,
  };
  const hwIn = vertParams.innerW / 2;
  const leftWallX = 40 - hwIn;
  const rightWallX = 40 + hwIn;

  // 1. Continuous inner curve: starts flush at exact standard rail width at (0,0)
  // and curves smoothly 90° down into the left wall of the vertical exit shaft.
  const innerRaw = sampleCubicBezier(
    [PORT_GAP_MM * 0.98, -PORT_GAP_MM * 0.2],
    [14, -3.0],
    [leftWallX, -7.5],
    [leftWallX, -24],
    16
  );
  const innerStations: PathStation[] = innerRaw.map((pt, i) => {
    const t = i / (innerRaw.length - 1);
    return {
      ...pt,
      extraInnerW: VERTICAL_PORT_EXTRA_W * Math.min(1, t * 1.6),
      railH: params.railH * (1 - 0.55 * Math.max(0, (t - 0.2) / 0.8)),
    };
  });
  const innerCurve = sweepChannelAlongPath(wasm, innerStations, params, 1);

  // 2. Continuous outer hood curve: arches smoothly over the top of the 90° bend
  // and blends seamlessly into the right wall of the vertical exit collar.
  const hoodTopY = params.marbleD + 7.5;
  const outerStations: PathStation[] = sampleCubicBezier(
    [20, hoodTopY],
    [44, hoodTopY],
    [rightWallX + 0.8, 9],
    [rightWallX + 0.8, -24],
    16,
    () => 4.2
  );
  const outerHood = sweepChannelAlongPath(wasm, outerStations, vertParams, -1);

  // 3. Flush vertical exit collar at x = 40 matching vertical_drop / drop_in_elbow / y_splitter
  const exitTube = buildRoundedVerticalTube(
    wasm,
    40,
    -18,
    -40 + PORT_GAP_MM,
    vertParams
  );

  // 4. Sculpted continuous rear body flush on Z = 0 uniting entry, hood, shaft, and both hooks
  // (CCW 2D silhouette, strictly behind the marble bore z <= zTrack - hwIn)
  const rearDepth = Math.max(params.backplateT, params.zTrack - hwIn);
  const rearSilhouette = new CrossSection([
    [
      [2, -2.0],
      [14, -4.5],
      [leftWallX - 1.5, -12],
      [leftWallX - 1.5, -39.5],
      [rightWallX + 2.0, -39.5],
      [rightWallX + 2.0, 9],
      [45, hoodTopY + 1.5],
      [20, hoodTopY + 1.5],
      [8, 12],
      [2, 8.5],
    ],
  ]);
  const rearBody = Manifold.extrude(rearSilhouette, rearDepth, 1, 0, [1, 1], false);
  rearSilhouette.delete();

  // Flat Z=0 strut connecting top-side hook (20, 20) down into the sculpted rear hood
  const sTop = buildTaperedStrut(wasm, 20, 20, 20, 8, params, 3.8);

  const merged = Manifold.union([innerCurve, outerHood, exitTube, rearBody, sTop]);
  innerCurve.delete();
  outerHood.delete();
  exitTube.delete();
  rearBody.delete();
  sTop.delete();

  // Clear the vertical drop bore strictly below the curved top arch (y = -4..-42)
  // using an exact-matching octagonal bore cutter so ZERO internal ledges or slivers remain.
  const boreClear = buildVerticalBoreCutter(wasm, 40, -4, -42, vertParams);

  const res = merged.subtract(boreClear);
  merged.delete();
  boreClear.delete();
  return res;
}

/**
 * Procedural: S-Curve Zig-Zag Drop (0,0) -> (0,-80)
 * Wide-clearance curved ramps and smooth outer turnaround scoops (~28 mm drop openings)
 * with minimal tapered struts so 16 mm (and smaller) marbles flow cleanly through both turns.
 */
function buildZigZagDrop(wasm: ManifoldToplevel, params: GeometryParams): Manifold {
  const { Manifold } = wasm;

  // Tier 1: upper ramp starting flush at standard width (extraInnerW = 0) at (0,0)
  // and flaring smoothly to +2.0 mm clearance into the right drop-in opening.
  const tier1Raw = sampleCubicBezier(
    [PORT_GAP_MM * 0.98, -PORT_GAP_MM * 0.2],
    [9, -2.2],
    [17, -4.8],
    [24, -8.5],
    10
  );
  const tier1 = sweepChannelAlongPath(
    wasm,
    tier1Raw.map((pt, i) => ({
      ...pt,
      extraInnerW: 2.0 * (i / (tier1Raw.length - 1)),
    })),
    params,
    1
  );

  // Tier 2: smooth right turnaround scoop (apex x ≈ 52) + middle ramp flowing left to (+4, -47)
  const rightScoop = sweepChannelAlongPath(
    wasm,
    [
      ...sampleCubicBezier(
        [44, 6],
        [54, -4],
        [54, -26],
        [40, -35],
        12,
        () => params.railH + 3.0
      ),
      ...sampleCubicBezier([40, -35], [28, -39], [16, -43], [4, -47], 10).slice(1),
    ].map((pt) => ({ ...pt, extraInnerW: 2.0 })),
    params,
    -1
  );

  // Tier 3: smooth left turnaround scoop (apex x ≈ -24) + exit ramp tapering cleanly back
  // to exact standard rail width (extraInnerW = 0) at (0, -80).
  const leftCurve = sampleCubicBezier(
    [-16, -33],
    [-26, -43],
    [-26, -65],
    [-14, -75],
    12,
    () => params.railH + 3.0
  ).map((pt) => ({ ...pt, extraInnerW: 2.0 }));
  const leftExitRaw = sampleCubicBezier(
    [-14, -75],
    [-9, -78.2],
    [-4, -79.2],
    [-PORT_GAP_MM * 0.98, -80 + PORT_GAP_MM * 0.2],
    8
  );
  const leftExit: PathStation[] = leftExitRaw.map((pt, i) => ({
    ...pt,
    extraInnerW: 2.0 * (1 - i / (leftExitRaw.length - 1)),
  }));
  const leftScoop = sweepChannelAlongPath(
    wasm,
    applyOutletBossRelief([...leftCurve, ...leftExit.slice(1)], params),
    params,
    1
  );

  // Flat Z=0 struts + slim backplate ribs tying top-side hooks (20,20), (40,0), (0,-40), (40,-40) & all 3 tiers into 1 unit
  const s1 = buildTaperedStrut(wasm, 20, 20, 16, -2, params, 3.6);
  const s2 = buildTaperedStrut(wasm, 40, 0, 46, -4, params, 3.6);
  const s3 = buildTaperedStrut(wasm, 0, -40, 10, -45, params, 3.6);
  const s4 = buildTaperedStrut(wasm, 40, -40, 40, -35, params, 3.6);
  const s5 = buildTaperedStrut(wasm, 0, -40, -18, -56, params, 3.4);
  const r1 = buildBackplateRib(wasm, 20, 20, 40, 0, params, 5.6);
  const r2 = buildBackplateRib(wasm, 40, 0, 40, -40, params, 5.6);
  const r3 = buildBackplateRib(wasm, 40, -40, 0, -40, params, 5.6);
  const r4 = buildBackplateRib(wasm, 20, 20, 0, -40, params, 5.6);

  const res = Manifold.union([tier1, rightScoop, leftScoop, s1, s2, s3, s4, s5, r1, r2, r3, r4]);
  tier1.delete();
  rightScoop.delete();
  leftScoop.delete();
  s1.delete();
  s2.delete();
  s3.delete();
  s4.delete();
  s5.delete();
  r1.delete();
  r2.delete();
  r3.delete();
  r4.delete();
  return res;
}

/**
 * Standard Y-Splitter (fixed 16 mm marble spec)
 * Short wide-clearance top entry ring opening cleanly above a crisp A-frame diverter wedge
 * and two non-overlapping curved diverging U-channels — zero boolean artifacts or snags.
 */
function buildYSplitter(wasm: ManifoldToplevel, params: GeometryParams): Manifold {
  const { Manifold, CrossSection } = wasm;
  const splitParams: GeometryParams = {
    ...params,
    innerW: params.innerW + VERTICAL_PORT_EXTRA_W,
    outerW: params.outerW + VERTICAL_PORT_EXTRA_W,
  };

  // Short top entry alignment ring (y = 0..-4.0) matching vertical_drop / drop_out_elbow flush
  const collar = buildRoundedVerticalTube(wasm, 0, -PORT_GAP_MM, -4.0, splitParams);

  // Right branch starts cleanly at (8, -33) — flush with the bottom of the diverter slope —
  // and sweeps smoothly to exact standard rail width at (60, -60).
  const rightRaw = sampleCubicBezier(
    [8, -33],
    [22, -42],
    [40, -52],
    [54, -58.8],
    14,
    (t) => params.railH * (0.82 + 0.18 * t)
  );
  const rightStations: PathStation[] = [
    ...rightRaw.map((pt, i) => {
      const t = i / (rightRaw.length - 1);
      const extra =
        t <= 0.5 ? VERTICAL_PORT_EXTRA_W : VERTICAL_PORT_EXTRA_W * (1 - (t - 0.5) / 0.5);
      return { ...pt, extraInnerW: Math.max(0, extra) };
    }),
    {
      x: 60 - PORT_GAP_MM * 0.98,
      y: -60 + PORT_GAP_MM * 0.2,
      railH: params.railH,
      extraInnerW: 0,
    },
  ];
  const rightBranch = sweepChannelAlongPath(
    wasm,
    applyOutletBossRelief(rightStations, params),
    params,
    1
  );
  const leftBranch = rightBranch.mirror([1, 0, 0]);

  // Curved outer deflection hoods on the right & left sides of the split chamber:
  // guide fast deflected marbles smoothly DOWN into the branches so they can never fly over a rail.
  const rightGuideStations = sampleCubicBezier(
    [splitParams.innerW / 2, -3.5],
    [splitParams.innerW / 2 + 2.5, -13],
    [26, -18.5],
    [36, -25.5],
    12,
    () => 3.5
  );
  const rightGuide = sweepChannelAlongPath(wasm, rightGuideStations, splitParams, -1);
  const leftGuide = rightGuide.mirror([1, 0, 0]);

  // Smooth-crested 48° A-frame diverter wedge (rounded 1.2 mm crest avoids 0-width trimesh knife-edge tunneling)
  const wedgeProfile = new CrossSection([
    [
      [-10.5, -38.5],
      [10.5, -38.5],
      [10.5, -34.5],
      [1.0, -24.8],
      [0, -24.2],
      [-1.0, -24.8],
      [-10.5, -34.5],
    ],
  ]);
  const diverter = Manifold.extrude(
    wedgeProfile,
    splitParams.outerW,
    1,
    0,
    [1, 1],
    true
  ).translate([0, 0, params.zTrack]);
  wedgeProfile.delete();

  // Wide, smooth contoured front & rear containment shields wrapping fully around the outer guides
  const shieldProfile = new CrossSection([
    [
      [-13.5, -3],
      [-18, -14],
      [-36, -30],
      [-28, -44],
      [0, -37],
      [28, -44],
      [36, -30],
      [18, -14],
      [13.5, -3],
    ],
  ]);
  const frontShieldRaw = Manifold.extrude(shieldProfile, params.wallT, 1, 0, [1, 1], false).translate(
    [0, 0, params.zTrack + splitParams.innerW / 2]
  );
  const rearShieldDepth = params.zTrack - splitParams.innerW / 2;
  const rearShield = Manifold.extrude(shieldProfile, rearShieldDepth, 1, 0, [1, 1], false);
  shieldProfile.delete();

  // Slim 5.5 mm viewing slit in the front shield (too narrow for marbles, keeps split visible)
  const slitCut = Manifold.cube([5.5, 11, params.wallT * 3], true).translate([
    0,
    -14.5,
    params.zTrack + splitParams.innerW / 2 + params.wallT / 2,
  ]);
  const frontShield = frontShieldRaw.subtract(slitCut);
  frontShieldRaw.delete();
  slitCut.delete();

  // Flat Z=0 struts + sleek diamond backplate frame tying the top collar and both branches into 1 unit
  const s2 = buildTaperedStrut(wasm, -20, -20, -22, -41, params, 3.5);
  const s3 = buildTaperedStrut(wasm, 20, -20, 22, -41, params, 3.5);
  const s4 = buildTaperedStrut(wasm, 0, -40, 0, -32.5, params, 3.6);
  const r1 = buildBackplateRib(wasm, 0, -8, -20, -20, params, 5.6);
  const r2 = buildBackplateRib(wasm, 0, -8, 20, -20, params, 5.6);
  const r3 = buildBackplateRib(wasm, -20, -20, 0, -40, params, 5.6);
  const r4 = buildBackplateRib(wasm, 20, -20, 0, -40, params, 5.6);

  const res = Manifold.union([
    collar,
    rightBranch,
    leftBranch,
    rightGuide,
    leftGuide,
    diverter,
    frontShield,
    rearShield,
    s2,
    s3,
    s4,
    r1,
    r2,
    r3,
    r4,
  ]);
  collar.delete();
  rightBranch.delete();
  leftBranch.delete();
  rightGuide.delete();
  leftGuide.delete();
  diverter.delete();
  frontShield.delete();
  rearShield.delete();
  s2.delete();
  s3.delete();
  s4.delete();
  r1.delete();
  r2.delete();
  r3.delete();
  r4.delete();
  return res;
}

/**
 * Procedural: Wave Roller (200 mm undulating roller-coaster rail from (0,0) to (200,-40))
 */
function buildWaveRail(wasm: ManifoldToplevel, params: GeometryParams): Manifold {
  const { Manifold } = wasm;
  const segments = 28;
  const stations: PathStation[] = [];
  const startX = PORT_GAP_MM * 0.98;
  const endX = 200 - PORT_GAP_MM * 0.98;

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const x = startX + (endX - startX) * t;
    // Gentle 2-cycle damped wave keeping smooth net downward energy and exact -0.2 port tangents
    const env = Math.sin(t * Math.PI);
    const wave = -4.8 * env * Math.sin(t * Math.PI * 2);
    const y = -0.2 * x + wave;
    stations.push({ x, y });
  }

  const channel = sweepChannelAlongPath(wasm, applyOutletBossRelief(stations, params), params, 1);
  const hooks = PIECE_CATALOG.wave_rail.hookOffsets;
  const struts = hooks.map((h) => {
    const tx = Math.max(10, Math.min(190, h.dxMm));
    const t = tx / 200;
    const ty = -0.2 * tx - 4.8 * Math.sin(t * Math.PI) * Math.sin(t * Math.PI * 2);
    return buildTaperedStrut(wasm, h.dxMm, h.dyMm, tx, ty, params, 3.6);
  });

  const res = Manifold.union([channel, ...struts]);
  channel.delete();
  for (const s of struts) s.delete();
  return res;
}

/**
 * Procedural: Swoop Speed Dip (160 mm roller-coaster drop-and-glide from (0,0) to (160,-40))
 */
function buildSpeedDip(wasm: ManifoldToplevel, params: GeometryParams): Manifold {
  const { Manifold } = wasm;
  const stations = [
    { x: PORT_GAP_MM * 0.98, y: -PORT_GAP_MM * 0.2 },
    ...sampleCubicBezier(
      [5, -1.0],
      [38, -24],
      [96, -34],
      [150, -38],
      20
    ),
    { x: 160 - PORT_GAP_MM * 0.98, y: -40 + PORT_GAP_MM * 0.2 },
  ];

  const channel = sweepChannelAlongPath(wasm, applyOutletBossRelief(stations, params), params, 1);
  const s1 = buildTaperedStrut(wasm, 20, 20, 20, -8, params, 3.6);
  const s2 = buildTaperedStrut(wasm, 80, 0, 80, -28.5, params, 3.6);
  const s3 = buildTaperedStrut(wasm, 140, -20, 140, -36, params, 3.6);

  const res = Manifold.union([channel, s1, s2, s3]);
  channel.delete();
  s1.delete();
  s2.delete();
  s3.delete();
  return res;
}

/**
 * Standard Jump Ramp (fixed 16 mm marble spec)
 * Smooth ski-jump kicker that dips to preserve speed and curves upward
 * into a guided launch lip at (78, -9.5), launching marbles across an open air gap.
 */
function buildJumpRamp(wasm: ManifoldToplevel, params: GeometryParams): Manifold {
  const { Manifold } = wasm;
  const stations = sampleCubicBezier(
    [PORT_GAP_MM * 0.98, -PORT_GAP_MM * 0.2],
    [24, -6.5],
    [52, -18.5],
    [78, -9.5],
    18,
    (t) => params.railH + 2.4 * t
  );

  const channel = sweepChannelAlongPath(wasm, stations, params, 1);
  const s1 = buildTaperedStrut(wasm, 20, 20, 20, -5, params, 3.6);
  const s2 = buildTaperedStrut(wasm, 60, 20, 60, -12, params, 3.6);

  const res = Manifold.union([channel, s1, s2]);
  channel.delete();
  s1.delete();
  s2.delete();
  return res;
}

/**
 * Standard Jump Catch (fixed 16 mm marble spec)
 * Wide flared aerial receiver scoop that catches jumped marbles across a generous landing zone
 * and smoothly funnels them down onto a standard sloped outlet rail at (100, -20).
 */
function buildCatchHopper(wasm: ManifoldToplevel, params: GeometryParams): Manifold {
  const { Manifold } = wasm;
  // Smoothly flare open at the landing mouth (+5.6 mm wider, tall welcoming side wings)
  // and taper seamlessly down to exact standard channel dimensions at (80, -20).
  const curve = sampleCubicBezier(
    [-14, 7],
    [6, -5],
    [48, -13],
    [92, -18.4],
    20
  );
  const stations: PathStation[] = curve.map((pt, idx) => {
    const t = idx / (curve.length - 1);
    const flare = Math.pow(1 - t, 1.35);
    return {
      ...pt,
      railH: params.railH + 10.5 * flare,
      extraInnerW: 5.6 * flare,
    };
  });
  stations.push({
    x: 100 - PORT_GAP_MM * 0.98,
    y: -20 + PORT_GAP_MM * 0.2,
    railH: params.railH,
    extraInnerW: 0,
  });

  const scoop = sweepChannelAlongPath(wasm, applyOutletBossRelief(stations, params), params, 1);

  // Flat Z=0 struts to top-side hooks (20,20) & (80,0)
  const s1 = buildTaperedStrut(wasm, 20, 20, 16, -5, params, 3.6);
  const s2 = buildTaperedStrut(wasm, 80, 0, 80, -16.5, params, 3.6);

  const res = Manifold.union([scoop, s1, s2]);
  scoop.delete();
  s1.delete();
  s2.delete();
  return res;
}

/**
 * Procedural: Finish Catch Tray (inlet at (0,0), sleek 132 mm collector tray)
 * Smooth rounded U-channel with a gracefully curved upward end-cup and minimal hook struts.
 */
function buildFinishTray(wasm: ManifoldToplevel, params: GeometryParams): Manifold {
  const { Manifold } = wasm;
  const len = 132;

  // Main gently-sloped V-tray rising smoothly at the end into a wide-radius catch-cup
  const trayStations = [
    ...sampleCubicBezier(
      [PORT_GAP_MM * 0.98, -PORT_GAP_MM * 0.2],
      [40, -3.5],
      [82, -7.2],
      [len - 18, -9.2],
      10,
      (t) => params.railH + 2.2 * t
    ),
    ...sampleCubicBezier(
      [len - 18, -9.2],
      [len - 2, -9.2],
      [len + 6, -2],
      [len + 6, 8],
      8,
      () => params.railH + 2.2
    ).slice(1),
  ];
  const tray = sweepChannelAlongPath(wasm, trayStations, params, 1);

  // Flat Z=0 struts + slim top backplate spine to hooks (20,20), (60,20), (100,20)
  const hooks = PIECE_CATALOG.finish_tray.hookOffsets;
  const struts = hooks.map((h) =>
    buildTaperedStrut(wasm, h.dxMm, h.dyMm, Math.min(len - 10, h.dxMm), -h.dxMm * 0.06, params, 3.6)
  );
  const spine = buildBackplateRib(wasm, 20, 20, 100, 20, params, 5.4);

  const res = Manifold.union([tray, spine, ...struts]);
  tray.delete();
  spine.delete();
  for (const s of struts) s.delete();
  return res;
}

/**
 * Master piece builder: constructs any of the 12 catalog pieces as a guaranteed-watertight
 * Manifold solid in millimeter coordinates relative to its anchor slot (0,0).
 */
export function buildPieceManifold(
  wasm: ManifoldToplevel,
  type: PieceType,
  mirrored: boolean,
  params: GeometryParams,
  includeHooks = true,
  overrideHookOffsets?: Array<{ dxMm: number; dyMm: number }>
): Manifold {
  let body: Manifold;

  switch (type) {
    case 'start_funnel':
      body = buildStartFunnel(wasm, params);
      break;
    case 'straight_short':
      body = buildStraightTrack(wasm, type, 100, -20, params, overrideHookOffsets);
      break;
    case 'straight_medium':
      body = buildStraightTrack(wasm, type, 200, -40, params);
      break;
    case 'straight_long':
      body = buildStraightTrack(wasm, type, 300, -60, params);
      break;
    case 'steep_ramp':
      body = buildStraightTrack(wasm, type, 80, -40, params);
      break;
    case 'wave_rail':
      body = buildWaveRail(wasm, params);
      break;
    case 'speed_dip':
      body = buildSpeedDip(wasm, params);
      break;
    case 'switchback_180':
      body = buildSwitchback180(wasm, params);
      break;
    case 'vertical_drop':
      body = buildVerticalDrop(wasm, params);
      break;
    case 'drop_in_elbow':
      body = buildDropInElbow(wasm, params);
      break;
    case 'drop_out_elbow':
      body = buildDropOutElbow(wasm, params);
      break;
    case 'zigzag_drop':
      body = buildZigZagDrop(wasm, params);
      break;
    case 'y_splitter':
      body = buildYSplitter(wasm, params);
      break;
    case 'jump_ramp':
      body = buildJumpRamp(wasm, params);
      break;
    case 'catch_hopper':
      body = buildCatchHopper(wasm, params);
      break;
    case 'finish_tray':
      body = buildFinishTray(wasm, params);
      break;
  }

  const item = PIECE_CATALOG[type];
  if (mirrored && item.canMirror) {
    const mirroredBody = body.mirror([1, 0, 0]);
    body.delete();
    body = mirroredBody;
  }

  const hookOffsets = overrideHookOffsets ?? getTransformedHookOffsets(type, mirrored);
  const full = attachSkadisMounting(wasm, body, hookOffsets, params, includeHooks);
  body.delete();
  return full;
}

/**
 * Orients a piece on the 3D printer build plate (Z >= 0, centered in XY)
 * for 100% support-free printing.
 */
export function orientForPrintBed(
  solid: Manifold,
  params: GeometryParams,
  _type?: PieceType
): Manifold {
  let oriented: Manifold;
  if (params.mountMode === 'separate_clips') {
    // ALL 16 pieces have 100% flat Z = 0 backplates, struts, and 44°-45° self-supporting walls,
    // so every piece prints directly flat on the build plate with zero supports!
    oriented = solid.translate([0, 0, 0]);
  } else {
    oriented = solid.rotate([90, 0, 0]);
  }

  const bb = oriented.boundingBox();
  const shift: Vec3 = [
    -(bb.min[0] + bb.max[0]) / 2,
    -(bb.min[1] + bb.max[1]) / 2,
    -bb.min[2],
  ];
  const grounded = oriented.translate(shift);
  oriented.delete();
  return grounded;
}
