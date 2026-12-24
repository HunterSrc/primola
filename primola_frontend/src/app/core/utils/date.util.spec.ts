import { describe, it, expect, afterEach, vi } from 'vitest';
import { getSelectableYears } from './date.util';

describe('date.util', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('should return years from 2024 up to currentYear + 2 dynamically', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00Z'));

    expect(getSelectableYears()).toEqual([2024, 2025, 2026, 2027, 2028]);
  });

  it('should advance beyond 2028 when current year advances', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2029-03-10T12:00:00Z'));

    const years = getSelectableYears();
    expect(years[0]).toBe(2024);
    expect(years[years.length - 1]).toBe(2031);
    expect(years).toContain(2029);
    expect(years).toContain(2031);
  });

  it('should support custom startYear and futureOffset', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T12:00:00Z'));

    expect(getSelectableYears(2025, 1)).toEqual([2025, 2026, 2027]);
  });
});
