'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isObject, isString } from 'lodash';
import { ChevronRight, Flame, Layers, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useIsMobile } from '../hooks/useIsMobile';
import { useModalStore, useStorageStore } from '../stores';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import * as qk from '../lib/query-keys';
import {
  fetchHotSectorsClient,
  fetchMarketAiBriefClient,
  fetchMarketFlowsClient,
  fetchMarketOverviewClient
} from '../lib/market/client';
import type {
  HotSectorItem,
  MarketAiBriefResponse,
  SectorCategory,
  SectorPeriod,
  SectorSortKey
} from '../lib/market/types';
import SentimentPanel from './market/SentimentPanel';
import CapitalFlowPanel from './market/CapitalFlowPanel';
import HelpTip from './market/HelpTip';
import { formatSignedPct, formatSignedYi, getFinColorClass, getSectorPeriodMetrics } from './market/formatters';

export interface MarketTabProps {
  onAddFund?: (fund: { code: string; name: string }) => void;
  getFundCardProps?: (row: any) => any;
  isActive?: boolean;
}

export default function MarketTab({ isActive }: MarketTabProps) {
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();

  const [flowDays, setFlowDays] = useState<number>(10);
  const [flowSectorPeriod, setFlowSectorPeriod] = useState<SectorPeriod>('1d');

  const [sectorType, setSectorType] = useState<SectorCategory>('industry_l1');
  const [sectorPeriod, setSectorPeriod] = useState<SectorPeriod>('1d');
  const [sectorSort, setSectorSort] = useState<SectorSortKey>('hot');
  const [sectorOrder, setSectorOrder] = useState<'desc' | 'asc'>('desc');
  const [filterNoise, setFilterNoise] = useState<boolean>(true);
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);

  const [aiBrief, setAiBrief] = useState<MarketAiBriefResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const savedAiConfig = useStorageStore((s) => s.customSettings?.aiConfig) as Record<string, any> | undefined;

  useEffect(() => {
    if (!aiError) return;
    if (
      isObject(savedAiConfig) &&
      savedAiConfig.enabled !== false &&
      isString(savedAiConfig.apiKey) &&
      savedAiConfig.apiKey.trim()
    ) {
      setAiError(null);
    }
  }, [aiError, savedAiConfig]);

  const holdings = useStorageStore((s) => s.holdings);
  const holdingCodes = useMemo(() => {
    if (!isObject(holdings)) return [];
    return Object.entries(holdings as Record<string, any>)
      .filter(([, h]) => Number(h?.share) > 0)
      .map(([code]) => code)
      .sort();
  }, [holdings]);
  const holdingSignature = holdingCodes.join(',');

  const enabled = Boolean(isActive);

  // 1. 市场情绪与广度总览
  const {
    data: overview,
    isLoading: overviewLoading,
    isFetching: overviewFetching
  } = useQuery({
    queryKey: qk.marketOverview(),
    queryFn: () => fetchMarketOverviewClient(false),
    enabled,
    staleTime: 45 * 1000,
    refetchOnWindowFocus: false
  });

  // 2. 资金走向全景
  const {
    data: flows,
    isLoading: flowsLoading,
    isFetching: flowsFetching
  } = useQuery({
    queryKey: qk.marketFlows(flowDays, flowSectorPeriod),
    queryFn: () => fetchMarketFlowsClient({ days: flowDays, sectorPeriod: flowSectorPeriod }),
    enabled,
    staleTime: 45 * 1000,
    refetchOnWindowFocus: false
  });

  // 3. 近期热点板块（含持仓共振）
  const {
    data: sectorsData,
    isLoading: sectorsLoading,
    isFetching: sectorsFetching
  } = useQuery({
    queryKey: qk.marketHotSectors(sectorType, sectorPeriod, sectorSort, sectorOrder, filterNoise, holdingSignature),
    queryFn: () =>
      fetchHotSectorsClient({
        type: sectorType,
        period: sectorPeriod,
        sort: sectorSort,
        order: sectorOrder,
        filterNoise,
        limit: isMobile ? 8 : 15,
        holdingCodes
      }),
    enabled,
    staleTime: 45 * 1000,
    refetchOnWindowFocus: false
  });

  const handleRefreshAll = async () => {
    if (isManualRefreshing) return;
    setIsManualRefreshing(true);
    try {
      const [nextOverview, nextFlows, nextSectors] = await Promise.all([
        fetchMarketOverviewClient(true),
        fetchMarketFlowsClient({ days: flowDays, sectorPeriod: flowSectorPeriod, force: true }),
        fetchHotSectorsClient({
          type: sectorType,
          period: sectorPeriod,
          sort: sectorSort,
          order: sectorOrder,
          filterNoise,
          limit: isMobile ? 8 : 15,
          holdingCodes,
          force: true
        })
      ]);
      queryClient.setQueryData(qk.marketOverview(), nextOverview);
      queryClient.setQueryData(qk.marketFlows(flowDays, flowSectorPeriod), nextFlows);
      queryClient.setQueryData(
        qk.marketHotSectors(sectorType, sectorPeriod, sectorSort, sectorOrder, filterNoise, holdingSignature),
        nextSectors
      );
      toast.success('已刷新市场情报');
    } catch (err: any) {
      toast.error(err?.message || '刷新失败，请稍后重试');
    } finally {
      setIsManualRefreshing(false);
    }
  };

  const handleRequestAiBrief = async (force = false) => {
    if (aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const customAi = useStorageStore.getState().customSettings?.aiConfig as Record<string, any> | undefined;
      const bodyConfig: { enabled?: boolean; apiKey?: string; baseURL?: string; model?: string } = {};
      if (isObject(customAi)) {
        if (customAi.enabled === false) {
          bodyConfig.enabled = false;
        } else if (isString(customAi.apiKey) && customAi.apiKey.trim()) {
          bodyConfig.apiKey = customAi.apiKey.trim();
          if (isString(customAi.baseURL) && customAi.baseURL.trim()) bodyConfig.baseURL = customAi.baseURL.trim();
          if (isString(customAi.model) && customAi.model.trim()) bodyConfig.model = customAi.model.trim();
        }
      }
      const brief = await fetchMarketAiBriefClient({
        ...bodyConfig,
        holdingCodes,
        force
      });
      setAiBrief(brief);
    } catch (err: any) {
      const msg = err?.message || '生成 AI 盘面简评失败';
      setAiError(msg);
      if (err?.code === 'AI_DISABLED') {
        toast.info('「AI 助手」总开关已关闭，可在设置中一键开启');
      } else if (err?.code === 'NO_API_KEY') {
        toast.info('尚未配置 AI 大模型密钥，可在设置中一键配置');
      } else {
        toast.error(msg);
      }
    } finally {
      setAiLoading(false);
    }
  };

  const handleOpenSectorDetail = (sector: Pick<HotSectorItem, 'code' | 'name' | 'type'> | { name: string }) => {
    const isFull = 'code' in sector && Boolean(sector.code);
    useModalStore.setState({
      sectorDetailModal: {
        open: true,
        code: isFull ? (sector as HotSectorItem).code : undefined,
        name: sector.name,
        type: isFull ? (sector as HotSectorItem).type : undefined,
        initialSector: isFull ? sector : null
      }
    });
  };

  const handleSortToggle = (val: string) => {
    if (!val) {
      setSectorOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else if (sectorSort === val) {
      setSectorOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSectorSort(val as SectorSortKey);
      setSectorOrder('desc');
    }
  };

  const sectors = sectorsData?.items || [];
  const holdingResonance = sectorsData?.holdingResonance || {};
  const topLimitUpSectors = overview?.limitStats?.topLimitUpSectors || [];

  return (
    <div className="market-tab-container flex flex-col gap-4 min-h-[60vh]">
      {/* 模块一：市场情绪温度计 + 广度/涨跌停/成交额/风格 + AI 简评 */}
      <SentimentPanel
        data={overview}
        isLoading={overviewLoading}
        isRefreshing={isManualRefreshing || overviewFetching || flowsFetching || sectorsFetching}
        onRefresh={handleRefreshAll}
        aiBrief={aiBrief}
        aiLoading={aiLoading}
        aiError={aiError}
        onRequestAiBrief={handleRequestAiBrief}
        onDismissAiBrief={() => {
          setAiBrief(null);
          setAiError(null);
        }}
        onOpenAiSettings={() => useModalStore.setState({ aiConfigModalOpen: true })}
      />

      {/* 模块二：资金走向分析（分时/多日 + 五档拆解 + 行业主力攻防 + 南北向） */}
      <CapitalFlowPanel
        data={flows}
        isLoading={flowsLoading}
        days={flowDays}
        onDaysChange={setFlowDays}
        sectorPeriod={flowSectorPeriod}
        onSectorPeriodChange={setFlowSectorPeriod}
        onSelectSector={(s) => handleOpenSectorDetail(s)}
      />

      {/* 模块三：近期热点板块（多周期 + 持仓共振 + 点击穿透关联基金） */}
      <section className="rounded-xl border border-border bg-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Layers className="size-4 text-muted-foreground shrink-0" />
              <h2 className="text-base font-semibold text-foreground">近期热点板块</h2>
              <HelpTip
                title="热点板块与热度分怎么看？"
                content="「热度分 (0~100)」综合了涨跌幅、主力净流入、板块内上涨比例和涨停家数，避免只看单日涨幅被冷门小板块误导。切「近5日 / 近10日」能识别真正有持续性的主线。"
                tip="「持有 N」代表你现有持仓里已有 N 只基金覆盖该板块；点击卡片可直接看关联 ETF 并一键加自选。"
              />
              <span className="hidden sm:inline text-xs text-muted-foreground ml-1">
                点击卡片穿透关联 ETF / 指数基金
              </span>
            </div>

            <button
              type="button"
              className="inline-flex items-center gap-0.5 text-xs font-medium text-[var(--portfolio-link)] hover:opacity-80 transition-opacity cursor-pointer"
              onClick={() =>
                useModalStore.setState({
                  allSectorsModalOpen: true,
                  allSectorsFilter: sectorType,
                  allSectorsPeriod: sectorPeriod,
                  allSectorsSort: sectorSort,
                  allSectorsSortOrder: sectorOrder,
                  allSectorsFilterNoise: filterNoise
                })
              }
            >
              全部板块
              <ChevronRight className="size-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* 类别切换 */}
            <ToggleGroup
              type="single"
              value={sectorType}
              onValueChange={(v) => v && setSectorType(v as SectorCategory)}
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

            {/* 周期切换 */}
            <ToggleGroup
              type="single"
              value={sectorPeriod}
              onValueChange={(v) => v && setSectorPeriod(v as SectorPeriod)}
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

            {/* 排序切换 */}
            <ToggleGroup
              type="single"
              value={sectorSort}
              onValueChange={handleSortToggle}
              className="bg-secondary/70 p-0.5 rounded-md border border-border/70 gap-0.5"
            >
              {(
                [
                  { value: 'hot', label: '综合热度' },
                  { value: 'change_pct', label: '按涨幅' },
                  { value: 'net_inflow', label: '按主力流入' }
                ] as const
              ).map((opt) => (
                <ToggleGroupItem
                  key={opt.value}
                  value={opt.value}
                  className="h-7 px-2.5 text-xs flex items-center gap-1 rounded-sm border-0 bg-transparent text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-[var(--surface-active)] data-[state=on]:text-foreground data-[state=on]:shadow-xs cursor-pointer"
                >
                  <span>{opt.label}</span>
                  <span className="inline-flex flex-col leading-none text-[8px] opacity-55">
                    <span
                      className={cn(
                        sectorSort === opt.value && sectorOrder === 'asc' && 'opacity-100 text-[var(--portfolio-link)]'
                      )}
                    >
                      ▲
                    </span>
                    <span
                      className={cn(
                        sectorSort === opt.value && sectorOrder === 'desc' && 'opacity-100 text-[var(--portfolio-link)]'
                      )}
                    >
                      ▼
                    </span>
                  </span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>

            {sectorType === 'concept' && (
              <div className="inline-flex items-center gap-1.5 text-xs text-muted-foreground sm:ml-auto select-none">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <Switch checked={filterNoise} onCheckedChange={setFilterNoise} />
                  <span>过滤伪概念</span>
                </label>
                <HelpTip
                  title="过滤伪概念"
                  content="自动隐藏「融资融券、深股通、昨日涨停、地区板块」等非产业统计标签，只保留真正的行业与科技题材。"
                />
              </div>
            )}
          </div>
        </div>

        {/* 板块卡片网格 */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {sectorsLoading
            ? Array.from({ length: isMobile ? 6 : 15 }).map((_, i) => (
                <Skeleton key={`hot-sector-sk-${i}`} className="h-[108px] rounded-lg" />
              ))
            : sectors.map((sector) => {
                const m = getSectorPeriodMetrics(sector, sectorPeriod);
                const heldCount = holdingResonance[sector.code]?.length || 0;
                const primaryDisplay =
                  sectorSort === 'net_inflow'
                    ? { text: formatSignedYi(m.mainNetInflow, 1), colorVal: m.mainNetInflow }
                    : { text: formatSignedPct(m.changePct), colorVal: m.changePct };

                return (
                  <button
                    key={sector.code}
                    type="button"
                    onClick={() => handleOpenSectorDetail(sector)}
                    className="group text-left rounded-lg border border-border bg-background/50 hover:bg-secondary/50 hover:border-primary/35 p-3 flex flex-col justify-between gap-2 transition-colors cursor-pointer"
                  >
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="text-sm font-semibold text-foreground leading-snug line-clamp-1">
                          {sector.name}
                        </span>
                        <span
                          className={cn(
                            'text-sm font-bold tabular-nums shrink-0',
                            getFinColorClass(primaryDisplay.colorVal)
                          )}
                        >
                          {primaryDisplay.text}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
                          <Flame
                            className={cn(
                              'size-3',
                              sector.hotScore >= 75 ? 'text-[var(--danger)]' : 'text-muted-foreground/70'
                            )}
                          />
                          {sector.hotScore}
                        </span>
                        {heldCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-xs text-[10px] font-semibold bg-[var(--primary-soft)] text-[var(--portfolio-link)] border border-[var(--primary-border)] tabular-nums">
                            持有 {heldCount}
                          </span>
                        )}
                        {sectorPeriod === '1d' && sector.limitUpCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-xs text-[10px] font-medium bg-[var(--up-soft)] text-[var(--danger)] tabular-nums">
                            {sector.limitUpCount} 涨停
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="space-y-0.5 pt-1.5 border-t border-border/60 text-[11px] text-muted-foreground tabular-nums">
                      <div className="flex items-center justify-between gap-1">
                        {sectorSort === 'net_inflow' ? (
                          <>
                            <span>涨跌幅</span>
                            <span className={cn('font-medium', getFinColorClass(m.changePct))}>
                              {formatSignedPct(m.changePct)}
                            </span>
                          </>
                        ) : (
                          <>
                            <span>主力流入</span>
                            <span className={cn('font-medium', getFinColorClass(m.mainNetInflow))}>
                              {formatSignedYi(m.mainNetInflow, 1)}
                            </span>
                          </>
                        )}
                      </div>
                      {sector.leaderStock && (
                        <div className="flex items-center justify-between gap-1 truncate">
                          <span className="truncate">领涨 {sector.leaderStock.name}</span>
                          <span className={cn('shrink-0', getFinColorClass(sector.leaderStock.changePct))}>
                            {formatSignedPct(sector.leaderStock.changePct, 1)}
                          </span>
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
        </div>
      </section>

      {/* 模块四：涨停潮主线聚焦（点击即刻查看关联可买基金 / ETF） */}
      {topLimitUpSectors.length > 0 && (
        <section className="rounded-xl border border-border bg-card p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Sparkles className="size-4 text-muted-foreground shrink-0" />
              <h2 className="text-base font-semibold text-foreground">今日涨停潮主线</h2>
              <HelpTip
                title="今日涨停潮主线"
                content="把今天所有涨停股票按所属行业归类统计，涨停最扎堆的方向通常是当天短线资金最认可的主线。"
                tip="点击任意主线即可查看对应的主题 ETF 与指数基金。"
              />
              <span className="text-xs text-muted-foreground hidden sm:inline">
                按涨停个股所属行业聚合，点击查看关联主题基金
              </span>
            </div>
            {overview?.limitStats && (
              <span className="text-xs text-muted-foreground tabular-nums">
                共 <strong className="text-[var(--danger)]">{overview.limitStats.limitUpCount}</strong> 家涨停 · 最高{' '}
                <strong className="text-foreground">{overview.limitStats.maxConsecutiveBoards}</strong> 连板
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {topLimitUpSectors.map((bucket) => (
              <button
                key={bucket.name}
                type="button"
                onClick={() => handleOpenSectorDetail({ name: bucket.name })}
                className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background/50 hover:bg-secondary/60 hover:border-primary/35 px-3 py-2.5 transition-colors cursor-pointer"
              >
                <span className="text-xs sm:text-sm font-medium text-foreground truncate">{bucket.name}</span>
                <span className="px-1.5 py-0.5 rounded-xs text-xs font-bold bg-[var(--up-soft)] text-[var(--danger)] tabular-nums shrink-0">
                  {bucket.count} 板
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
