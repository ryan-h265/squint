import { STAGE_PCTS } from './processing/stages';

export type NotanLevels = 0 | 2 | 3 | 4;
export type GridLines = 0 | 3 | 4 | 6;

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
  gridLines: GridLines;
  transform: Transform;
}

export function initialSettings(imageId: string): SessionSettings {
  return {
    imageId,
    blurPct: STAGE_PCTS[0],
    grayscale: false,
    notanLevels: 0,
    gridLines: 0,
    transform: { scale: 1, x: 0, y: 0 },
  };
}
