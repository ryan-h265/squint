import { describe, it, expect } from 'vitest';
import { gridPathData } from '../src/ui/viewport';

describe('gridPathData', () => {
  it('returns empty paths when grid is off', () => {
    expect(gridPathData(0)).toEqual({ main: '', sub: '' });
  });

  it('draws main lines at integer positions', () => {
    expect(gridPathData(3).main).toBe('M1 0V3 M0 1H3 M2 0V3 M0 2H3');
  });

  it('draws sub lines at half-cell positions, skipping integers', () => {
    const { sub } = gridPathData(4);
    expect(sub).toBe(
      'M0.5 0V4 M0 0.5H4 M1.5 0V4 M0 1.5H4 M2.5 0V4 M0 2.5H4 M3.5 0V4 M0 3.5H4',
    );
  });

  it('doubles the effective density for every grid size', () => {
    for (const lines of [3, 4, 6] as const) {
      const { main, sub } = gridPathData(lines);
      // main: lines-1 divisions each way; sub: lines half-cell divisions each way
      expect(main.split(' M').length).toBe((lines - 1) * 2);
      expect(sub.split(' M').length).toBe(lines * 2);
    }
  });
});
