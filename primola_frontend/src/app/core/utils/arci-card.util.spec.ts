import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  getCurrentArciSocialYear,
  getArciExpiryDate,
  getSelectableArciYears
} from './arci-card.util';

describe('arci-card.util', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('getCurrentArciSocialYear', () => {
    it('should return YYYY/(YYYY+1) starting October 1st', () => {
      expect(getCurrentArciSocialYear(new Date('2026-10-01T12:00:00Z'))).toBe('2026/2027');
      expect(getCurrentArciSocialYear(new Date('2026-12-24T12:00:00Z'))).toBe('2026/2027');
    });

    it('should return (YYYY-1)/YYYY from January 1st through September 30th', () => {
      expect(getCurrentArciSocialYear(new Date('2026-09-30T12:00:00Z'))).toBe('2025/2026');
      expect(getCurrentArciSocialYear(new Date('2026-01-15T12:00:00Z'))).toBe('2025/2026');
    });
  });

  describe('getArciExpiryDate', () => {
    it('should always resolve to YYYY-09-30 of the ending social year', () => {
      expect(getArciExpiryDate('2026/2027')).toBe('2027-09-30');
      expect(getArciExpiryDate('2025/2026')).toBe('2026-09-30');
    });
  });

  describe('getSelectableArciYears', () => {
    it('should return a list of social years including the current social year', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-10-15T12:00:00Z'));

      const years = getSelectableArciYears();
      expect(years).toContain('2026/2027');
      expect(years.every(y => /^\d{4}\/\d{4}$/.test(y))).toBe(true);
    });
  });
});
