import { describe, expect, it } from 'vitest';
import { groupTimes, zoomOn } from './walkthrough';

describe('groupTimes', () => {
  it('runs one group at a time, with a pause between groups', () => {
    const items = [{ g: 'a' }, { g: 'a' }, { g: 'b' }];
    const t = groupTimes(items, (x) => x.g, { start: 0, stagger: 0.5, pause: 1 });
    expect(t.delays).toEqual([0, 0.5, 2]);
    expect(t.group('a')).toEqual({ key: 'a', n: 2, start: 0 });
    expect(t.group('b')).toEqual({ key: 'b', n: 1, start: 2 });
  });
});

describe('zoomOn', () => {
  it('moves the point to the target at the given scale', () => {
    expect(zoomOn({ x: 100, y: 50 }, { x: 120, y: 165 }, 2)).toBe('translate(-80px, 65px) scale(2)');
  });
});
