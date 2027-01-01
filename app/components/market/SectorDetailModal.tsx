'use client';

import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle, Flame, PlusCircle, Sparkles, X } from 'lucide-react';
import { isNil, isObject } from 'lodash';
import { cn } from '@/lib/utils';
import { useIsMobile } from '@/app/hooks/useIsMobile';
import { useStorageStore } from '@/app/stores';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Drawer, DrawerClose, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchSectorDetailClient } from '@/app/lib/market/client';
import * as qk from '@/app/lib/query-keys';
import type { HotSectorItem, SectorCategory } from '@/app/lib/market/types';
import { formatSignedPct, formatSignedYi, getFinColorClass } from './formatters';

export interface SectorDetailModalProps {
  code?: string;
  name?: string;
  type?: SectorCategory;
  initialSector?: HotSectorItem | null;
  onAddFund?: (fund: { code: string; name: string }) => void;
  onClose: () => void;
}

export default function SectorDetailModal({
  code,
  name,
  type,
  initialSector,
  onAddFund,
  onClose
}: SectorDetailModalProps) {
  const isMobile = useIsMobile();
  const funds = useStorageStore((s) => s.funds);
  const holdings = useStorageStore((s) => s.holdings);

  const lookupKey = code || name || '';

  const { data, isLoading } = useQuery({
    queryKey: qk.marketSectorDetail(lookupKey, type),
    queryFn: () => fetchSectorDetailClient({ code, name, type, limit: 24 }),
    enabled: Boolean(lookupKey),
    staleTime: 60 * 1000
  });

  const sector = data?.sector || initialSector || null;
  const displayName = sector?.name || name || '板块详情';

  const addedCodeSet = useMemo(() => new Set((funds || []).map((f: any) => String(f?.code || ''))), [funds]);
  const holdingCodeSet = useMemo(() => {
    const set = new Set<string>();
    if (isObject(holdings)) {
      for (const [k, v] of Object.entries(holdings as Record<string, any>)) {
        if (Number(v?.share) > 0) set.add(k);
      }
    }
    return set;
  }, [holdings]);

  const bodyContent = (
    <div className="flex flex-col max-h-[72vh]">
      {/* 多周期快照 */}
      {sector && (
        <div className="p-4 sm:px-6 border-b border-border space-y-3 shrink-0 bg-background/40">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xs bg-secondary text-foreground font-semibold tabular-nums">
                <Flame className="size-3 text-muted-foreground" />
                热度 {sector.hotScore}
              </span>
              {sector.limitUpCount > 0 && (
                <span className="px-2 py-0.5 rounded-xs bg-[var(--up-soft)] text-[var(--danger)] font-medium tabular-nums">
                  {sector.limitUpCount} 家涨停
                </span>
              )}
              {(sector.upCount > 0 || sector.downCount > 0) && (
                <span className="text-muted-foreground tabular-nums">
                  涨 <strong className="text-[var(--danger)]">{sector.upCount}</strong> / 跌{' '}
                  <strong className="text-[var(--success)]">{sector.downCount}</strong>
                </span>
              )}
            </div>
            {sector.leaderStock && (
              <span className="text-muted-foreground tabular-nums">
                领涨：<strong className="text-foreground">{sector.leaderStock.name}</strong>{' '}
                <span className={getFinColorClass(sector.leaderStock.changePct)}>
                  {formatSignedPct(sector.leaderStock.changePct)}
                </span>
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {(
              [
                { label: '今日', pct: sector.changePct1d, flow: sector.mainNetInflow1d, ratio: sector.mainNetRatio1d },
                {
                  label: '近 5 日',
                  pct: sector.changePct5d,
                  flow: sector.mainNetInflow5d,
                  ratio: sector.mainNetRatio5d
                },
                {
                  label: '近 10 日',
                  pct: sector.changePct10d,
                  flow: sector.mainNetInflow10d,
                  ratio: sector.mainNetRatio10d
                }
              ] as const
            ).map((periodItem) => (
              <div
                key={periodItem.label}
                className="rounded-lg border border-border bg-card p-2.5 space-y-1 text-center"
              >
                <div className="text-xs text-muted-foreground">{periodItem.label}</div>
                <div className={cn('text-sm sm:text-base font-bold tabular-nums', getFinColorClass(periodItem.pct))}>
                  {formatSignedPct(periodItem.pct)}
                </div>
                <div className="text-[11px] text-muted-foreground tabular-nums">
                  主力{' '}
                  <span className={cn('font-medium', getFinColorClass(periodItem.flow))}>
                    {formatSignedYi(periodItem.flow, 1)}
                  </span>
                  {!isNil(periodItem.ratio) ? ` (${formatSignedPct(periodItem.ratio, 1)})` : ''}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 关联基金列表 */}
      <div className="flex-1 overflow-y-auto p-4 sm:px-6 space-y-3 scrollbar-y-styled">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <Sparkles className="size-4 text-muted-foreground" />
            <span>关联指数基金 / ETF</span>
          </div>
          {data?.keywords && data.keywords.length > 0 && (
            <span className="text-xs text-muted-foreground truncate max-w-[220px]">
              匹配词：{data.keywords.slice(0, 4).join('、')}
            </span>
          )}
        </div>

        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, idx) => (
              <Skeleton key={`rel-fund-sk-${idx}`} className="h-14 w-full rounded-lg" />
            ))}
          </div>
        ) : data?.relatedFunds && data.relatedFunds.length > 0 ? (
          <div className="divide-y divide-border rounded-xl border border-border bg-card overflow-hidden">
            {data.relatedFunds.map((fund) => {
              const isAdded = addedCodeSet.has(fund.code);
              const isHolding = holdingCodeSet.has(fund.code);
              return (
                <div
                  key={fund.code}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-secondary/40 transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-medium text-foreground truncate">{fund.name}</span>
                      {fund.isEtf && (
                        <span className="px-1.5 py-0.5 rounded-xs text-[10px] font-medium bg-secondary text-muted-foreground">
                          ETF
                        </span>
                      )}
                      {isHolding && (
                        <span className="px-1.5 py-0.5 rounded-xs text-[10px] font-semibold bg-[var(--primary-soft)] text-[var(--portfolio-link)] border border-[var(--primary-border)]">
                          已持有
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span className="font-mono tabular-nums">#{fund.code}</span>
                      {fund.trackingIndex && <span className="truncate">跟踪：{fund.trackingIndex}</span>}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isAdded || !onAddFund}
                    onClick={() => {
                      if (!isAdded && onAddFund) {
                        onAddFund({ code: fund.code, name: fund.name });
                      }
                    }}
                    className={cn(
                      'inline-flex items-center gap-1 px-2.5 py-1 rounded-sm text-xs font-medium transition-colors shrink-0',
                      isAdded
                        ? 'text-muted-foreground bg-secondary cursor-default'
                        : 'text-[var(--portfolio-link)] bg-[var(--primary-soft)] border border-[var(--primary-border)] hover:bg-primary hover:text-primary-foreground cursor-pointer'
                    )}
                  >
                    {isAdded ? (
                      <>
                        <CheckCircle className="size-3.5" />
                        已自选
                      </>
                    ) : (
                      <>
                        <PlusCircle className="size-3.5" />
                        加自选
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-10 text-center text-sm text-muted-foreground rounded-lg border border-dashed border-border">
            暂未在本地基金库中匹配到「{displayName}」的强相关指数基金
          </div>
        )}
      </div>
    </div>
  );

  if (isMobile) {
    return (
      <Drawer open onOpenChange={(v) => !v && onClose()}>
        <DrawerContent className="max-h-[90vh]">
          <DrawerHeader className="shrink-0 flex flex-row items-center justify-between gap-2 space-y-0 px-4 pb-3 pt-3 text-left border-b border-border">
            <DrawerTitle className="text-base font-semibold text-foreground">{displayName} · 关联基金</DrawerTitle>
            <DrawerClose className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors">
              <X className="w-4 h-4" />
            </DrawerClose>
          </DrawerHeader>
          {bodyContent}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-[640px] p-0 overflow-hidden">
        <DialogHeader className="shrink-0 flex flex-row items-center justify-between gap-2 space-y-0 px-6 pb-4 pt-5 text-left border-b border-border">
          <DialogTitle className="text-base font-semibold text-foreground">
            {displayName} · 板块全景与关联基金
          </DialogTitle>
        </DialogHeader>
        {bodyContent}
      </DialogContent>
    </Dialog>
  );
}
