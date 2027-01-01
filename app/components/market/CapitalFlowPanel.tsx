'use client';

import React, { useMemo, useState } from 'react';
import { isNil } from 'lodash';
import { ArrowDownRight, ArrowUpRight, Globe2, Wallet } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Skeleton } from '@/components/ui/skeleton';
import type {
  DailyCapitalFlowPoint,
  HotSectorItem,
  IntradayCapitalFlowPoint,
  MarketCapitalFlows,
  SectorPeriod
} from '@/app/lib/market/types';
import {
  formatSignedPct,
  formatSignedYi,
  formatTurnoverAmount,
  getFinColorClass,
  getSectorPeriodMetrics
} from './formatters';
import HelpTip from './HelpTip';

export interface CapitalFlowPanelProps {
  data?: MarketCapitalFlows;
  isLoading: boolean;
  days: number;
  onDaysChange: (days: number) => void;
  sectorPeriod: SectorPeriod;
  onSectorPeriodChange: (period: SectorPeriod) => void;
  onSelectSector: (sector: HotSectorItem) => void;
}

type FlowViewMode = 'intraday' | '5d' | '10d' | '20d';

function IntradayFlowChart({ series }: { series: IntradayCapitalFlowPoint[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const chart = useMemo(() => {
    if (!series.length) return null;
    const width = 460;
    const height = 152;
    const padX = 10;
    const padY = 14;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;

    const allVals = series.flatMap((p) => [p.mainNet, p.smallNet, 0]);
    const minV = Math.min(...allVals);
    const maxV = Math.max(...allVals);
    const span = Math.max(1e6, maxV - minV);

    const toX = (idx: number) => padX + (series.length > 1 ? (idx / (series.length - 1)) * innerW : innerW / 2);
    const toY = (v: number) => padY + (1 - (v - minV) / span) * innerH;
    const zeroY = toY(0);

    const mainPath = series
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.mainNet).toFixed(1)}`)
      .join(' ');
    const smallPath = series
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.smallNet).toFixed(1)}`)
      .join(' ');

    const lastMain = series[series.length - 1]?.mainNet ?? 0;

    return { width, height, padX, innerW, zeroY, mainPath, smallPath, lastMain, toX, toY };
  }, [series]);

  if (!chart) {
    return (
      <div className="h-[152px] flex items-center justify-center text-xs text-muted-foreground rounded-lg border border-dashed border-border">
        暂无分时资金曲线
      </div>
    );
  }

  const activePoint = !isNil(hoverIdx) ? series[hoverIdx] : series[series.length - 1];
  const activeIdx = !isNil(hoverIdx) ? hoverIdx : series.length - 1;

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-0.5 rounded-full"
              style={{ backgroundColor: chart.lastMain >= 0 ? 'var(--danger)' : 'var(--success)' }}
            />
            <span className="text-muted-foreground">主力</span>
            <strong className={getFinColorClass(activePoint.mainNet)}>{formatSignedYi(activePoint.mainNet, 1)}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 rounded-full bg-muted-foreground/75" />
            <span className="text-muted-foreground">小单</span>
            <strong className={getFinColorClass(activePoint.smallNet)}>
              {formatSignedYi(activePoint.smallNet, 1)}
            </strong>
          </span>
        </div>
        <span className="text-muted-foreground">{activePoint.time}</span>
      </div>

      <div
        className="relative w-full select-none"
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
          const idx = Math.round(ratio * (series.length - 1));
          setHoverIdx(idx);
        }}
      >
        <svg viewBox={`0 0 ${chart.width} ${chart.height}`} className="w-full h-[152px] overflow-visible">
          <line
            x1={chart.padX}
            y1={chart.zeroY}
            x2={chart.width - chart.padX}
            y2={chart.zeroY}
            stroke="currentColor"
            strokeDasharray="3 3"
            className="text-border"
          />
          <path
            d={chart.smallPath}
            fill="none"
            stroke="var(--muted-foreground)"
            strokeOpacity={0.55}
            strokeWidth="1.4"
            strokeDasharray="4 2"
          />
          <path
            d={chart.mainPath}
            fill="none"
            stroke={chart.lastMain >= 0 ? 'var(--danger)' : 'var(--success)'}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {!isNil(hoverIdx) && (
            <>
              <line
                x1={chart.toX(activeIdx)}
                y1={8}
                x2={chart.toX(activeIdx)}
                y2={chart.height - 8}
                stroke="currentColor"
                strokeOpacity={0.28}
                strokeDasharray="2 2"
              />
              <circle
                cx={chart.toX(activeIdx)}
                cy={chart.toY(activePoint.mainNet)}
                r="3.5"
                fill={chart.lastMain >= 0 ? 'var(--danger)' : 'var(--success)'}
              />
            </>
          )}
        </svg>
      </div>
      <div className="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums px-1">
        <span>09:30</span>
        <span>11:30 / 13:00</span>
        <span>15:00</span>
      </div>
    </div>
  );
}

function DailyFlowBarChart({ history }: { history: DailyCapitalFlowPoint[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const chart = useMemo(() => {
    if (!history.length) return null;
    const width = 460;
    const height = 152;
    const padX = 8;
    const padY = 14;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;

    const maxAbs = Math.max(1e8, ...history.map((d) => Math.abs(d.mainNet)));
    const zeroY = padY + innerH / 2;
    const slotW = innerW / history.length;
    const barW = Math.max(8, Math.min(26, slotW * 0.58));

    return { width, height, padX, zeroY, innerH, maxAbs, slotW, barW };
  }, [history]);

  if (!chart) {
    return (
      <div className="h-[152px] flex items-center justify-center text-xs text-muted-foreground rounded-lg border border-dashed border-border">
        暂无历史资金流数据
      </div>
    );
  }

  const active = !isNil(hoverIdx) ? history[hoverIdx] : history[history.length - 1];

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
        <div className="flex items-center gap-2.5">
          <span className="font-medium text-foreground">{active.date}</span>
          <span className={cn('font-semibold', getFinColorClass(active.mainNet))}>
            主力 {formatSignedYi(active.mainNet, 1)}
          </span>
          <span className="text-muted-foreground">占比 {formatSignedPct(active.mainRatio)}</span>
        </div>
        {!isNil(active.shChangePct) && (
          <span className={cn('text-xs', getFinColorClass(active.shChangePct))}>
            上证 {formatSignedPct(active.shChangePct)}
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${chart.width} ${chart.height}`}
        className="w-full h-[152px] overflow-visible select-none"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <line
          x1={chart.padX}
          y1={chart.zeroY}
          x2={chart.width - chart.padX}
          y2={chart.zeroY}
          stroke="currentColor"
          strokeDasharray="3 3"
          className="text-border"
        />
        {history.map((item, idx) => {
          const isPositive = item.mainNet >= 0;
          const barH = Math.max(2, (Math.abs(item.mainNet) / chart.maxAbs) * (chart.innerH / 2 - 4));
          const x = chart.padX + idx * chart.slotW + (chart.slotW - chart.barW) / 2;
          const y = isPositive ? chart.zeroY - barH : chart.zeroY;
          const isActive = hoverIdx === idx || (isNil(hoverIdx) && idx === history.length - 1);
          return (
            <g key={item.date} onMouseEnter={() => setHoverIdx(idx)} className="cursor-pointer">
              <rect
                x={chart.padX + idx * chart.slotW}
                y={0}
                width={chart.slotW}
                height={chart.height}
                fill="transparent"
              />
              <rect
                x={x}
                y={y}
                width={chart.barW}
                height={barH}
                rx={3}
                fill={isPositive ? 'var(--danger)' : 'var(--success)'}
                fillOpacity={isActive ? 1 : 0.65}
              />
            </g>
          );
        })}
      </svg>

      <div className="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums px-1">
        <span>{history[0]?.date.slice(5)}</span>
        <span>{history[Math.floor(history.length / 2)]?.date.slice(5)}</span>
        <span>{history[history.length - 1]?.date.slice(5)}</span>
      </div>
    </div>
  );
}

export default function CapitalFlowPanel({
  data,
  isLoading,
  days,
  onDaysChange,
  sectorPeriod,
  onSectorPeriodChange,
  onSelectSector
}: CapitalFlowPanelProps) {
  const [viewMode, setViewMode] = useState<FlowViewMode>('intraday');

  const handleViewChange = (v: string) => {
    if (!v) return;
    const next = v as FlowViewMode;
    setViewMode(next);
    if (next === '5d' && days !== 5) onDaysChange(5);
    else if (next === '10d' && days !== 10) onDaysChange(10);
    else if (next === '20d' && days !== 20) onDaysChange(20);
  };

  if (isLoading && !data) {
    return (
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Skeleton className="h-[340px] lg:col-span-6 rounded-xl" />
        <Skeleton className="h-[340px] lg:col-span-6 rounded-xl" />
      </section>
    );
  }

  if (!data) return null;

  const structure = data.todayStructure;
  const topInflow = data.sectorFlowLeaders.topInflow;
  const topOutflow = data.sectorFlowLeaders.topOutflow;

  const maxSectorAbs = Math.max(
    1e8,
    ...[...topInflow, ...topOutflow].map((s) => Math.abs(getSectorPeriodMetrics(s, sectorPeriod).mainNetInflow ?? 0))
  );

  const visibleHistory =
    viewMode === '5d'
      ? data.dailyHistory.slice(-5)
      : viewMode === '20d'
        ? data.dailyHistory.slice(-20)
        : data.dailyHistory.slice(-10);

  const streakText =
    data.consecutiveMainFlowDays > 0
      ? `主力连流入 ${data.consecutiveMainFlowDays} 日`
      : data.consecutiveMainFlowDays < 0
        ? `主力连流出 ${Math.abs(data.consecutiveMainFlowDays)} 日`
        : '主力持平';

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* 左卡：两市资金走向趋势 + 五档分层 */}
      <div className="lg:col-span-6 rounded-xl border border-border bg-card p-4 sm:p-5 flex flex-col justify-between gap-4">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Wallet className="size-4 text-muted-foreground shrink-0" />
              <h2 className="text-base font-semibold text-foreground">资金走向分析</h2>
              <HelpTip
                title="主力与五档资金流怎么看？"
                content="按单笔委托成交额切分的行业通用估算口径：「主力 = 超大单 + 大单」近似代表机构与游资大资金；「小单」近似代表散户零散资金。沪深两市五档之和严格守恒。"
                tip="红实线往上代表大资金持续买进，若主力流出而小单流入，多为大资金兑现、散户接盘。"
              />
            </div>

            <ToggleGroup
              type="single"
              value={viewMode}
              onValueChange={handleViewChange}
              className="bg-secondary/70 p-0.5 rounded-md border border-border/70 gap-0.5"
            >
              {(
                [
                  { value: 'intraday', label: '今日分时' },
                  { value: '5d', label: '近5日' },
                  { value: '10d', label: '近10日' },
                  { value: '20d', label: '近20日' }
                ] as const
              ).map((opt) => (
                <ToggleGroupItem
                  key={opt.value}
                  value={opt.value}
                  className="h-6 px-2 text-xs rounded-sm border-0 bg-transparent text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-[var(--surface-active)] data-[state=on]:text-foreground data-[state=on]:shadow-xs cursor-pointer"
                >
                  {opt.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          {/* 资金定性条 */}
          {structure && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-background/60 border border-border/80 px-3 py-2 text-xs">
              <span className="font-medium text-foreground">{structure.verdict}</span>
              <div className="flex items-center gap-2 tabular-nums">
                <span
                  className={cn(
                    'px-1.5 py-0.5 rounded-xs font-medium',
                    data.consecutiveMainFlowDays > 0
                      ? 'bg-[var(--up-soft)] text-[var(--danger)]'
                      : data.consecutiveMainFlowDays < 0
                        ? 'bg-[var(--down-soft)] text-[var(--success)]'
                        : 'bg-secondary text-muted-foreground'
                  )}
                >
                  {streakText}
                </span>
                <span className="text-muted-foreground">
                  5日累计{' '}
                  <strong className={getFinColorClass(data.sum5dMainNet)}>
                    {formatSignedYi(data.sum5dMainNet, 1)}
                  </strong>
                </span>
              </div>
            </div>
          )}

          {/* 图表区 */}
          {viewMode === 'intraday' ? (
            <IntradayFlowChart series={data.intradaySeries} />
          ) : (
            <DailyFlowBarChart history={visibleHistory} />
          )}
        </div>

        {/* 五档资金分层摘要 */}
        {structure && (
          <div className="grid grid-cols-5 gap-1.5 pt-3 border-t border-border/70">
            {[
              { label: '主力', val: structure.mainNetInflow, bold: true },
              { label: '超大单', val: structure.superLargeNetInflow },
              { label: '大单', val: structure.largeNetInflow },
              { label: '中单', val: structure.mediumNetInflow },
              { label: '小单', val: structure.smallNetInflow }
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-md bg-background/50 border border-border/60 px-1.5 py-2 text-center"
              >
                <div className="text-[11px] text-muted-foreground">{item.label}</div>
                <div
                  className={cn(
                    'text-xs sm:text-[13px] tabular-nums mt-0.5 truncate',
                    item.bold ? 'font-bold' : 'font-semibold',
                    getFinColorClass(item.val)
                  )}
                >
                  {formatSignedYi(item.val, 1)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 右卡：行业主力攻防 Top5 + 沪深港通跨境资金 */}
      <div className="lg:col-span-6 rounded-xl border border-border bg-card p-4 sm:p-5 flex flex-col justify-between gap-4">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <h3 className="text-base font-semibold text-foreground">行业主力攻防 Top 5</h3>
              <HelpTip
                title="行业主力攻防 Top 5"
                content="展示今天或最近 5/10 个交易日里，主力大资金买进最多和卖出最多的前 5 个一级行业，一眼看清钱从哪里流出、往哪里抱团。"
                tip="点击任意行业可直接查看该行业对应的可买 ETF 和指数基金。"
              />
            </div>
            <ToggleGroup
              type="single"
              value={sectorPeriod}
              onValueChange={(v) => v && onSectorPeriodChange(v as SectorPeriod)}
              className="bg-secondary/70 p-0.5 rounded-md border border-border/70 gap-0.5"
            >
              {(
                [
                  { value: '1d', label: '今日' },
                  { value: '5d', label: '近5日' },
                  { value: '10d', label: '近10日' }
                ] as const
              ).map((opt) => (
                <ToggleGroupItem
                  key={opt.value}
                  value={opt.value}
                  className="h-6 px-2.5 text-xs rounded-sm border-0 bg-transparent text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-[var(--surface-active)] data-[state=on]:text-foreground data-[state=on]:shadow-xs cursor-pointer"
                >
                  {opt.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* 净流入 Top 5 */}
            <div className="space-y-2">
              <div className="flex items-center gap-1 text-xs font-medium text-[var(--danger)]">
                <ArrowUpRight className="size-3.5" />
                <span>主力净流入居前</span>
              </div>
              <div className="space-y-1.5">
                {topInflow.map((sector) => {
                  const m = getSectorPeriodMetrics(sector, sectorPeriod);
                  const barPct = Math.max(8, Math.min(100, (Math.abs(m.mainNetInflow ?? 0) / maxSectorAbs) * 100));
                  return (
                    <button
                      key={sector.code}
                      type="button"
                      onClick={() => onSelectSector(sector)}
                      className="w-full text-left rounded-md border border-border/60 bg-background/40 hover:bg-secondary/60 px-2.5 py-1.5 transition-colors cursor-pointer space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-foreground truncate">{sector.name}</span>
                        <span className={cn('font-semibold tabular-nums shrink-0', getFinColorClass(m.mainNetInflow))}>
                          {formatSignedYi(m.mainNetInflow, 1)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="h-1 flex-1 rounded-full bg-secondary overflow-hidden">
                          <div className="h-full bg-[var(--danger)]/80" style={{ width: `${barPct}%` }} />
                        </div>
                        <span className={cn('text-[11px] tabular-nums shrink-0', getFinColorClass(m.changePct))}>
                          {formatSignedPct(m.changePct)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 净流出 Top 5 */}
            <div className="space-y-2">
              <div className="flex items-center gap-1 text-xs font-medium text-[var(--success)]">
                <ArrowDownRight className="size-3.5" />
                <span>主力净流出居前</span>
              </div>
              <div className="space-y-1.5">
                {topOutflow.map((sector) => {
                  const m = getSectorPeriodMetrics(sector, sectorPeriod);
                  const barPct = Math.max(8, Math.min(100, (Math.abs(m.mainNetInflow ?? 0) / maxSectorAbs) * 100));
                  return (
                    <button
                      key={sector.code}
                      type="button"
                      onClick={() => onSelectSector(sector)}
                      className="w-full text-left rounded-md border border-border/60 bg-background/40 hover:bg-secondary/60 px-2.5 py-1.5 transition-colors cursor-pointer space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-foreground truncate">{sector.name}</span>
                        <span className={cn('font-semibold tabular-nums shrink-0', getFinColorClass(m.mainNetInflow))}>
                          {formatSignedYi(m.mainNetInflow, 1)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="h-1 flex-1 rounded-full bg-secondary overflow-hidden">
                          <div className="h-full bg-[var(--success)]/80" style={{ width: `${barPct}%` }} />
                        </div>
                        <span className={cn('text-[11px] tabular-nums shrink-0', getFinColorClass(m.changePct))}>
                          {formatSignedPct(m.changePct)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* 沪深港通跨境资金 */}
        {data.crossBorder && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-3 border-t border-border/70">
            <div className="rounded-lg border border-border/70 bg-background/50 p-2.5 space-y-1">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Globe2 className="size-3.5 text-muted-foreground" />
                  <span>南向资金（港股通）</span>
                  <HelpTip
                    title="南向资金（港股通）"
                    content="内地资金通过港股通渠道买卖港股的实时净买入额，正数表示内地资金正在加仓港股。"
                    tip="直接参考于恒生指数、恒生科技、港股创新药等港股基金的资金面。"
                  />
                </span>
                <span className="text-[11px] tabular-nums">净买入</span>
              </div>
              <div
                className={cn('text-base font-bold tabular-nums', getFinColorClass(data.crossBorder.southboundNetBuy))}
              >
                {formatSignedYi(data.crossBorder.southboundNetBuy, 2)}
              </div>
              <div className="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                <span>沪港通 {formatSignedYi(data.crossBorder.southboundShNetBuy, 1)}</span>
                <span>深港通 {formatSignedYi(data.crossBorder.southboundSzNetBuy, 1)}</span>
              </div>
            </div>

            <div className="rounded-lg border border-border/70 bg-background/50 p-2.5 space-y-1">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <span>北向资金（陆股通）</span>
                  <HelpTip
                    title="北向资金（陆股通）"
                    content="境外资金通过港交所买卖 A 股的总成交额，用来观察外资参与活跃度。"
                    tip={data.crossBorder.northboundNote}
                  />
                </span>
                <span className="text-[11px] tabular-nums">总成交额</span>
              </div>
              <div className="text-base font-bold tabular-nums text-foreground">
                {formatTurnoverAmount(data.crossBorder.northboundTurnover)}
              </div>
              <div className="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                <span>
                  占两市{' '}
                  {!isNil(data.crossBorder.northboundShareOfMarket)
                    ? `${data.crossBorder.northboundShareOfMarket.toFixed(1)}%`
                    : '--'}
                </span>
                <span>
                  沪 {formatTurnoverAmount(data.crossBorder.northboundShTurnover)} · 深{' '}
                  {formatTurnoverAmount(data.crossBorder.northboundSzTurnover)}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
