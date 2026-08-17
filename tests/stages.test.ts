import { expect, test } from 'vitest';
import { STAGE_PCTS, SLIDER_MAX_PCT, blurPxFor, activeStageIndex } from '../src/processing/stages';

test('five stages from blurriest to sharp', () => {
  expect(STAGE_PCTS).toEqual([4, 2, 1, 0.5, 0]);
});

test('slider max slightly exceeds the blurriest preset', () => {
  expect(SLIDER_MAX_PCT).toBe(5);
});

test('blur px is percent of longest side', () => {
  expect(blurPxFor(4, 2048)).toBeCloseTo(81.92);
  expect(blurPxFor(0, 2048)).toBe(0);
  expect(blurPxFor(0.5, 1000)).toBeCloseTo(5);
});

test('activeStageIndex matches presets and rejects in-between values', () => {
  expect(activeStageIndex(4)).toBe(0);
  expect(activeStageIndex(0.5)).toBe(3);
  expect(activeStageIndex(0)).toBe(4);
  expect(activeStageIndex(2.3)).toBeNull();
});
