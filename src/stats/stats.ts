import type { SessionRecord } from '../types';

export interface HeatmapDay {
  date: string;
  litSessionCount: number;
}

export function computeHeatmap(_history: SessionRecord[]): HeatmapDay[] {
  throw new Error('Not implemented');
}

export function computeStreak(_history: SessionRecord[]): {
  current: number;
  longest: number;
} {
  throw new Error('Not implemented');
}
