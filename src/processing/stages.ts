export const STAGE_PCTS: readonly number[] = [4, 2, 1, 0.5, 0];
export const SLIDER_MAX_PCT = 5;

export function blurPxFor(pct: number, longestSidePx: number): number {
  return (pct / 100) * longestSidePx;
}

export function activeStageIndex(blurPct: number): number | null {
  const i = STAGE_PCTS.findIndex((p) => Math.abs(p - blurPct) < 1e-9);
  return i === -1 ? null : i;
}
