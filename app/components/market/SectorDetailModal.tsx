'use client';

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle, Flame, PlusCircle, Search, X } from 'lucide-react';
import { isNil, isObject } from 'lodash';
import { cn } from '@/lib/utils';
import { useIsMobile } from '@/app/hooks/useIsMobile';
import { useStorageStore } from '@/app/stores';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Drawer, DrawerClose, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchSectorDetailClient } from '@/app/lib/market/client';
import * as qk from '@/app/lib/query-keys';
import type { HotSectorItem, SectorCategory } from '@/app/lib/market/types';
import { formatSignedPct, formatSignedYi, getFinColorClass } from './formatters';
import HelpTip from './HelpTip';

export interface SectorDetailModalProps {
  code?: string;
  name?: string;
  type?: SectorCategory;
  initialSector?: HotSectorItem | null;
  onAddFund?: (fund: { code: string; name: string }) => void;
  onClose: () => void;
}

type ChannelFilter = 'all' | 'otc' | 'etf';
type FundSortKey = 'match' | 'change';

function buildSectorPlainSummary(sector: HotSectorItem): string {
  const p1 = sector.changePct1d;
  const p5 = sector.changePct5d;
  const flow1 = sector.mainNetInflow1d;

  const parts: string[] = [];
  if (!isNil(p1)) {
    if (p1 >= 3) parts.push(`今日大涨 ${formatSignedPct(p1)}`);
    else if (p1 > 0) parts.push(`今日上涨 ${formatSignedPct(p1)}`);
    else if (p1 <= -3) parts.push(`今日明显回调 ${formatSignedPct(p1)}`);
    else if (p1 < 0) parts.push(`今日小幅回落 ${formatSignedPct(p1)}`);
  }
  if (!isNil(p5)) {
    if (p5 >= 4) parts.push(`近 5 日延续走强 (${formatSignedPct(p5, 1)})`);
    else if (p5 <= -4) parts.push(`近 5 日偏弱调整 (${formatSignedPct(p5, 1)})`);
    else parts.push(`近 5 日相对平稳 (${formatSignedPct(p5, 1)})`);
  }
  if (!isNil(flow1)) {
    if (flow1 >= 10e8) parts.push(`主力大资金积极流入 ${formatSignedYi(flow1, 1)}`);
    else if (flow1 <= -10e8) parts.push(`主力资金呈净流出 ${formatSignedYi(flow1, 1)}`);
  }
  return parts.length > 0 ? `${parts.join('，')}。` : '以下为按板块跟踪指数与主题关键词匹配出的高相关基金。';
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

  const [channelFilter, setChannelFilter] = useState<ChannelFilter>('all');
  const [sortBy, setSortBy] = useState<FundSortKey>('match');
  const [searchTerm, setSearchTerm] = useState('');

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

  const rawFunds = useMemo(() => data?.relatedFunds || [], [data?.relatedFunds]);

  const counts = useMemo(() => {
    let otc = 0;
    let etf = 0;
    for (const f of rawFunds) {
      if (f.fundChannel === 'etf' || f.isEtf) etf += 1;
      else otc += 1;
    }
    return { all: rawFunds.length, otc, etf };
  }, [rawFunds]);

  const visibleFunds = useMemo(() => {
    let list = rawFunds;
    if (channelFilter === 'otc') {
      list = list.filter((f) => f.fundChannel !== 'etf' && !f.isEtf);
    } else if (channelFilter === 'etf') {
      list = list.filter((f) => f.fundChannel === 'etf' || f.isEtf);
    }

    const q = searchTerm.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (f) =>
          f.name.toLowerCase().includes(q) ||
          f.code.toLowerCase().includes(q) ||
          (f.trackingIndex && f.trackingIndex.toLowerCase().includes(q))
      );
    }

    if (sortBy === 'change') {
      return [...list].sort((a, b) => (b.gszzl ?? -999) - (a.gszzl ?? -999));
    }
    return list;
  }, [rawFunds, channelFilter, searchTerm, sortBy]);

  const bodyContent = (
    <div className="flex flex-col h-[72vh] sm:h-[76vh]">
      {/* 顶部板块多周期全景 */}
      {sector && (
        <div className="p-4 sm:px-6 border-b border-border space-y-3 shrink-0 bg-background/40">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xs bg-secondary text-foreground font-semibold tabular-nums">
                <Flame
                  className={cn('size-3', sector.hotScore >= 75 ? 'text-[var(--danger)]' : 'text-muted-foreground')}
                />
                热度 {sector.hotScore}
              </span>
              {sector.limitUpCount > 0 && (
                <span className="px-2 py-0.5 rounded-xs bg-[var(--up-soft)] text-[var(--danger)] font-medium tabular-nums">
                  {sector.limitUpCount} 家涨停
                </span>
              )}
              {(sector.upCount > 0 || sector.downCount > 0) && (
                <span className="text-muted-foreground tabular-nums">
                  板块内 <strong className="text-[var(--danger)]">{sector.upCount}</strong> 涨 /{' '}
                  <strong className="text-[var(--success)]">{sector.downCount}</strong> 跌
                </span>
              )}
            </div>
            {sector.leaderStock && (
              <span className="text-muted-foreground tabular-nums">
                领涨龙头：<strong className="text-foreground">{sector.leaderStock.name}</strong>{' '}
                <span className={getFinColorClass(sector.leaderStock.changePct)}>
                  {formatSignedPct(sector.leaderStock.changePct)}
                </span>
              </span>
            )}
          </div>

          <p className="text-xs text-muted-foreground m-0 leading-relaxed">{buildSectorPlainSummary(sector)}</p>

          <div className="grid grid-cols-3 gap-2.5">
            {(
              [
                {
                  label: '今日表现',
                  pct: sector.changePct1d,
                  flow: sector.mainNetInflow1d,
                  ratio: sector.mainNetRatio1d
                },
                {
                  label: '近 5 日表现',
                  pct: sector.changePct5d,
                  flow: sector.mainNetInflow5d,
                  ratio: sector.mainNetRatio5d
                },
                {
                  label: '近 10 日表现',
                  pct: sector.changePct10d,
                  flow: sector.mainNetInflow10d,
                  ratio: sector.mainNetRatio10d
                }
              ] as const
            ).map((periodItem) => (
              <div
                key={periodItem.label}
                className="rounded-lg border border-border bg-card px-3 py-2 flex flex-col gap-0.5"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] text-muted-foreground">{periodItem.label}</span>
                  <span className={cn('text-sm sm:text-base font-bold tabular-nums', getFinColorClass(periodItem.pct))}>
                    {formatSignedPct(periodItem.pct)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                  <span>主力流向</span>
                  <span className={cn('font-medium', getFinColorClass(periodItem.flow))}>
                    {formatSignedYi(periodItem.flow, 1)}
                    {!isNil(periodItem.ratio) ? ` (${formatSignedPct(periodItem.ratio, 1)})` : ''}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 关联基金筛选栏 */}
      <div className="px-4 sm:px-6 py-3 border-b border-border/70 flex flex-col sm:flex-row sm:items-center gap-2 shrink-0 bg-card">
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            type="single"
            value={channelFilter}
            onValueChange={(v) => v && setChannelFilter(v as ChannelFilter)}
            className="bg-secondary/70 p-0.5 rounded-md border border-border/70 gap-0.5"
          >
            <ToggleGroupItem
              value="all"
              className="h-7 px-2.5 text-xs rounded-sm border-0 bg-transparent text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-[var(--surface-active)] data-[state=on]:text-foreground cursor-pointer tabular-nums"
            >
              全部 ({counts.all})
            </ToggleGroupItem>
            <ToggleGroupItem
              value="otc"
              className="h-7 px-2.5 text-xs rounded-sm border-0 bg-transparent text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-[var(--surface-active)] data-[state=on]:text-foreground cursor-pointer tabular-nums"
            >
              场外基金 ({counts.otc})
            </ToggleGroupItem>
            <ToggleGroupItem
              value="etf"
              className="h-7 px-2.5 text-xs rounded-sm border-0 bg-transparent text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-[var(--surface-active)] data-[state=on]:text-foreground cursor-pointer tabular-nums"
            >
              场内 ETF ({counts.etf})
            </ToggleGroupItem>
          </ToggleGroup>

          <ToggleGroup
            type="single"
            value={sortBy}
            onValueChange={(v) => v && setSortBy(v as FundSortKey)}
            className="bg-secondary/70 p-0.5 rounded-md border border-border/70 gap-0.5"
          >
            <ToggleGroupItem
              value="match"
              className="h-7 px-2 text-xs rounded-sm border-0 bg-transparent text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-[var(--surface-active)] data-[state=on]:text-foreground cursor-pointer"
            >
              相关度
            </ToggleGroupItem>
            <ToggleGroupItem
              value="change"
              className="h-7 px-2 text-xs rounded-sm border-0 bg-transparent text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-[var(--surface-active)] data-[state=on]:text-foreground cursor-pointer"
            >
              按涨幅
            </ToggleGroupItem>
          </ToggleGroup>
        </div>

        <div className="relative sm:ml-auto sm:w-48">
          <Search className="size-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="筛基金名或代码..."
            className="pl-8 h-8 text-[16PX] md:text-xs bg-background"
          />
        </div>
      </div>

      {/* 关联基金三栏列表（名称与渠道 / 实时估值涨幅与净值 / 操作） */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-3 scrollbar-y-styled">
        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 7 }).map((_, idx) => (
              <Skeleton key={`rel-fund-sk-${idx}`} className="h-14 w-full rounded-lg" />
            ))}
          </div>
        ) : visibleFunds.length > 0 ? (
          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="grid grid-cols-[minmax(0,1fr)_96px_78px] sm:grid-cols-[minmax(0,1fr)_124px_86px] items-center gap-2 px-3.5 py-2 border-b border-border bg-secondary/40 text-[11px] font-semibold text-muted-foreground">
              <span>基金名称 · 渠道 · 跟踪基准</span>
              <span className="text-right">估算涨幅 / 净值</span>
              <span className="text-right">操作</span>
            </div>
            <div className="divide-y divide-border">
              {visibleFunds.map((fund) => {
                const isAdded = addedCodeSet.has(fund.code);
                const isHolding = holdingCodeSet.has(fund.code);
                const isEtf = fund.fundChannel === 'etf' || fund.isEtf;
                const hasLivePct = !isNil(fund.gszzl);

                return (
                  <div
                    key={fund.code}
                    className="grid grid-cols-[minmax(0,1fr)_96px_78px] sm:grid-cols-[minmax(0,1fr)_124px_86px] items-center gap-2 px-3.5 py-2.5 hover:bg-secondary/45 transition-colors"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[13px] font-semibold text-foreground truncate max-w-[230px] sm:max-w-[360px]">
                          {fund.name}
                        </span>
                        <span
                          className={cn(
                            'px-1.5 py-0.5 rounded-xs text-[10px] font-medium shrink-0',
                            isEtf
                              ? 'bg-secondary text-muted-foreground border border-border/70'
                              : 'bg-[var(--primary-soft)] text-[var(--portfolio-link)] border border-[var(--primary-border)]'
                          )}
                        >
                          {isEtf ? '场内ETF' : '场外'}
                        </span>
                        {isHolding && (
                          <span className="px-1.5 py-0.5 rounded-xs text-[10px] font-semibold bg-[var(--up-soft)] text-[var(--danger)] shrink-0">
                            已持有
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                        <span className="font-mono tabular-nums shrink-0">#{fund.code}</span>
                        {fund.trackingIndex ? (
                          <span className="truncate">跟踪：{fund.trackingIndex}</span>
                        ) : (
                          <span className="truncate">主题关键词匹配</span>
                        )}
                      </div>
                    </div>

                    {/* 实时估算涨幅 + 单位净值 */}
                    <div className="text-right tabular-nums">
                      <div
                        className={cn(
                          'text-[13px] font-bold',
                          hasLivePct ? getFinColorClass(fund.gszzl) : 'text-muted-foreground font-normal text-xs'
                        )}
                      >
                        {hasLivePct ? formatSignedPct(fund.gszzl) : '暂无估值'}
                      </div>
                      <div className="text-[11px] text-muted-foreground mt-0.5">
                        {!isNil(fund.dwjz)
                          ? `${fund.dwjz.toFixed(4)}${fund.jzrq ? ` · ${fund.jzrq.slice(5)}` : ''}`
                          : '--'}
                      </div>
                    </div>

                    {/* 加自选操作 */}
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={isAdded || !onAddFund}
                        onClick={(e) => {
                          e.stopPropagation();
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
                            <span>已自选</span>
                          </>
                        ) : (
                          <>
                            <PlusCircle className="size-3.5" />
                            <span>加自选</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="py-12 text-center text-sm text-muted-foreground rounded-lg border border-dashed border-border">
            暂无符合筛选条件的关联基金
          </div>
        )}
      </div>
    </div>
  );

  if (isMobile) {
    return (
      <Drawer open onOpenChange={(v) => !v && onClose()}>
        <DrawerContent className="max-h-[92vh] z-[120]">
          <DrawerHeader className="shrink-0 flex flex-row items-center justify-between gap-2 space-y-0 px-4 pb-3 pt-3 text-left border-b border-border">
            <div className="flex items-center gap-1.5">
              <DrawerTitle className="text-base font-semibold text-foreground">{displayName} · 关联基金</DrawerTitle>
              <HelpTip
                title="场外基金与场内 ETF 有何区别？"
                content="「场外」指支付宝、天天基金等平台直接按净值申购的指数/ETF联接/主题基金；「场内ETF」需通过证券股票账户交易。"
              />
            </div>
            <DrawerClose
              onClick={(e) => e.stopPropagation()}
              className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
            >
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
      <DialogContent overlayClassName="z-[120]" className="sm:max-w-[780px] p-0 overflow-hidden z-[120]">
        <DialogHeader className="shrink-0 flex flex-row items-center justify-between gap-2 space-y-0 px-6 pb-4 pt-5 text-left border-b border-border">
          <div className="flex items-center gap-2">
            <DialogTitle className="text-base font-semibold text-foreground">
              {displayName} · 关联基金与全景
            </DialogTitle>
            <HelpTip
              title="怎么挑选板块关联基金？"
              content="「场外」适合支付宝/天天基金等渠道直接申购的指数或 ETF 联接基金；「场内ETF」需在股票证券账户买卖。右侧实时展示估值涨幅与最新净值，方便横向对比。"
              tip="关闭本窗口后会返回上一级「全部板块」列表，方便继续对比其他板块。"
            />
          </div>
        </DialogHeader>
        {bodyContent}
      </DialogContent>
    </Dialog>
  );
}
