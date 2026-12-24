import { DesignDocument } from './serializer';

export interface StarterTemplate {
  id: string;
  name: string;
  description: string;
  doc: DesignDocument;
}

export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    id: 'classic-switchback',
    name: 'Grand Skadis Showcase',
    description: 'Two large 76×56 cm boards featuring every track piece: wave roller, Y-splitter, speed dip, 180° switchback, jump & catch, zig-zag, vertical drop, and elbows.',
    doc: {
      version: 1,
      name: 'Grand Skadis Showcase',
      marbleDiameterMm: 16,
      mountMode: 'separate_clips',
      fitTolerance: 'standard',
      boards: [
        { id: 'board-1', size: '76x56', xMm: 0, yMm: 0, finish: 'birch' },
        { id: 'board-2', size: '76x56', xMm: 760, yMm: 0, finish: 'birch' },
      ],
      pieces: [
        // Entry run across top-center into Y-Splitter
        { id: 'p-1', type: 'start_funnel', xMm: 380, yMm: 510, mirrored: false, color: '#F25C54' },
        { id: 'p-2', type: 'wave_rail', xMm: 440, yMm: 490, mirrored: false, color: '#2EC4B6' },
        { id: 'p-3', type: 'straight_medium', xMm: 640, yMm: 450, mirrored: false, color: '#3A86FF' },
        { id: 'p-4', type: 'drop_out_elbow', xMm: 840, yMm: 410, mirrored: false, color: '#FF5D8F' },
        { id: 'p-5', type: 'y_splitter', xMm: 880, yMm: 370, mirrored: false, color: '#8338EC' },

        // Left lane (Board 1): Long Rail -> Speed Dip -> Short Rail -> Switchback -> Steep Ramp -> Jump -> Catch -> Finish
        { id: 'p-6', type: 'straight_long', xMm: 820, yMm: 310, mirrored: true, color: '#3A86FF' },
        { id: 'p-7', type: 'speed_dip', xMm: 520, yMm: 250, mirrored: true, color: '#FF8C42' },
        { id: 'p-8', type: 'straight_short', xMm: 360, yMm: 210, mirrored: true, color: '#2EC4B6' },
        { id: 'p-9', type: 'switchback_180', xMm: 260, yMm: 190, mirrored: true, color: '#F6BD60' },
        { id: 'p-10', type: 'steep_ramp', xMm: 260, yMm: 150, mirrored: false, color: '#FF8C42' },
        { id: 'p-11', type: 'jump_ramp', xMm: 340, yMm: 110, mirrored: false, color: '#FF5D8F' },
        { id: 'p-12', type: 'catch_hopper', xMm: 480, yMm: 90, mirrored: false, color: '#F25C54' },
        { id: 'p-13', type: 'finish_tray', xMm: 580, yMm: 70, mirrored: false, color: '#F6BD60' },

        // Right lane (Board 2): Zig-Zag Drop -> Drop-Out Elbow -> Vertical Drop -> Drop-In Elbow -> Finish
        { id: 'p-14', type: 'zigzag_drop', xMm: 940, yMm: 310, mirrored: false, color: '#2EC4B6' },
        { id: 'p-15', type: 'drop_out_elbow', xMm: 940, yMm: 230, mirrored: false, color: '#FF5D8F' },
        { id: 'p-16', type: 'vertical_drop', xMm: 980, yMm: 190, mirrored: false, color: '#8338EC' },
        { id: 'p-17', type: 'drop_in_elbow', xMm: 980, yMm: 110, mirrored: false, color: '#3A86FF' },
        { id: 'p-18', type: 'finish_tray', xMm: 1040, yMm: 50, mirrored: false, color: '#F6BD60' },
      ],
    },
  },
  {
    id: 'twin-splitter',
    name: 'Twin-Track Splitter',
    description: 'Large 76×56 cm board featuring a vertical chute into a Y-splitter that feeds two mirrored switchback lanes.',
    doc: {
      version: 1,
      name: 'Twin-Track Splitter',
      marbleDiameterMm: 16,
      mountMode: 'separate_clips',
      fitTolerance: 'standard',
      boards: [
        { id: 'board-1', size: '76x56', xMm: 0, yMm: 0, finish: 'white' },
      ],
      pieces: [
        { id: 's-1', type: 'start_funnel', xMm: 260, yMm: 470, mirrored: false, color: '#F25C54' },
        { id: 's-2', type: 'drop_out_elbow', xMm: 320, yMm: 450, mirrored: false, color: '#FF8C42' },
        { id: 's-3', type: 'vertical_drop', xMm: 360, yMm: 410, mirrored: false, color: '#8338EC' },
        { id: 's-4', type: 'y_splitter', xMm: 360, yMm: 330, mirrored: false, color: '#F6BD60' },
        { id: 's-5', type: 'straight_medium', xMm: 300, yMm: 270, mirrored: true, color: '#2EC4B6' },
        { id: 's-6', type: 'switchback_180', xMm: 100, yMm: 230, mirrored: true, color: '#FF5D8F' },
        { id: 's-7', type: 'straight_short', xMm: 100, yMm: 190, mirrored: false, color: '#2EC4B6' },
        { id: 's-8', type: 'finish_tray', xMm: 200, yMm: 170, mirrored: false, color: '#F6BD60' },
        { id: 's-9', type: 'straight_medium', xMm: 420, yMm: 270, mirrored: false, color: '#3A86FF' },
        { id: 's-10', type: 'switchback_180', xMm: 620, yMm: 230, mirrored: false, color: '#FF5D8F' },
        { id: 's-11', type: 'straight_short', xMm: 620, yMm: 190, mirrored: true, color: '#3A86FF' },
        { id: 's-12', type: 'finish_tray', xMm: 520, yMm: 170, mirrored: true, color: '#F6BD60' },
      ],
    },
  },
];
