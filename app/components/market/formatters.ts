import { isNil, isNumber } from 'lodash';
import type { HotSectorItem, SectorPeriod, SentimentLevel } from '@/app/lib/market/types';

function toNum(val: unknown): number | null {
  if (isNil(val) || val === '' || val === '---') return null;
  const n = isNumber(val) ? val : Number(val);
  return Number.isFinite(n) ? n : null;
}

export function formatSignedPct(val: unknown, digits = 2): string {
  const n = toNum(val);
  if (isNil(n)) return '--';
  return `${n > 0 ? '+' : ''}${n.toFixed(digits)}%`;
}

export function formatSignedYi(yuan: unknown, digits = 2): string {
  const n = toNum(yuan);
  if (isNil(n)) return '--';
  const abs = Math.abs(n);
  const sign = n > 0 ? '+' : n < 0 ? '-' : '';
  if (abs >= 1e8) {
    const yi = abs / 1e8;
    const d = yi >= 100 ? 1 : digits;
    return `${sign}${yi.toFixed(d)}亿`;
  }
  if (abs >= 1e4) {
    return `${sign}${Math.round(abs / 1e4)}万`;
  }
  return `${sign}${Math.round(abs)}`;
}

export function formatTurnoverAmount(yuan: unknown): string {
  const n = toNum(yuan);
  if (isNil(n) || n <= 0) return '--';
  if (n >= 1e12) {
    return `${(n / 1e12).toFixed(2)}万亿`;
  }
  if (n >= 1e8) {
    return `${Math.round(n / 1e8).toLocaleString('zh-CN')}亿`;
  }
  return `${Math.round(n / 1e4).toLocaleString('zh-CN')}万`;
}

export function getFinColorClass(val: unknown): string {
  const n = toNum(val);
  if (isNil(n) || n === 0) return 'text-muted-foreground';
  return n > 0 ? 'text-[var(--danger)]' : 'text-[var(--success)]';
}

export function getSectorPeriodMetrics(sector: HotSectorItem, period: SectorPeriod) {
  if (period === '5d') {
    return {
      changePct: sector.changePct5d,
      mainNetInflow: sector.mainNetInflow5d,
      mainNetRatio: sector.mainNetRatio5d
    };
  }
  if (period === '10d') {
    return {
      changePct: sector.changePct10d,
      mainNetInflow: sector.mainNetInflow10d,
      mainNetRatio: sector.mainNetRatio10d
    };
  }
  return {
    changePct: sector.changePct1d,
    mainNetInflow: sector.mainNetInflow1d,
    mainNetRatio: sector.mainNetRatio1d
  };
}

export interface SentimentVisualMeta {
  stroke: string;
  badgeClass: string;
  textClass: string;
  barClass: string;
}

export function getSentimentVisualMeta(level: SentimentLevel): SentimentVisualMeta {
  switch (level) {
    case 'ice':
      return {
        stroke: '#38bdf8',
        badgeClass: 'bg-sky-500/12 text-sky-600 dark:text-sky-400 border-sky-500/25',
        textClass: 'text-sky-600 dark:text-sky-400',
        barClass: 'bg-sky-500'
      };
    case 'cold':
      return {
        stroke: 'var(--success)',
        badgeClass: 'bg-emerald-500/12 text-[var(--success)] border-emerald-500/25',
        textClass: 'text-[var(--success)]',
        barClass: 'bg-[var(--success)]'
      };
    case 'warm':
      return {
        stroke: '#f59e0b',
        badgeClass: 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/25',
        textClass: 'text-amber-600 dark:text-amber-400',
        barClass: 'bg-amber-500'
      };
    case 'hot':
      return {
        stroke: 'var(--danger)',
        badgeClass: 'bg-rose-500/12 text-[var(--danger)] border-rose-500/25',
        textClass: 'text-[var(--danger)]',
        barClass: 'bg-[var(--danger)]'
      };
    default:
      return {
        stroke: 'var(--primary)',
        badgeClass: 'bg-primary/12 text-primary border-primary/25',
        textClass: 'text-primary',
        barClass: 'bg-primary'
      };
  }
}
