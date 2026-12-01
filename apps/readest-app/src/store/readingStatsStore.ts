import { create } from 'zustand';
import type { ReadingRange } from '@/services/statistics/readingStats';

interface ReadingStatsState {
  range: ReadingRange;
  setRange: (range: ReadingRange) => void;
}

const KEY = 'readingStatsRange';

const initialRange = (): ReadingRange => {
  if (typeof window === 'undefined') return 'week';
  const saved = window.localStorage.getItem(KEY);
  return saved === 'month' || saved === 'year' ? saved : 'week';
};

export const useReadingStatsStore = create<ReadingStatsState>((set) => ({
  range: initialRange(),
  setRange: (range) => {
    if (typeof window !== 'undefined') window.localStorage.setItem(KEY, range);
    set({ range });
  },
}));
