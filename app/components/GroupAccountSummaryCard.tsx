'use client';

import * as React from 'react';
import { isArray, isFunction } from 'lodash';
import { useIsMobile } from '@/app/hooks/useIsMobile';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { earningsClass, formatEarnings, formatMoney } from '@/lib/utils';

export interface SparklinePoint {
  earnings?: number | string;
  value?: number | string;
  [key: string]: any;
}

export interface GroupAccountSummaryCardProps {
  onActivate?: () => void;
  groupName?: string;
  totalAsset?: number | null;
  holdingReturn?: number | null;
  holdingReturnPercent?: number;
  accountReturn?: number | null;
  accountReturnPercent?: number;
  hasAnyTodayData?: boolean;
  accountReturnLabel: string;
  upCount?: number;
  downCount?: number;
  sparkSeries?: SparklinePoint[];
  masked?: boolean;
}

function Sparkline({ series, className = '' }: { series?: SparklinePoint[]; className?: string }) {
  if (!isArray(series) || series.length < 2) return null;
  const values = series.map((p) => Number(p?.earnings ?? p?.value)).filter((n) => Number.isFinite(n));
  if (values.length < 2) return null;
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const w = 96;
  const h = 40;
  const pad = 2;
  const innerW = w - 2 * pad;
  const innerH = h - 2 * pad;
  const pts = series.map((p, i) => {
    const v = Number(p?.earnings ?? p?.value);
    const t = series.length > 1 ? i / (series.length - 1) : 0;
    const x = pad + t * innerW;
    const y = pad + (1 - (v - min) / (max - min)) * innerH;
    return `${i === 0 ? 'M' : 'L'} ${x} ${y}`;
  });
  const last = values[values.length - 1];
  const first = values[0];
  const stroke = last >= first ? 'var(--danger)' : 'var(--success)';
  return (
    <svg width={w} height={h} className={className} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <path d={pts.join(' ')} fill="none" stroke={stroke} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export default function GroupAccountSummaryCard({
  onActivate,
  groupName,
  totalAsset,
  holdingReturn,
  holdingReturnPercent,
  accountReturn,
  accountReturnPercent,
  hasAnyTodayData = false,
  accountReturnLabel,
  upCount = 0,
  downCount = 0,
  sparkSeries = [],
  masked = false
}: GroupAccountSummaryCardProps) {
  const isMobile = useIsMobile();
  const interactive = isFunction(onActivate);

  return (
    <div
      className="glass card"
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={interactive ? `切换到${groupName || '分组'}` : undefined}
      onClick={interactive ? () => onActivate() : undefined}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onActivate();
              }
            }
          : undefined
      }
      style={{
        marginBottom: 8,
        padding: isMobile ? '12px 14px' : '14px 16px',
        background: 'var(--card)',
        borderRadius: 12,
        border: '1px solid var(--border)',
        cursor: interactive ? 'pointer' : undefined,
        outlineOffset: interactive ? 2 : undefined
      }}
    >
      <div className="flex items-center justify-between mb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-semibold text-base truncate text-foreground">{groupName}</span>
        </div>
        {!masked && (
          <div className="flex items-center gap-2.5 shrink-0 text-sm tabular-nums font-medium">
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="up">
                  {upCount}
                  <span className="ml-0.5">▲</span>
                </span>
              </TooltipTrigger>
              <TooltipContent>
                <p>当日收益为正</p>
              </TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="down">
                  {downCount}
                  <span className="ml-0.5">▼</span>
                </span>
              </TooltipTrigger>
              <TooltipContent>
                <p>当日收益为负</p>
              </TooltipContent>
            </Tooltip>
          </div>
        )}
      </div>

      <div className="flex justify-between items-end mb-2">
        <div>
          <div className="text-sm font-medium text-muted-foreground mb-0.5">账户资产</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-foreground">
            {masked ? <span className="mask-text">******</span> : totalAsset == null ? '—' : formatMoney(totalAsset)}
          </div>
        </div>
        {!masked && sparkSeries.length > 1 && (
          <div className="text-right text-xs text-muted-foreground">
            <Sparkline series={sparkSeries} />
            累计收益 · {sparkSeries.length} 天
          </div>
        )}
      </div>

      <div className="flex justify-between gap-2.5 md:gap-4">
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium text-muted-foreground mb-0.5">持有收益</div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={`text-lg font-semibold tabular-nums ${earningsClass(holdingReturn, masked)}`}>
              {masked ? '******' : formatEarnings(holdingReturn)}
            </span>
            {!masked && holdingReturnPercent != null && (
              <span className={`text-xs tabular-nums ${earningsClass(holdingReturnPercent)}`}>
                {formatEarnings(holdingReturnPercent, false, true)}
              </span>
            )}
          </div>
        </div>
        <div className="flex-1 min-w-0 text-right">
          <div className="text-sm font-medium text-muted-foreground mb-0.5">{accountReturnLabel}</div>
          <div className="flex items-center gap-1.5 flex-wrap justify-end">
            <span className={`text-lg font-semibold tabular-nums ${earningsClass(accountReturn, masked)}`}>
              {masked ? '******' : hasAnyTodayData ? formatEarnings(accountReturn) : '—'}
            </span>
            {!masked && hasAnyTodayData && accountReturnPercent != null && (
              <span className={`text-xs tabular-nums ${earningsClass(accountReturnPercent)}`}>
                {formatEarnings(accountReturnPercent, false, true)}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
