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
    case 'cold':
      return {
        stroke: 'var(--success)',
        badgeClass: 'bg-[var(--down-soft)] text-[var(--success)] border-[var(--down-border)]',
        textClass: 'text-[var(--success)]',
        barClass: 'bg-[var(--success)]'
      };
    case 'warm':
    case 'hot':
      return {
        stroke: 'var(--danger)',
        badgeClass: 'bg-[var(--up-soft)] text-[var(--danger)] border-[var(--up-border)]',
        textClass: 'text-[var(--danger)]',
        barClass: 'bg-[var(--danger)]'
      };
    default:
      return {
        stroke: 'var(--portfolio-link)',
        badgeClass: 'bg-secondary text-foreground border-border',
        textClass: 'text-foreground',
        barClass: 'bg-[var(--portfolio-link)]'
      };
  }
}
