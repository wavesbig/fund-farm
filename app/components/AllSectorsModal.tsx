'use client';

import * as React from 'react';
import { useState, useMemo, useRef, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { isNil, isObject } from 'lodash';
import { ChevronRight, Flame, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useIsMobile } from '../hooks/useIsMobile';
import { useModalStore, useStorageStore } from '../stores';
import { fetchHotSectorsClient } from '../lib/market/client';
import * as qk from '../lib/query-keys';
import type { HotSectorItem, SectorCategory, SectorPeriod, SectorSortKey } from '../lib/market/types';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerClose } from '@/components/ui/drawer';
import { formatSignedPct, formatSignedYi, getFinColorClass, getSectorPeriodMetrics } from './market/formatters';
import HelpTip from './market/HelpTip';

export interface AllSectorsModalProps {
  onClose: () => void;
}

function normalizeInitialType(val: string | undefined): SectorCategory {
  if (val === 'industry_l2' || val === 'concept') return val;
  return 'industry_l1';
}

function normalizeInitialSort(val: string | undefined): SectorSortKey {
  if (val === 'change_pct' || val === 'net_inflow' || val === 'net_ratio') return val;
  return 'hot';
}

const PERIOD_LABELS: Record<SectorPeriod, string> = {
  '1d': '今日',
  '5d': '近5日',
  '10d': '近10日'
};

export default function AllSectorsModal({ onClose }: AllSectorsModalProps) {
  const isMobile = useIsMobile();
  const scrollRef = useRef<HTMLDivElement>(null);

  const initialFilter = normalizeInitialType(useModalStore((s) => s.allSectorsFilter));
  const initialPeriod = (useModalStore((s) => s.allSectorsPeriod) || '1d') as SectorPeriod;
  const initialSort = normalizeInitialSort(useModalStore((s) => s.allSectorsSort));
  const initialSortOrder = useModalStore((s) => s.allSectorsSortOrder) || 'desc';
  const initialFilterNoise = useModalStore((s) => s.allSectorsFilterNoise);
  const isSectorDetailOpen = useModalStore((s) => s.sectorDetailModal.open);
  const prevDetailOpenRef = useRef(isSectorDetailOpen);
  const lastSubModalClosedAtRef = useRef(0);

  useEffect(() => {
    if (prevDetailOpenRef.current && !isSectorDetailOpen) {
      lastSubModalClosedAtRef.current = Date.now();
    }
    prevDetailOpenRef.current = isSectorDetailOpen;
  }, [isSectorDetailOpen]);

  const handleSafeOpenChange = (open: boolean) => {
    if (open) return;
    // 子弹窗「板块详情与关联基金」打开期间或刚关闭的 250ms 保护窗内，禁止穿透误关父弹窗
    if (isSectorDetailOpen || Date.now() - lastSubModalClosedAtRef.current < 250) {
      return;
    }
    onClose();
  };

  const [sectorType, setSectorType] = useState<SectorCategory>(initialFilter);
  const [period, setPeriod] = useState<SectorPeriod>(initialPeriod);
  const [sectorSort, setSectorSort] = useState<SectorSortKey>(initialSort);
  const [sectorSortOrder, setSectorSortOrder] = useState<'desc' | 'asc'>(initialSortOrder);
  const [filterNoise, setFilterNoise] = useState<boolean>(initialFilterNoise !== false);
  const [onlyHeld, setOnlyHeld] = useState<boolean>(false);
  const [keyword, setKeyword] = useState('');

  const holdings = useStorageStore((s) => s.holdings);
  const holdingCodes = useMemo(() => {
    if (!isObject(holdings)) return [];
    return Object.entries(holdings as Record<string, any>)
      .filter(([, h]) => Number(h?.share) > 0)
      .map(([code]) => code)
      .sort();
  }, [holdings]);
  const holdingSignature = holdingCodes.join(',');

  const { data, isLoading } = useQuery({
    queryKey: [
      ...qk.marketHotSectors(sectorType, period, sectorSort, sectorSortOrder, filterNoise, holdingSignature),
      'all'
    ],
    queryFn: () =>
      fetchHotSectorsClient({
        type: sectorType,
        period,
        sort: sectorSort,
        order: sectorSortOrder,
        filterNoise,
        limit: 600,
        holdingCodes
      }),
    staleTime: 45 * 1000
  });

  const handleSortChange = (key: string) => {
    if (!key) {
      setSectorSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else if (sectorSort === key) {
      setSectorSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSectorSort(key as SectorSortKey);
      setSectorSortOrder('desc');
    }
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleTypeChange = (v: string) => {
    if (v) {
      setSectorType(v as SectorCategory);
      setOnlyHeld(false);
      scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handlePeriodChange = (v: string) => {
    if (v) {
      setPeriod(v as SectorPeriod);
      scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const holdingResonance = useMemo(() => data?.holdingResonance || {}, [data?.holdingResonance]);

  const summary = useMemo(() => {
    const items = data?.items || [];
    let upCount = 0;
    let downCount = 0;
    let inflowCount = 0;
    let heldSectorCount = 0;
    let maxAbsPct = 1;
    let maxAbsFlow = 1e8;

    for (const s of items) {
      const m = getSectorPeriodMetrics(s, period);
      if (!isNil(m.changePct)) {
        if (m.changePct > 0) upCount += 1;
        else if (m.changePct < 0) downCount += 1;
        maxAbsPct = Math.max(maxAbsPct, Math.abs(m.changePct));
      }
      if (!isNil(m.mainNetInflow)) {
        if (m.mainNetInflow > 0) inflowCount += 1;
        maxAbsFlow = Math.max(maxAbsFlow, Math.abs(m.mainNetInflow));
      }
      if ((holdingResonance[s.code]?.length || 0) > 0) {
        heldSectorCount += 1;
      }
    }

    return {
      total: items.length,
      upCount,
      downCount,
      inflowCount,
      heldSectorCount,
      maxAbsPct,
      maxAbsFlow
    };
  }, [data?.items, period, holdingResonance]);

  const filteredSectors = useMemo(() => {
    let items = data?.items || [];
    if (onlyHeld) {
      items = items.filter((s) => (holdingResonance[s.code]?.length || 0) > 0);
    }
    const q = keyword.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        (s.leaderStock?.name && s.leaderStock.name.toLowerCase().includes(q))
    );
  }, [data?.items, keyword, onlyHeld, holdingResonance]);

  const openSectorDetail = (sector: HotSectorItem) => {
    useModalStore.setState({
      sectorDetailModal: {
        open: true,
        code: sector.code,
        name: sector.name,
        type: sector.type,
        initialSector: sector
      }
    });
  };

  const renderSortArrows = (key: SectorSortKey) => (
    <span className="inline-flex flex-col leading-none text-[8px] opacity-60">
      <span
        className={cn(
          sectorSort === key && sectorSortOrder === 'asc' && 'opacity-100 font-bold text-[var(--portfolio-link)]'
        )}
      >
        ▲
      </span>
      <span
        className={cn(
          sectorSort === key && sectorSortOrder === 'desc' && 'opacity-100 font-bold text-[var(--portfolio-link)]'
        )}
      >
        ▼
      </span>
    </span>
  );

  const otherPeriods: SectorPeriod[] = (['1d', '5d', '10d'] as const).filter((p) => p !== period);

  const Content = (
    <div className="flex flex-col h-[72vh] sm:h-[78vh]">
      {/* 筛选控制条 + 市场汇总统计 */}
      <div className="flex flex-col gap-2.5 p-4 sm:px-6 border-b border-border shrink-0 bg-background/40">
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            type="single"
            value={sectorType}
            onValueChange={handleTypeChange}
            className="bg-secondary/70 p-0.5 rounded-md border border-border/70 gap-0.5"
          >
            <ToggleGroupItem
              value="industry_l1"
              className="h-7 px-2.5 text-xs rounded-sm border-0 bg-transparent text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-[var(--surface-active)] data-[state=on]:text-foreground data-[state=on]:shadow-xs cursor-pointer"
            >
              一级行业
            </ToggleGroupItem>
            <ToggleGroupItem
              value="industry_l2"
              className="h-7 px-2.5 text-xs rounded-sm border-0 bg-transparent text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-[var(--surface-active)] data-[state=on]:text-foreground data-[state=on]:shadow-xs cursor-pointer"
            >
              细分行业
            </ToggleGroupItem>
            <ToggleGroupItem
              value="concept"
              className="h-7 px-2.5 text-xs rounded-sm border-0 bg-transparent text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-[var(--surface-active)] data-[state=on]:text-foreground data-[state=on]:shadow-xs cursor-pointer"
            >
              热门概念
            </ToggleGroupItem>
          </ToggleGroup>

          <ToggleGroup
            type="single"
            value={period}
            onValueChange={handlePeriodChange}
            className="bg-secondary/70 p-0.5 rounded-md border border-border/70 gap-0.5"
          >
            <ToggleGroupItem
              value="1d"
              className="h-7 px-2.5 text-xs rounded-sm border-0 bg-transparent text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-[var(--surface-active)] data-[state=on]:text-foreground data-[state=on]:shadow-xs cursor-pointer"
            >
              今日
            </ToggleGroupItem>
            <ToggleGroupItem
              value="5d"
              className="h-7 px-2.5 text-xs rounded-sm border-0 bg-transparent text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-[var(--surface-active)] data-[state=on]:text-foreground data-[state=on]:shadow-xs cursor-pointer"
            >
              近5日
            </ToggleGroupItem>
            <ToggleGroupItem
              value="10d"
              className="h-7 px-2.5 text-xs rounded-sm border-0 bg-transparent text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-[var(--surface-active)] data-[state=on]:text-foreground data-[state=on]:shadow-xs cursor-pointer"
            >
              近10日
            </ToggleGroupItem>
          </ToggleGroup>

          {summary.heldSectorCount > 0 && (
            <button
              type="button"
              onClick={() => setOnlyHeld((v) => !v)}
              className={cn(
                'h-7 px-2.5 rounded-md text-xs font-medium border transition-colors cursor-pointer tabular-nums',
                onlyHeld
                  ? 'bg-[var(--primary-soft)] text-[var(--portfolio-link)] border-[var(--primary-border)]'
                  : 'bg-secondary/50 text-muted-foreground border-border/70 hover:text-foreground'
              )}
            >
              只看持仓相关 ({summary.heldSectorCount})
            </button>
          )}

          {sectorType === 'concept' && (
            <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground ml-auto cursor-pointer select-none">
              <Switch checked={filterNoise} onCheckedChange={setFilterNoise} />
              <span>过滤伪概念</span>
            </label>
          )}
        </div>

        {/* 搜索框 + 当期全览摘要 */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search className="size-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索板块名称、代码或领涨股..."
              className="pl-8 h-9 text-[16PX] md:text-xs bg-card"
            />
          </div>

          {!isLoading && summary.total > 0 && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground shrink-0 tabular-nums px-1">
              <span>
                共 <strong className="text-foreground">{summary.total}</strong> 个
              </span>
              <span>
                <strong className="text-[var(--danger)]">{summary.upCount}</strong> 涨 /{' '}
                <strong className="text-[var(--success)]">{summary.downCount}</strong> 跌
              </span>
              <span>
                主力净流入 <strong className="text-foreground">{summary.inflowCount}</strong> 个
              </span>
            </div>
          )}
        </div>
      </div>

      {/* 主表格区 */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 pb-4 pt-3 scrollbar-y-styled" ref={scrollRef}>
        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 10 }).map((_, i) => (
              <Skeleton key={`all-sector-sk-${i}`} className="h-14 w-full rounded-lg" />
            ))}
          </div>
        ) : filteredSectors.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground text-sm">暂无匹配的板块数据</div>
        ) : (
          <div className="border border-border rounded-xl bg-card overflow-hidden">
            <Table className="text-xs text-foreground">
              <TableHeader>
                <TableRow className="border-b border-border bg-secondary/40">
                  <TableHead className="py-2.5 pl-3 pr-2 font-semibold text-left text-muted-foreground sticky top-0 bg-card z-1 w-9">
                    #
                  </TableHead>
                  <TableHead className="py-2.5 px-2.5 font-semibold text-left text-muted-foreground sticky top-0 bg-card z-1">
                    板块 / 领涨龙头
                  </TableHead>
                  <TableHead
                    className="py-2.5 px-2.5 font-semibold text-right text-muted-foreground sticky top-0 bg-card z-1 cursor-pointer select-none w-[96px]"
                    onClick={() => handleSortChange('hot')}
                  >
                    <div className="inline-flex items-center gap-1">
                      <span>综合热度</span>
                      {renderSortArrows('hot')}
                    </div>
                  </TableHead>
                  <TableHead
                    className="py-2.5 px-3 font-semibold text-right text-muted-foreground sticky top-0 bg-card z-1 cursor-pointer select-none min-w-[138px]"
                    onClick={() => handleSortChange('change_pct')}
                  >
                    <div className="inline-flex items-center gap-1">
                      <span>{PERIOD_LABELS[period]}涨幅 · 多周期</span>
                      {renderSortArrows('change_pct')}
                    </div>
                  </TableHead>
                  <TableHead
                    className="py-2.5 px-3 font-semibold text-right text-muted-foreground sticky top-0 bg-card z-1 cursor-pointer select-none min-w-[120px]"
                    onClick={() => handleSortChange('net_inflow')}
                  >
                    <div className="inline-flex items-center gap-1">
                      <span>{PERIOD_LABELS[period]}主力流向</span>
                      {renderSortArrows('net_inflow')}
                    </div>
                  </TableHead>
                  <TableHead className="hidden md:table-cell py-2.5 px-3 font-semibold text-left text-muted-foreground sticky top-0 bg-card z-1 w-[132px]">
                    板块内涨跌
                  </TableHead>
                  <TableHead className="hidden sm:table-cell py-2.5 pr-3 pl-1 font-semibold text-right text-muted-foreground sticky top-0 bg-card z-1 w-[56px]">
                    基金
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredSectors.map((sector, idx) => {
                  const m = getSectorPeriodMetrics(sector, period);
                  const heldCount = holdingResonance[sector.code]?.length || 0;
                  const memberTotal = Math.max(1, sector.upCount + sector.downCount);
                  const memberUpPct = (sector.upCount / memberTotal) * 100;
                  const pctBarWidth = !isNil(m.changePct)
                    ? Math.max(6, Math.min(100, (Math.abs(m.changePct) / summary.maxAbsPct) * 100))
                    : 0;
                  const flowBarWidth = !isNil(m.mainNetInflow)
                    ? Math.max(6, Math.min(100, (Math.abs(m.mainNetInflow) / summary.maxAbsFlow) * 100))
                    : 0;
                  const isTop3 = idx < 3 && sectorSortOrder === 'desc' && !keyword.trim();

                  return (
                    <TableRow
                      key={sector.code}
                      onClick={() => openSectorDetail(sector)}
                      className="group border-b border-border last:border-0 hover:bg-secondary/50 transition-colors cursor-pointer"
                    >
                      {/* 排名 */}
                      <TableCell className="py-2.5 pl-3 pr-2 tabular-nums">
                        <span
                          className={cn(
                            'inline-flex items-center justify-center w-5 h-5 rounded text-[11px] font-semibold',
                            isTop3 ? 'bg-[var(--primary-soft)] text-[var(--portfolio-link)]' : 'text-muted-foreground'
                          )}
                        >
                          {idx + 1}
                        </span>
                      </TableCell>

                      {/* 板块名与领涨股 */}
                      <TableCell className="py-2.5 px-2.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-[13px] text-foreground">{sector.name}</span>
                          {heldCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded-xs text-[10px] font-semibold bg-[var(--primary-soft)] text-[var(--portfolio-link)] border border-[var(--primary-border)] tabular-nums">
                              持{heldCount}
                            </span>
                          )}
                          {period === '1d' && sector.limitUpCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded-xs text-[10px] font-medium bg-[var(--up-soft)] text-[var(--danger)] tabular-nums">
                              {sector.limitUpCount}板
                            </span>
                          )}
                        </div>
                        {sector.leaderStock && (
                          <div className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
                            领涨 {sector.leaderStock.name}{' '}
                            <span className={getFinColorClass(sector.leaderStock.changePct)}>
                              {formatSignedPct(sector.leaderStock.changePct, 1)}
                            </span>
                          </div>
                        )}
                      </TableCell>

                      {/* 综合热度 + 进度条 */}
                      <TableCell className="py-2.5 px-2.5 text-right tabular-nums">
                        <div className="inline-flex items-center gap-1 font-semibold text-foreground">
                          {sector.hotScore >= 75 && <Flame className="size-3 text-[var(--danger)]" />}
                          <span>{sector.hotScore}</span>
                        </div>
                        <div className="mt-1 h-1 w-14 ml-auto rounded-full bg-secondary overflow-hidden">
                          <div
                            className={cn(
                              'h-full rounded-full',
                              sector.hotScore >= 70
                                ? 'bg-[var(--danger)]/85'
                                : sector.hotScore <= 35
                                  ? 'bg-[var(--success)]/80'
                                  : 'bg-[var(--portfolio-link)]/80'
                            )}
                            style={{ width: `${Math.max(5, Math.min(100, sector.hotScore))}%` }}
                          />
                        </div>
                      </TableCell>

                      {/* 当前周期涨幅 + 可视化横条 + 另两周期参照 */}
                      <TableCell className="py-2.5 px-3 text-right tabular-nums">
                        <div className="flex items-center justify-end gap-2">
                          <div className="hidden sm:block w-12 h-1.5 rounded-full bg-secondary overflow-hidden">
                            <div
                              className={cn(
                                'h-full rounded-full ml-auto',
                                (m.changePct ?? 0) >= 0 ? 'bg-[var(--danger)]/80' : 'bg-[var(--success)]/80'
                              )}
                              style={{ width: `${pctBarWidth}%` }}
                            />
                          </div>
                          <span className={cn('font-bold text-[13px]', getFinColorClass(m.changePct))}>
                            {formatSignedPct(m.changePct)}
                          </span>
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-0.5 flex items-center justify-end gap-2">
                          {otherPeriods.map((op) => {
                            const om = getSectorPeriodMetrics(sector, op);
                            return (
                              <span key={op}>
                                {PERIOD_LABELS[op]}{' '}
                                <span className={getFinColorClass(om.changePct)}>
                                  {formatSignedPct(om.changePct, 1)}
                                </span>
                              </span>
                            );
                          })}
                        </div>
                      </TableCell>

                      {/* 主力净流入 + 力度条 + 占比 */}
                      <TableCell className="py-2.5 px-3 text-right tabular-nums">
                        <div className={cn('font-semibold text-[13px]', getFinColorClass(m.mainNetInflow))}>
                          {formatSignedYi(m.mainNetInflow, 1)}
                        </div>
                        <div className="mt-0.5 flex items-center justify-end gap-1.5">
                          <div className="hidden sm:block w-10 h-1 rounded-full bg-secondary overflow-hidden">
                            <div
                              className={cn(
                                'h-full rounded-full ml-auto',
                                (m.mainNetInflow ?? 0) >= 0 ? 'bg-[var(--danger)]/75' : 'bg-[var(--success)]/75'
                              )}
                              style={{ width: `${flowBarWidth}%` }}
                            />
                          </div>
                          <span className="text-[11px] text-muted-foreground">
                            {formatSignedPct(m.mainNetRatio, 1)}
                          </span>
                        </div>
                      </TableCell>

                      {/* 板块内涨跌分布条 */}
                      <TableCell className="hidden md:table-cell py-2.5 px-3 tabular-nums">
                        {sector.upCount + sector.downCount > 0 ? (
                          <div className="space-y-1">
                            <div className="h-1.5 w-full rounded-full overflow-hidden flex bg-secondary">
                              <div style={{ width: `${memberUpPct}%` }} className="bg-[var(--danger)]/85 h-full" />
                              <div
                                style={{ width: `${100 - memberUpPct}%` }}
                                className="bg-[var(--success)]/80 h-full"
                              />
                            </div>
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-[var(--danger)]">涨 {sector.upCount}</span>
                              <span className="text-[var(--success)]">跌 {sector.downCount}</span>
                            </div>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">--</span>
                        )}
                      </TableCell>

                      {/* 直达关联基金提示 */}
                      <TableCell className="hidden sm:table-cell py-2.5 pr-3 pl-1 text-right">
                        <span className="inline-flex items-center gap-0.5 text-[11px] text-muted-foreground group-hover:text-[var(--portfolio-link)] transition-colors">
                          <span>基金</span>
                          <ChevronRight className="size-3.5" />
                        </span>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );

  if (isMobile) {
    return (
      <Drawer open={true} onOpenChange={handleSafeOpenChange}>
        <DrawerContent className="max-h-[92vh]">
          <DrawerHeader className="shrink-0 flex flex-row items-center justify-between gap-2 space-y-0 px-4 pb-3 pt-3 text-left border-b border-border">
            <div className="flex items-center gap-1.5">
              <DrawerTitle className="text-base font-semibold text-foreground">全部板块排行</DrawerTitle>
              <HelpTip
                title="全部板块怎么看？"
                content="同列直接对比今日、近5日与近10日涨跌，方便区分单日脉冲和连续主线；点击任意行可直接查看关联 ETF 与指数基金。"
              />
            </div>
            <DrawerClose className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors">
              <X className="w-4 h-4" />
            </DrawerClose>
          </DrawerHeader>
          {Content}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={true} onOpenChange={handleSafeOpenChange}>
      <DialogContent
        className="sm:max-w-[920px] p-0 overflow-hidden"
        onPointerDownOutside={(e) => {
          if (isSectorDetailOpen || Date.now() - lastSubModalClosedAtRef.current < 250) {
            e.preventDefault();
          }
        }}
        onInteractOutside={(e) => {
          if (isSectorDetailOpen || Date.now() - lastSubModalClosedAtRef.current < 250) {
            e.preventDefault();
          }
        }}
        onEscapeKeyDown={(e) => {
          if (isSectorDetailOpen || Date.now() - lastSubModalClosedAtRef.current < 250) {
            e.preventDefault();
          }
        }}
      >
        <DialogHeader className="shrink-0 flex flex-row items-center justify-between gap-2 space-y-0 px-6 pb-4 pt-5 text-left border-b border-border">
          <div className="flex items-center gap-2">
            <DialogTitle className="text-base font-semibold text-foreground">全部板块 · 多周期全景排行</DialogTitle>
            <HelpTip
              title="全部板块多周期对比"
              content="每行同步展示当前周期涨幅与另两个周期的参照涨跌、主力资金力度和板块内上涨比例，方便辨别真主线与单日脉冲。"
              tip="点击任意板块行，即可直接穿透查看对应的 ETF / 指数基金并一键加入自选。"
            />
          </div>
        </DialogHeader>
        {Content}
      </DialogContent>
    </Dialog>
  );
}
