import { STAGE_PCTS } from './processing/stages';

export type NotanLevels = 0 | 2 | 3 | 4;

export interface Transform {
  scale: number;
  x: number;
  y: number;
}

export interface SessionSettings {
  imageId: string;
  blurPct: number;
  grayscale: boolean;
  notanLevels: NotanLevels;
  gridOn: boolean;
  transform: Transform;
}

export function initialSettings(imageId: string): SessionSettings {
  return {
    imageId,
    blurPct: STAGE_PCTS[0],
    grayscale: false,
    notanLevels: 0,
    gridOn: false,
    transform: { scale: 1, x: 0, y: 0 },
  };
}

export function cycleNotan(levels: NotanLevels): NotanLevels {
  switch (levels) {
    case 0: return 2;
    case 2: return 3;
    case 3: return 4;
    case 4: return 0;
  }
}
