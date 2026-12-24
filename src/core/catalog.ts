export type PieceType =
  | 'start_funnel'
  | 'straight_short'
  | 'straight_medium'
  | 'straight_long'
  | 'steep_ramp'
  | 'wave_rail'
  | 'speed_dip'
  | 'switchback_180'
  | 'vertical_drop'
  | 'drop_in_elbow'
  | 'drop_out_elbow'
  | 'zigzag_drop'
  | 'y_splitter'
  | 'jump_ramp'
  | 'catch_hopper'
  | 'finish_tray';

export type PieceCategory = 'start' | 'track' | 'turn' | 'drop' | 'special' | 'finish';

export interface OffsetMm {
  dxMm: number;
  dyMm: number;
}

export interface PortSpec {
  id: string;
  kind: 'inlet' | 'outlet';
  dxMm: number;
  dyMm: number;
  /** Unit-ish flow direction vector in XY plane */
  dirX: number;
  dirY: number;
}

export interface PieceCatalogItem {
  id: PieceType;
  name: string;
  shortName: string;
  category: PieceCategory;
  description: string;
  defaultColor: string;
  /**
   * Relative Skadis slot coordinates (mm) used by this piece's hooks.
   * Every offset MUST satisfy dxMm % 20 === 0, dyMm % 20 === 0,
   * and ((dxMm/20) + (dyMm/20)) % 2 === 0 so it aligns on any valid Skadis slot.
   */
  hookOffsets: OffsetMm[];
  /**
   * Entry/exit ports relative to the anchor slot (0,0).
   * All port offsets also sit on the even-parity 20mm Skadis lattice
   * so adjacent pieces snap seamlessly port-to-port without hook collisions.
   */
  ports: PortSpec[];
  /** Approximate 2D footprint in mm relative to anchor for collision checks */
  boundsMm: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  };
  canMirror: boolean;
}

export const PLA_COLORS = [
  { name: 'Coral Red', hex: '#F25C54' },
  { name: 'Tangerine', hex: '#FF8C42' },
  { name: 'Mustard', hex: '#F6BD60' },
  { name: 'Mint Green', hex: '#2EC4B6' },
  { name: 'Sky Blue', hex: '#3A86FF' },
  { name: 'Lavender', hex: '#8338EC' },
  { name: 'Bubblegum', hex: '#FF5D8F' },
  { name: 'Chalk White', hex: '#F1F5F9' },
  { name: 'Charcoal', hex: '#334155' },
] as const;

export const PIECE_CATALOG: Record<PieceType, PieceCatalogItem> = {
  start_funnel: {
    id: 'start_funnel',
    name: 'Start Funnel',
    shortName: 'Start',
    category: 'start',
    description: 'Wide flared starter cradle that launches 16 mm (and smaller) marbles smoothly onto a track.',
    defaultColor: '#F25C54',
    hookOffsets: [
      { dxMm: 20, dyMm: 20 },
      { dxMm: 40, dyMm: 0 },
    ],
    ports: [
      { id: 'out', kind: 'outlet', dxMm: 60, dyMm: -20, dirX: 0.98, dirY: -0.2 },
    ],
    boundsMm: { minX: -24, maxX: 60, minY: -26, maxY: 42 },
    canMirror: true,
  },
  straight_short: {
    id: 'straight_short',
    name: 'Straight Slope (Short)',
    shortName: 'Short Rail',
    category: 'track',
    description: '100 mm sloped track rail (11.3° grade) for smooth momentum.',
    defaultColor: '#3A86FF',
    hookOffsets: [
      { dxMm: 20, dyMm: 20 },
      { dxMm: 80, dyMm: 0 },
    ],
    ports: [
      { id: 'in', kind: 'inlet', dxMm: 0, dyMm: 0, dirX: 0.98, dirY: -0.2 },
      { id: 'out', kind: 'outlet', dxMm: 100, dyMm: -20, dirX: 0.98, dirY: -0.2 },
    ],
    boundsMm: { minX: -4, maxX: 100, minY: -26, maxY: 32 },
    canMirror: true,
  },
  straight_medium: {
    id: 'straight_medium',
    name: 'Straight Slope (Medium)',
    shortName: 'Med Rail',
    category: 'track',
    description: '200 mm sloped track rail (11.3° grade) spanning 3 Skadis hooks.',
    defaultColor: '#2EC4B6',
    hookOffsets: [
      { dxMm: 20, dyMm: 20 },
      { dxMm: 80, dyMm: 0 },
      { dxMm: 180, dyMm: -20 },
    ],
    ports: [
      { id: 'in', kind: 'inlet', dxMm: 0, dyMm: 0, dirX: 0.98, dirY: -0.2 },
      { id: 'out', kind: 'outlet', dxMm: 200, dyMm: -40, dirX: 0.98, dirY: -0.2 },
    ],
    boundsMm: { minX: -4, maxX: 200, minY: -46, maxY: 32 },
    canMirror: true,
  },
  straight_long: {
    id: 'straight_long',
    name: 'Straight Slope (Long)',
    shortName: 'Long Rail',
    category: 'track',
    description: '300 mm long sloped track rail (11.3° grade) for sweeping runs.',
    defaultColor: '#3A86FF',
    hookOffsets: [
      { dxMm: 20, dyMm: 20 },
      { dxMm: 120, dyMm: 0 },
      { dxMm: 220, dyMm: -20 },
      { dxMm: 280, dyMm: -40 },
    ],
    ports: [
      { id: 'in', kind: 'inlet', dxMm: 0, dyMm: 0, dirX: 0.98, dirY: -0.2 },
      { id: 'out', kind: 'outlet', dxMm: 300, dyMm: -60, dirX: 0.98, dirY: -0.2 },
    ],
    boundsMm: { minX: -4, maxX: 300, minY: -66, maxY: 32 },
    canMirror: true,
  },
  steep_ramp: {
    id: 'steep_ramp',
    name: 'Steep Accelerator',
    shortName: 'Steep Ramp',
    category: 'track',
    description: '26.6° booster ramp to build speed before long stretches or turns.',
    defaultColor: '#FF8C42',
    hookOffsets: [
      { dxMm: 20, dyMm: 20 },
      { dxMm: 60, dyMm: -20 },
    ],
    ports: [
      { id: 'in', kind: 'inlet', dxMm: 0, dyMm: 0, dirX: 0.89, dirY: -0.45 },
      { id: 'out', kind: 'outlet', dxMm: 80, dyMm: -40, dirX: 0.89, dirY: -0.45 },
    ],
    boundsMm: { minX: -4, maxX: 80, minY: -46, maxY: 32 },
    canMirror: true,
  },
  wave_rail: {
    id: 'wave_rail',
    name: 'Wave Roller',
    shortName: 'Wave Rail',
    category: 'track',
    description: '200 mm undulating roller-coaster rail with smooth flowing hills and dips.',
    defaultColor: '#2EC4B6',
    hookOffsets: [
      { dxMm: 20, dyMm: 20 },
      { dxMm: 80, dyMm: 0 },
      { dxMm: 180, dyMm: -20 },
    ],
    ports: [
      { id: 'in', kind: 'inlet', dxMm: 0, dyMm: 0, dirX: 0.98, dirY: -0.2 },
      { id: 'out', kind: 'outlet', dxMm: 200, dyMm: -40, dirX: 0.98, dirY: -0.2 },
    ],
    boundsMm: { minX: -4, maxX: 200, minY: -48, maxY: 32 },
    canMirror: true,
  },
  speed_dip: {
    id: 'speed_dip',
    name: 'Swoop Speed Dip',
    shortName: 'Speed Dip',
    category: 'track',
    description: '160 mm swooping drop-and-glide accelerator curve for fast transitions.',
    defaultColor: '#FF8C42',
    hookOffsets: [
      { dxMm: 20, dyMm: 20 },
      { dxMm: 80, dyMm: 0 },
      { dxMm: 140, dyMm: -20 },
    ],
    ports: [
      { id: 'in', kind: 'inlet', dxMm: 0, dyMm: 0, dirX: 0.98, dirY: -0.2 },
      { id: 'out', kind: 'outlet', dxMm: 160, dyMm: -40, dirX: 0.98, dirY: -0.2 },
    ],
    boundsMm: { minX: -4, maxX: 160, minY: -46, maxY: 32 },
    canMirror: true,
  },
  switchback_180: {
    id: 'switchback_180',
    name: '180° Switchback Turn',
    shortName: 'Switchback',
    category: 'turn',
    description: 'Banked U-turn bowl that reverses marble direction while dropping 40 mm.',
    defaultColor: '#F6BD60',
    hookOffsets: [
      { dxMm: 20, dyMm: 20 },
      { dxMm: 40, dyMm: 0 },
      { dxMm: 20, dyMm: -20 },
    ],
    ports: [
      { id: 'in', kind: 'inlet', dxMm: 0, dyMm: 0, dirX: 1, dirY: -0.15 },
      { id: 'out', kind: 'outlet', dxMm: 0, dyMm: -40, dirX: -1, dirY: -0.15 },
    ],
    boundsMm: { minX: -4, maxX: 56, minY: -48, maxY: 32 },
    canMirror: true,
  },
  vertical_drop: {
    id: 'vertical_drop',
    name: 'Vertical Drop Chute',
    shortName: 'Drop Chute',
    category: 'drop',
    description: 'Front-slotted vertical chute (80 mm) keeping marbles visible as they fall.',
    defaultColor: '#8338EC',
    hookOffsets: [
      { dxMm: -20, dyMm: -20 },
      { dxMm: 20, dyMm: -20 },
    ],
    ports: [
      { id: 'in', kind: 'inlet', dxMm: 0, dyMm: 0, dirX: 0, dirY: -1 },
      { id: 'out', kind: 'outlet', dxMm: 0, dyMm: -80, dirX: 0, dirY: -1 },
    ],
    boundsMm: { minX: -28, maxX: 28, minY: -80, maxY: 4 },
    canMirror: false,
  },
  drop_in_elbow: {
    id: 'drop_in_elbow',
    name: 'Drop-In Elbow',
    shortName: 'Drop-In',
    category: 'turn',
    description: 'Smooth quarter-circle transition from vertical drop onto a sloped rail.',
    defaultColor: '#FF5D8F',
    hookOffsets: [
      { dxMm: -20, dyMm: -20 },
      { dxMm: 20, dyMm: -20 },
      { dxMm: 40, dyMm: -40 },
    ],
    ports: [
      { id: 'in', kind: 'inlet', dxMm: 0, dyMm: 0, dirX: 0, dirY: -1 },
      { id: 'out', kind: 'outlet', dxMm: 60, dyMm: -60, dirX: 0.98, dirY: -0.2 },
    ],
    boundsMm: { minX: -28, maxX: 60, minY: -66, maxY: 4 },
    canMirror: true,
  },
  drop_out_elbow: {
    id: 'drop_out_elbow',
    name: 'Drop-Out Elbow',
    shortName: 'Drop-Out',
    category: 'turn',
    description: 'Captures a rolling marble from a rail and sends it straight down.',
    defaultColor: '#FF5D8F',
    hookOffsets: [
      { dxMm: 20, dyMm: 20 },
      { dxMm: 40, dyMm: 0 },
    ],
    ports: [
      { id: 'in', kind: 'inlet', dxMm: 0, dyMm: 0, dirX: 0.98, dirY: -0.2 },
      { id: 'out', kind: 'outlet', dxMm: 40, dyMm: -40, dirX: 0, dirY: -1 },
    ],
    boundsMm: { minX: -4, maxX: 56, minY: -44, maxY: 32 },
    canMirror: true,
  },
  zigzag_drop: {
    id: 'zigzag_drop',
    name: 'S-Curve Zig-Zag Drop',
    shortName: 'Zig-Zag',
    category: 'drop',
    description: 'Compact back-and-forth deceleration drop chute for tight vertical runs.',
    defaultColor: '#2EC4B6',
    hookOffsets: [
      { dxMm: 20, dyMm: 20 },
      { dxMm: 40, dyMm: 0 },
      { dxMm: 0, dyMm: -40 },
      { dxMm: 40, dyMm: -40 },
    ],
    ports: [
      { id: 'in', kind: 'inlet', dxMm: 0, dyMm: 0, dirX: 0.9, dirY: -0.3 },
      { id: 'out', kind: 'outlet', dxMm: 0, dyMm: -80, dirX: 0.9, dirY: -0.3 },
    ],
    boundsMm: { minX: -28, maxX: 58, minY: -88, maxY: 32 },
    canMirror: true,
  },
  y_splitter: {
    id: 'y_splitter',
    name: 'Y-Splitter',
    shortName: 'Splitter',
    category: 'special',
    description: 'Clean center-ridge diverter that splits vertical drops left or right.',
    defaultColor: '#8338EC',
    hookOffsets: [
      { dxMm: -20, dyMm: -20 },
      { dxMm: 20, dyMm: -20 },
      { dxMm: 0, dyMm: -40 },
    ],
    ports: [
      { id: 'in', kind: 'inlet', dxMm: 0, dyMm: 0, dirX: 0, dirY: -1 },
      { id: 'out_left', kind: 'outlet', dxMm: -60, dyMm: -60, dirX: -0.95, dirY: -0.3 },
      { id: 'out_right', kind: 'outlet', dxMm: 60, dyMm: -60, dirX: 0.95, dirY: -0.3 },
    ],
    boundsMm: { minX: -60, maxX: 60, minY: -66, maxY: 4 },
    canMirror: false,
  },
  jump_ramp: {
    id: 'jump_ramp',
    name: 'Jump Ramp',
    shortName: 'Jump',
    category: 'special',
    description: 'Smooth ski-jump kicker that launches marbles cleanly across an air gap.',
    defaultColor: '#FF5D8F',
    hookOffsets: [
      { dxMm: 20, dyMm: 20 },
      { dxMm: 60, dyMm: 20 },
    ],
    ports: [
      { id: 'in', kind: 'inlet', dxMm: 0, dyMm: 0, dirX: 0.98, dirY: -0.2 },
    ],
    boundsMm: { minX: -4, maxX: 82, minY: -22, maxY: 32 },
    canMirror: true,
  },
  catch_hopper: {
    id: 'catch_hopper',
    name: 'Jump Catch',
    shortName: 'Catch',
    category: 'special',
    description: 'Wide flared aerial receiver scoop that catches jumped marbles onto a rail.',
    defaultColor: '#F25C54',
    hookOffsets: [
      { dxMm: 20, dyMm: 20 },
      { dxMm: 80, dyMm: 0 },
    ],
    ports: [
      { id: 'in', kind: 'inlet', dxMm: 0, dyMm: 0, dirX: 0.9, dirY: -0.35 },
      { id: 'out', kind: 'outlet', dxMm: 100, dyMm: -20, dirX: 0.98, dirY: -0.2 },
    ],
    boundsMm: { minX: -20, maxX: 102, minY: -26, maxY: 32 },
    canMirror: true,
  },
  finish_tray: {
    id: 'finish_tray',
    name: 'Finish Catch Tray',
    shortName: 'Catch Tray',
    category: 'finish',
    description: 'Cushioned collector tray that catches and holds up to 8 marbles.',
    defaultColor: '#F6BD60',
    hookOffsets: [
      { dxMm: 20, dyMm: 20 },
      { dxMm: 60, dyMm: 20 },
      { dxMm: 100, dyMm: 20 },
    ],
    ports: [
      { id: 'in', kind: 'inlet', dxMm: 0, dyMm: 0, dirX: 0.98, dirY: -0.2 },
    ],
    boundsMm: { minX: -4, maxX: 138, minY: -18, maxY: 32 },
    canMirror: true,
  },
};

export const PIECE_LIST: PieceCatalogItem[] = Object.values(PIECE_CATALOG);

export function getTransformedHookOffsets(type: PieceType, mirrored: boolean): OffsetMm[] {
  const item = PIECE_CATALOG[type];
  const sx = mirrored && item.canMirror ? -1 : 1;
  return item.hookOffsets.map((h) => ({
    dxMm: h.dxMm * sx,
    dyMm: h.dyMm,
  }));
}

export function getTransformedPorts(type: PieceType, mirrored: boolean): PortSpec[] {
  const item = PIECE_CATALOG[type];
  const sx = mirrored && item.canMirror ? -1 : 1;
  return item.ports.map((p) => ({
    ...p,
    dxMm: p.dxMm * sx,
    dirX: p.dirX * sx,
  }));
}
