import { describe, expect, it } from 'vitest';
import Module from 'manifold-3d';
import RAPIER from '@dimforge/rapier3d-compat';
import {
  getTransformedHookOffsets,
  getTransformedPorts,
  PIECE_LIST,
} from '../core/catalog';
import {
  BOARD_SIZES,
  buildSlotMap,
  getAllSlots,
  getBoardSlots,
} from '../core/skadisGrid';
import { STARTER_TEMPLATES } from '../core/templates';
import { computePortConnections, PlacedPiece, validatePlacement } from '../core/validation';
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
  PHYSICS_GRAVITY_Y,
  PHYSICS_TIME_STEP,
  stepMarblePhysics,
  TRACK_FRICTION,
  TRACK_RESTITUTION,
} from '../core/marblePhysics';
import {
  buildIntegratedHook,
  buildMountedSkadisClip,
  buildStandaloneSkadisClip,
} from '../geometry/hooks';
import { computeGeometryParams } from '../geometry/params';
import { buildPieceManifold, orientForPrintBed } from '../geometry/pieceBuilder';
import { manifoldMeshToBinaryStl } from '../geometry/stlSerializer';

describe('IKEA Skadis Grid Math', () => {
  it('generates staggered 40mm horizontal / 20mm vertical slots for all 3 sizes', () => {
    const smallSlots = getBoardSlots({
      id: 'b1',
      size: '36x56',
      xMm: 0,
      yMm: 0,
      finish: 'white',
    });
    const medSlots = getBoardSlots({
      id: 'b2',
      size: '56x56',
      xMm: 0,
      yMm: 0,
      finish: 'birch',
    });
    const largeSlots = getBoardSlots({
      id: 'b3',
      size: '76x56',
      xMm: 0,
      yMm: 0,
      finish: 'black',
    });

    // 26 rows: 13 even rows + 13 odd rows
    expect(smallSlots.length).toBe(13 * 9 + 13 * 8);
    expect(medSlots.length).toBe(13 * 14 + 13 * 13);
    expect(largeSlots.length).toBe(13 * 19 + 13 * 18);

    // Check row 0 vs row 1 stagger
    const row0 = smallSlots.filter((s) => s.localRow === 0).map((s) => s.xMm);
    const row1 = smallSlots.filter((s) => s.localRow === 1).map((s) => s.xMm);
    expect(row0[0]).toBe(20);
    expect(row0[1]).toBe(60); // 40mm same-row spacing
    expect(row1[0]).toBe(40); // 20mm horizontal stagger
  });

  it('preserves 40mm horizontal slot pitch across two joined boards', () => {
    const boards = [
      { id: 'b1', size: '36x56' as const, xMm: 0, yMm: 0, finish: 'white' as const },
      {
        id: 'b2',
        size: '56x56' as const,
        xMm: BOARD_SIZES['36x56'].widthMm,
        yMm: 0,
        finish: 'white' as const,
      },
    ];
    const slots = getAllSlots(boards);
    const row0 = slots
      .filter((s) => s.yMm === 30)
      .map((s) => s.xMm)
      .sort((a, b) => a - b);

    for (let i = 1; i < row0.length; i++) {
      expect(row0[i] - row0[i - 1]).toBe(40);
    }
  });
});

describe('12-Piece Catalog & Starter Templates', () => {
  it('has at least 12 pieces with even-parity hook and port offsets', () => {
    expect(PIECE_LIST.length).toBeGreaterThanOrEqual(12);

    for (const item of PIECE_LIST) {
      for (const mirrored of [false, true]) {
        const hooks = getTransformedHookOffsets(item.id, mirrored);
        expect(hooks.length).toBeGreaterThanOrEqual(2);
        for (const h of hooks) {
          expect(Math.abs(h.dxMm % 20)).toBe(0);
          expect(Math.abs(h.dyMm % 20)).toBe(0);
          expect(Math.abs((h.dxMm / 20 + h.dyMm / 20) % 2)).toBe(0);
        }

        const ports = getTransformedPorts(item.id, mirrored);
        for (const p of ports) {
          expect(Math.abs(p.dxMm % 20)).toBe(0);
          expect(Math.abs(p.dyMm % 20)).toBe(0);
          expect(Math.abs((p.dxMm / 20 + p.dyMm / 20) % 2)).toBe(0);
          // No mounting bracket may sit directly on an inlet/outlet port endpoint
          // (prevents floating boss-relief overhangs at track ends!)
          for (const h of hooks) {
            expect(
              h.dxMm === p.dxMm && h.dyMm === p.dyMm,
              `${item.id} hook (${h.dxMm},${h.dyMm}) must not sit on port ${p.id}`
            ).toBe(false);
          }
        }
      }
    }
  });

  it('defaults the first starter template to large 76x56 boards and includes every catalog piece', () => {
    const defaultDoc = STARTER_TEMPLATES[0].doc;
    expect(defaultDoc.boards.every((b) => b.size === '76x56')).toBe(true);
    const presentTypes = new Set(defaultDoc.pieces.map((p) => p.type));
    for (const item of PIECE_LIST) {
      expect(presentTypes.has(item.id), `Default run missing piece type "${item.id}"`).toBe(true);
    }
  });

  it('validates all built-in starter templates with zero collisions and connected ports', () => {
    for (const tpl of STARTER_TEMPLATES) {
      const slots = getAllSlots(tpl.doc.boards);
      const slotMap = buildSlotMap(slots);

      for (const piece of tpl.doc.pieces) {
        const res = validatePlacement(piece, slotMap, tpl.doc.pieces, piece.id);
        expect(
          res.valid,
          `Template "${tpl.name}" piece ${piece.id} (${piece.type}) invalid: missing=${res.missingSlots.join(',')} colliding=${res.collidingSlots.join(',')}`
        ).toBe(true);
      }

      const { connections } = computePortConnections(tpl.doc.pieces);
      const jumpCount = tpl.doc.pieces.filter((p) => p.type === 'jump_ramp').length;
      expect(connections.length).toBeGreaterThanOrEqual(tpl.doc.pieces.length - 1 - jumpCount);
    }
  });
});

describe('Manifold3D Watertight Geometry & Binary STL Export', () => {
  it('builds watertight manifolds and valid binary STLs for all 12 pieces and snap-in clip', async () => {
    const wasm = await Module();
    wasm.setup();

    for (const mountMode of ['separate_clips', 'integrated_hooks'] as const) {
      for (const marbleD of [12, 16]) {
        const params = computeGeometryParams(marbleD, mountMode, 'standard');

        for (const item of PIECE_LIST) {
          const solid = buildPieceManifold(wasm, item.id, false, params, true);
          expect(solid.status(), `${item.id} (${mountMode}, ${marbleD}mm) status`).toBe('NoError');
          expect(solid.volume(), `${item.id} positive volume`).toBeGreaterThan(100);
          const components = solid.decompose();
          expect(
            components.length,
            `${item.id} (${mountMode}) must be a single connected printable piece`
          ).toBe(1);
          for (const c of components) c.delete();

          if (marbleD === 16) {
            const printSolid = orientForPrintBed(solid, params, item.id);
            const bb = printSolid.boundingBox();
            expect(bb.min[2]).toBeCloseTo(0, 3);
            const mesh = printSolid.getMesh();
            const stl = manifoldMeshToBinaryStl(
              mesh.vertProperties,
              mesh.triVerts,
              mesh.numProp,
              item.id
            );
            const triCount = new DataView(stl).getUint32(80, true);
            expect(triCount).toBe(mesh.triVerts.length / 3);
            expect(stl.byteLength).toBe(84 + triCount * 50);
            printSolid.delete();
          }

          solid.delete();
        }
      }
    }

    // Standalone Universal Skadis Z-Clip: 100% flat 4.60 mm side-print with zero collision inside track sockets
    const clipParams = computeGeometryParams(16, 'separate_clips', 'standard');
    const clip = buildStandaloneSkadisClip(wasm, clipParams);
    expect(clip.status()).toBe('NoError');
    expect(clip.volume()).toBeGreaterThan(130);
    const clipComps = clip.decompose();
    expect(clipComps.length).toBe(1);
    for (const c of clipComps) c.delete();
    const clipBb = clip.boundingBox();
    expect(clipBb.min[2]).toBeCloseTo(0, 3);
    expect(clipBb.max[2]).toBeCloseTo(4.6, 2);
    clip.delete();

    // Verify mounted Z-Clip fits cleanly inside track keyhole sockets (both seated AND during insertion)
    // across all 3 printer fit tolerances, with compact rear hook hugging the 5 mm Skadis board!
    const shortHooks = getTransformedHookOffsets('straight_short', false);
    for (const tol of ['tight', 'standard', 'loose'] as const) {
      const p = computeGeometryParams(16, 'separate_clips', tol);
      const track = buildPieceManifold(wasm, 'straight_short', false, p, true);
      const mountedClip = buildMountedSkadisClip(wasm, p);
      const mBb = mountedClip.boundingBox();
      expect(mBb.min[2], `Z-Clip rear hook must clear 5mm board (${tol})`).toBeLessThan(-7.2);
      expect(mBb.min[2], `Z-Clip rear hook should stay compact (${tol})`).toBeGreaterThan(-8.2);
      expect(mBb.min[1], `Z-Clip rear tab must have long grip below -7.5mm slot (${tol})`).toBeLessThan(-11.5);
      expect(mBb.max[2], `Z-Clip front wedge must lock snugly inside 4.35mm pocket (${tol})`).toBeGreaterThan(4.1);
      expect(mBb.max[2], `Z-Clip front wedge must not exceed 4.35mm pocket (${tol})`).toBeLessThan(4.35);
      expect(mBb.max[1], `Z-Clip front tongue must hook up behind bridge (${tol})`).toBeGreaterThan(2.2);

      for (const h of shortHooks) {
        const seatedClip = mountedClip.translate([h.dxMm, h.dyMm, 0]);
        const seatedOverlap = track.intersect(seatedClip);
        expect(
          seatedOverlap.volume(),
          `Seated Z-Clip at (${h.dxMm},${h.dyMm}) must have zero collision (${tol})`
        ).toBeLessThan(0.01);
        seatedOverlap.delete();
        seatedClip.delete();

        const enteringClip = mountedClip.translate([h.dxMm, h.dyMm - 4.0, 0]);
        const entryOverlap = track.intersect(enteringClip);
        expect(
          entryOverlap.volume(),
          `Entering Z-Clip at (${h.dxMm},${h.dyMm - 4}) must pass freely into keyhole mouth (${tol})`
        ).toBeLessThan(0.01);
        entryOverlap.delete();
        enteringClip.delete();
      }
      mountedClip.delete();

      // Verify outlet end of straight_short sits 100% flat on Z = 0 (zero floating overhang!)
      if (tol === 'standard') {
        const endProbe = wasm.Manifold.cube([2, 30, 35], true).translate([97, -19, 17.5]);
        const endSlice = track.intersect(endProbe);
        expect(endSlice.boundingBox().min[2], 'straight_short outlet end must sit flat on Z=0').toBeCloseTo(0, 2);
        endSlice.delete();
        endProbe.delete();
      }
      track.delete();
    }

    // Verify EVERY piece in the 16-piece catalog has zero Z-Clip collision at every hook offset
    const stdClip = buildMountedSkadisClip(wasm, clipParams);
    for (const item of PIECE_LIST) {
      const pieceSolid = buildPieceManifold(wasm, item.id, false, clipParams, true);
      for (const h of item.hookOffsets) {
        const seated = stdClip.translate([h.dxMm, h.dyMm, 0]);
        const hit = pieceSolid.intersect(seated);
        expect(hit.volume(), `${item.id} seated Z-Clip at (${h.dxMm},${h.dyMm})`).toBeLessThan(0.01);
        hit.delete();
        seated.delete();
      }
      pieceSolid.delete();
    }
    stdClip.delete();

    // Verify integrated L-hook has long rear grip while still tilting easily into 15 mm Skadis slots
    const intHook = buildIntegratedHook(wasm, computeGeometryParams(16, 'integrated_hooks', 'standard'));
    const ihBb = intHook.boundingBox();
    expect(ihBb.max[1] - ihBb.min[1]).toBeLessThan(11.0);
    expect(ihBb.min[1]).toBeLessThan(-11.5);
    expect(ihBb.min[2]).toBeLessThan(-7.2);
    intHook.delete();

    // Verify zero geometric overlap (zero z-fighting) between connected pieces
    const funnel = buildPieceManifold(wasm, 'start_funnel', false, clipParams, true);
    const medTrack = buildPieceManifold(wasm, 'straight_medium', false, clipParams, true).translate([
      60, -20, 0,
    ]);
    const overlap = funnel.intersect(medTrack);
    expect(overlap.volume()).toBeLessThan(0.01);
    overlap.delete();
    medTrack.delete();

    // Full 16-piece 3D CAD clearance audit: verify a 17 mm sphere (16 mm marble + 1 mm margin)
    // passes with zero obstruction through every single piece in the catalog!
    // (In the 44° V-channel, a 17 mm sphere seats ~10.2 mm above the V-floor apex.)
    const clearancePaths: Record<string, Array<[number, number]>> = {
      start_funnel: [
        [15, 16],
        [22, 8],
        [35, -1],
        [52, -7.5],
      ],
      straight_short: [
        [10, 9.5],
        [50, 1.5],
        [90, -6.5],
      ],
      straight_medium: [
        [10, 9.5],
        [100, -8.5],
        [190, -26.5],
      ],
      straight_long: [
        [10, 9.5],
        [150, -18.5],
        [290, -46.5],
      ],
      steep_ramp: [
        [10, 8.0],
        [40, -7.0],
        [70, -22.0],
      ],
      wave_rail: [
        [10, 9.5],
        [50, -2.0],
        [100, -8.5],
        [150, -14.5],
        [190, -26.5],
      ],
      speed_dip: [
        [10, 8.0],
        [45, -6.0],
        [100, -21.5],
        [150, -26.5],
      ],
      switchback_180: [
        [8, 9.5],
        [22, 6.0],
        [36, -6.0],
        [39, -18.0],
        [33, -23.0],
        [20, -26.0],
        [6, -28.5],
      ],
      vertical_drop: [
        [0, -10],
        [0, -30],
        [0, -50],
        [0, -70],
      ],
      drop_in_elbow: [
        [0, -6.0],
        [0, -18.0],
        [6.0, -29.0],
        [16, -36.0],
        [30, -43.0],
        [52, -47.5],
      ],
      drop_out_elbow: [
        [2, 10.5],
        [14, 7.8],
        [26, 4.0],
        [38, -4.0],
        [43, -12.0],
        [43, -20.0],
        [40, -18.0],
        [40, -34.0],
      ],
      zigzag_drop: [
        [8, 9.5],
        [22, 5.0],
        [37, -8.0],
        [39, -20.0],
        [33, -25.5],
        [14, -31.5],
        [-9, -46.0],
        [-11, -57.0],
        [-7, -64.5],
        [-2, -68.5],
      ],
      y_splitter: [
        [0, -6.0],
        [0, -14.5],
        [8, -19.5],
        [-8, -19.5],
        [22, -30.5],
        [-22, -30.5],
        [32, -35.5],
        [-32, -35.5],
        [50, -45.5],
        [-50, -45.5],
      ],
      jump_ramp: [
        [10, 9.5],
        [34, 2.5],
        [54, -0.5],
        [72, 3.0],
      ],
      catch_hopper: [
        [0, 13.5],
        [24, 6.0],
        [60, -0.5],
        [92, -7.5],
      ],
      finish_tray: [
        [10, 10.5],
        [50, 7.5],
        [90, 4.5],
        [118, 3.0],
      ],
    };

    for (const item of PIECE_LIST) {
      const path = clearancePaths[item.id];
      expect(path, `Missing clearance path for ${item.id}`).toBeDefined();
      const pieceSolid = buildPieceManifold(wasm, item.id, false, clipParams, true);
      for (const [bx, by] of path) {
        const ball = wasm.Manifold.sphere(8.5, 16).translate([bx, by, clipParams.zTrack]);
        const hit = pieceSolid.intersect(ball);
        expect(hit.volume(), `${item.id} 17mm sphere clearance at (${bx}, ${by})`).toBeLessThan(
          0.01
        );
        hit.delete();
        ball.delete();
      }
      pieceSolid.delete();
    }
    funnel.delete();

    // Port-to-port cross-section compatibility check across ALL 16 pieces:
    // Every sloped rail port must terminate flush at exact standard outerW (23 mm),
    // and every vertical drop port must terminate flush at exact vertical outerW (25 mm).
    const zMaxStd = clipParams.zTrack + clipParams.outerW / 2;
    const zMaxVert = clipParams.zTrack + ((clipParams.outerW + 2.0) / 2) * 0.86;

    for (const item of PIECE_LIST) {
      const pieceSolid = buildPieceManifold(wasm, item.id, false, clipParams, false);
      for (const port of item.ports) {
        // catch_hopper inlet is an aerial landing mouth (intentionally flared wider)
        if (item.id === 'catch_hopper' && port.kind === 'inlet') continue;
        const isVert = Math.abs(port.dirX) < 0.05 && port.dirY < -0.5;
        const sign = port.kind === 'inlet' ? 1 : -1;
        // Sample a 1 mm slice strictly inside the port end (0.8..1.8 mm from port plane)
        const dirLen = Math.hypot(port.dirX, port.dirY) || 1;
        const ux = (port.dirX / dirLen) * sign;
        const uy = (port.dirY / dirLen) * sign;
        const sampleX = port.dxMm + ux * 1.1;
        const sampleY = port.dyMm + uy * 1.1;
        const portAngleDeg =
          (Math.atan2(port.dirY, Math.abs(port.dirX)) * (port.dirX < 0 ? -1 : 1) * 180) / Math.PI;

        const probe = isVert
          ? wasm.Manifold.cube([36, 1.0, 34], true).translate([
              sampleX,
              sampleY,
              clipParams.zTrack + 4,
            ])
          : wasm.Manifold.cube([1.0, 14, 34], true)
              .translate([0, 5, 0])
              .rotate([0, 0, portAngleDeg])
              .translate([sampleX, sampleY, clipParams.zTrack + 4]);
        const slice = pieceSolid.intersect(probe);
        const bb = slice.boundingBox();
        const expectedZMax = isVert ? zMaxVert : zMaxStd;
        expect(
          bb.max[2],
          `${item.id}.${port.id} port front-face Z compatibility`
        ).toBeCloseTo(expectedZMax, 0);
        slice.delete();
        probe.delete();
      }
      pieceSolid.delete();
    }
  }, 30000);

  it('simulates 10 consecutive marbles from start_funnel through y_splitter to finish trays with 10/10 finishing', async () => {
    await RAPIER.init();
    const wasm = await Module();
    wasm.setup();

    const params = computeGeometryParams(16, 'separate_clips', 'standard');

    // Compact Start Funnel -> Drop-Out Elbow -> Y-Splitter -> Left & Right Finish Trays rig
    const rigPieces: PlacedPiece[] = [
      { id: 't-start', type: 'start_funnel', xMm: 200, yMm: 410, mirrored: false, color: '#F25C54' },
      { id: 't-drop', type: 'drop_out_elbow', xMm: 260, yMm: 390, mirrored: false, color: '#FF5D8F' },
      { id: 't-split', type: 'y_splitter', xMm: 300, yMm: 350, mirrored: false, color: '#8338EC' },
      { id: 't-fin-l', type: 'finish_tray', xMm: 240, yMm: 290, mirrored: true, color: '#F6BD60' },
      { id: 't-fin-r', type: 'finish_tray', xMm: 360, yMm: 290, mirrored: false, color: '#F6BD60' },
    ];

    const runTenBallSim = (spawnIntervalMs: number) => {
      const world = new RAPIER.World({ x: 0, y: PHYSICS_GRAVITY_Y, z: 0 });
      world.timestep = PHYSICS_TIME_STEP;

      for (const p of rigPieces) {
        const solid = buildPieceManifold(wasm, p.type, p.mirrored, params, false);
        const mesh = solid.getMesh();
        const vertCount = mesh.vertProperties.length / mesh.numProp;
        const positions = new Float32Array(vertCount * 3);
        for (let i = 0; i < vertCount; i++) {
          positions[i * 3] = mesh.vertProperties[i * mesh.numProp] * 0.1;
          positions[i * 3 + 1] = mesh.vertProperties[i * mesh.numProp + 1] * 0.1;
          positions[i * 3 + 2] = mesh.vertProperties[i * mesh.numProp + 2] * 0.1;
        }
        const indices = new Uint32Array(mesh.triVerts);
        solid.delete();

        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed().setTranslation(p.xMm * 0.1, p.yMm * 0.1, 0)
        );
        world.createCollider(
          RAPIER.ColliderDesc.trimesh(
            positions,
            indices,
            RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES
          )
            .setFriction(TRACK_FRICTION)
            .setRestitution(TRACK_RESTITUTION),
          body
        );
      }

      const finishTrays = rigPieces.filter((p) => p.type === 'finish_tray');
      const splitters = rigPieces.filter((p) => p.type === 'y_splitter');
      const emitter = rigPieces[0];
      const minBoardYWorld = 0;

      const marbles: Array<{
        idx: number;
        body: RAPIER.RigidBody;
        ctx: MarbleStepContext;
      }> = [];

      let finishedLeft = 0;
      let finishedRight = 0;
      const stepsPerSpawn = Math.round((spawnIntervalMs / 1000) / PHYSICS_TIME_STEP);
      const totalSteps = stepsPerSpawn * 10 + Math.round(5 / PHYSICS_TIME_STEP);

      for (let step = 0; step < totalSteps; step++) {
        // Spawn 10 balls consecutively at `spawnIntervalMs` intervals
        if (step % stepsPerSpawn === 0 && marbles.length < 10) {
          const idx = marbles.length;
          const jitterX = ((idx % 3) - 1) * 0.5;
          const [sx, sy, sz] = computeMarbleSpawnPos(emitter, params.zTrack, jitterX);
          const body = world.createRigidBody(
            RAPIER.RigidBodyDesc.dynamic()
              .setTranslation(sx, sy, sz)
              .setCcdEnabled(true)
              .setLinearDamping(MARBLE_LINEAR_DAMPING)
              .setAngularDamping(MARBLE_ANGULAR_DAMPING)
          );
          world.createCollider(
            RAPIER.ColliderDesc.ball(0.8 * MARBLE_COLLIDER_RADIUS_SCALE)
              .setFriction(MARBLE_FRICTION)
              .setRestitution(MARBLE_RESTITUTION),
            body
          );
          marbles.push({
            idx,
            body,
            ctx: createMarbleStepContext(idx % 2 === 0 ? 1 : -1),
          });
        }

        world.step();

        // Run the exact same per-frame assist logic as PhysicsSimulation.tsx (every 2 physics steps ~ 60fps)
        if (step % 2 === 0) {
          const frameDelta = PHYSICS_TIME_STEP * 2;
          for (const m of marbles) {
            const res = stepMarblePhysics(
              m.body,
              m.ctx,
              frameDelta,
              finishTrays,
              splitters,
              minBoardYWorld,
              params.zTrack
            );
            if (res.event === 'finished') {
              if (res.xMm < 300) finishedLeft++;
              else finishedRight++;
            }
          }
        }
      }

      const unfinished = marbles
        .filter((m) => m.ctx.state !== 'finished')
        .map((m) => {
          const t = m.body.translation();
          const v = m.body.linvel();
          return `ball#${m.idx + 1}(${m.ctx.state} @ ${(t.x * 10).toFixed(1)}, ${(t.y * 10).toFixed(1)}, ${(t.z * 10).toFixed(1)} vel=${v.x.toFixed(1)},${v.y.toFixed(1)},${v.z.toFixed(1)})`;
        });

      world.free();
      return { finishedLeft, finishedRight, unfinished };
    };

    // 1. Standard burst interval (950 ms) — all 10 balls must reach finish trays, splitting both ways
    const std = runTenBallSim(BURST_SPAWN_INTERVAL_MS);
    expect(
      std.unfinished,
      `Standard 10-ball sim had unfinished marbles: ${std.unfinished.join(', ')}`
    ).toEqual([]);
    expect(std.finishedLeft + std.finishedRight).toBe(10);
    expect(std.finishedLeft).toBeGreaterThanOrEqual(3);
    expect(std.finishedRight).toBeGreaterThanOrEqual(3);

    // 2. Rapid-fire stress test (550 ms) — all 10 balls must still finish without jamming
    const rapid = runTenBallSim(550);
    expect(
      rapid.unfinished,
      `Rapid-fire 10-ball sim had unfinished marbles: ${rapid.unfinished.join(', ')}`
    ).toEqual([]);
    expect(rapid.finishedLeft + rapid.finishedRight).toBe(10);
  }, 30000);
});
