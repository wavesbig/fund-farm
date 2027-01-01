'use client';

import * as React from 'react';
import { useState, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { isObject } from 'lodash';
import { Flame, Search, X } from 'lucide-react';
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

export default function AllSectorsModal({ onClose }: AllSectorsModalProps) {
  const isMobile = useIsMobile();
  const scrollRef = useRef<HTMLDivElement>(null);

  const initialFilter = normalizeInitialType(useModalStore((s) => s.allSectorsFilter));
  const initialPeriod = (useModalStore((s) => s.allSectorsPeriod) || '1d') as SectorPeriod;
  const initialSort = normalizeInitialSort(useModalStore((s) => s.allSectorsSort));
  const initialSortOrder = useModalStore((s) => s.allSectorsSortOrder) || 'desc';
  const initialFilterNoise = useModalStore((s) => s.allSectorsFilterNoise);

  const [sectorType, setSectorType] = useState<SectorCategory>(initialFilter);
  const [period, setPeriod] = useState<SectorPeriod>(initialPeriod);
  const [sectorSort, setSectorSort] = useState<SectorSortKey>(initialSort);
  const [sectorSortOrder, setSectorSortOrder] = useState<'desc' | 'asc'>(initialSortOrder);
  const [filterNoise, setFilterNoise] = useState<boolean>(initialFilterNoise !== false);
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
        limit: 260,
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
      scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handlePeriodChange = (v: string) => {
    if (v) {
      setPeriod(v as SectorPeriod);
      scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const filteredSectors = useMemo(() => {
    const items = data?.items || [];
    const q = keyword.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        (s.leaderStock?.name && s.leaderStock.name.toLowerCase().includes(q))
    );
  }, [data?.items, keyword]);

  const holdingResonance = data?.holdingResonance || {};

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

  const Content = (
    <div className="flex flex-col h-[68vh] sm:h-[74vh]">
      <div className="flex flex-col gap-2.5 p-4 border-b border-border shrink-0 bg-background/40">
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

          {sectorType === 'concept' && (
            <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground ml-auto cursor-pointer select-none">
              <Switch checked={filterNoise} onCheckedChange={setFilterNoise} />
              <span>隐藏伪概念</span>
            </label>
          )}
        </div>

        <div className="relative">
          <Search className="size-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索板块名称、代码或领涨股..."
            className="pl-8 h-9 text-[16PX] bg-card"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-4 pt-3 scrollbar-y-styled" ref={scrollRef}>
        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 10 }).map((_, i) => (
              <Skeleton key={`all-sector-sk-${i}`} className="h-11 w-full rounded-lg" />
            ))}
          </div>
        ) : filteredSectors.length === 0 ? (
          <div className="py-10 text-center text-muted-foreground text-sm">暂无匹配的板块数据</div>
        ) : (
          <div className="border border-border rounded-xl bg-card overflow-hidden">
            <Table className="text-xs text-foreground">
              <TableHeader>
                <TableRow className="border-b border-border bg-secondary/40">
                  <TableHead className="py-2.5 px-3 font-semibold text-left text-muted-foreground sticky top-0 bg-card z-1">
                    板块 / 领涨股
                  </TableHead>
                  <TableHead
                    className="py-2.5 px-2.5 font-semibold text-right text-muted-foreground sticky top-0 bg-card z-1 cursor-pointer select-none"
                    onClick={() => handleSortChange('hot')}
                  >
                    <div className="inline-flex items-center gap-1">
                      <span>热度</span>
                      {renderSortArrows('hot')}
                    </div>
                  </TableHead>
                  <TableHead
                    className="py-2.5 px-2.5 font-semibold text-right text-muted-foreground sticky top-0 bg-card z-1 cursor-pointer select-none"
                    onClick={() => handleSortChange('change_pct')}
                  >
                    <div className="inline-flex items-center gap-1">
                      <span>涨跌幅</span>
                      {renderSortArrows('change_pct')}
                    </div>
                  </TableHead>
                  <TableHead
                    className="py-2.5 px-3 font-semibold text-right text-muted-foreground sticky top-0 bg-card z-1 cursor-pointer select-none"
                    onClick={() => handleSortChange('net_inflow')}
                  >
                    <div className="inline-flex items-center gap-1">
                      <span>主力净流入</span>
                      {renderSortArrows('net_inflow')}
                    </div>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredSectors.map((sector) => {
                  const m = getSectorPeriodMetrics(sector, period);
                  const heldCount = holdingResonance[sector.code]?.length || 0;
                  return (
                    <TableRow
                      key={sector.code}
                      onClick={() => openSectorDetail(sector)}
                      className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors cursor-pointer"
                    >
                      <TableCell className="py-2.5 px-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-medium text-foreground">{sector.name}</span>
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
                              {formatSignedPct(sector.leaderStock.changePct)}
                            </span>
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="py-2.5 px-2.5 text-right tabular-nums">
                        <span className="inline-flex items-center gap-0.5 font-semibold text-foreground">
                          {sector.hotScore >= 75 && <Flame className="size-3 text-[var(--danger)]" />}
                          {sector.hotScore}
                        </span>
                      </TableCell>
                      <TableCell
                        className={cn(
                          'py-2.5 px-2.5 text-right font-semibold tabular-nums',
                          getFinColorClass(m.changePct)
                        )}
                      >
                        {formatSignedPct(m.changePct)}
                      </TableCell>
                      <TableCell className="py-2.5 px-3 text-right tabular-nums">
                        <div className={cn('font-semibold', getFinColorClass(m.mainNetInflow))}>
                          {formatSignedYi(m.mainNetInflow, 1)}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          占比 {formatSignedPct(m.mainNetRatio, 1)}
                        </div>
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
      <Drawer open={true} onOpenChange={(v) => !v && onClose()}>
        <DrawerContent className="max-h-[92vh]">
          <DrawerHeader className="shrink-0 flex flex-row items-center justify-between gap-2 space-y-0 px-4 pb-3 pt-3 text-left border-b border-border">
            <DrawerTitle className="text-base font-semibold text-foreground">全部板块（点击查看关联基金）</DrawerTitle>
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
    <Dialog open={true} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-[740px] p-0 overflow-hidden">
        <DialogHeader className="shrink-0 flex flex-row items-center justify-between gap-2 space-y-0 px-6 pb-4 pt-5 text-left border-b border-border">
          <DialogTitle className="text-base font-semibold text-foreground">
            全部板块 · 多周期排行（点击穿透关联基金）
          </DialogTitle>
        </DialogHeader>
        {Content}
      </DialogContent>
    </Dialog>
  );
}
