'use client';

import React, { useState } from 'react';
import { isNil } from 'lodash';
import {
  Activity,
  ChevronDown,
  Flame,
  RefreshCw,
  Sparkles,
  TrendingUp,
  BarChart2,
  Scale,
  X,
  AlertTriangle
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { MarketAiBriefResponse, MarketSentimentOverview } from '@/app/lib/market/types';
import {
  formatSignedPct,
  formatSignedYi,
  formatTurnoverAmount,
  getFinColorClass,
  getSentimentVisualMeta
} from './formatters';
import HelpTip from './HelpTip';

export interface SentimentPanelProps {
  data?: MarketSentimentOverview;
  isLoading: boolean;
  isRefreshing: boolean;
  onRefresh: () => void;
  aiBrief: MarketAiBriefResponse | null;
  aiLoading: boolean;
  aiError: string | null;
  onRequestAiBrief: (force?: boolean) => void;
  onDismissAiBrief: () => void;
  onOpenAiSettings: () => void;
}

function SentimentGauge({ score, stroke }: { score: number; stroke: string }) {
  const safeScore = Math.max(0, Math.min(100, score));
  const radius = 42;
  const circumference = Math.PI * radius;
  const offset = circumference * (1 - safeScore / 100);

  return (
    <div className="relative flex flex-col items-center justify-center w-[112px] h-[68px] shrink-0">
      <svg viewBox="0 0 100 58" className="w-full h-full overflow-visible" aria-hidden="true">
        <path
          d="M 8 52 A 42 42 0 0 1 92 52"
          fill="none"
          stroke="currentColor"
          strokeWidth="8"
          strokeLinecap="round"
          className="text-border/70"
        />
        <path
          d="M 8 52 A 42 42 0 0 1 92 52"
          fill="none"
          stroke={stroke}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.35s ease' }}
        />
      </svg>
      <div className="absolute bottom-0.5 flex flex-col items-center leading-none">
        <span className="text-[22px] font-bold tracking-tight tabular-nums text-foreground">{safeScore}</span>
        <span className="text-[11px] text-muted-foreground mt-0.5">温度</span>
      </div>
    </div>
  );
}

const SENTIMENT_PLAIN_HINT: Record<MarketSentimentOverview['level'], string> = {
  ice: '市场很冷、跌多涨少，适合多看少动或耐心观望。',
  cold: '情绪偏谨慎，赚钱难度较高，注意控制仓位节奏。',
  neutral: '市场处于震荡分化状态，更看重选对板块方向。',
  warm: '整体偏暖活跃、赚钱效应较好，主线相对清晰。',
  hot: '情绪很热、普涨明显，持有可顺势观察，短线追高需谨慎。'
};

const BREAKDOWN_LABELS: Array<{
  key: keyof MarketSentimentOverview['breakdown'];
  label: string;
  weight: string;
}> = [
  { key: 'breadthScore', label: '涨跌广度', weight: '30%' },
  { key: 'limitScore', label: '封板赚钱效应', weight: '25%' },
  { key: 'flowScore', label: '主力资金态度', weight: '20%' },
  { key: 'volumeScore', label: '成交量能活跃', weight: '15%' },
  { key: 'indexScore', label: '核心宽基强弱', weight: '10%' }
];

export default function SentimentPanel({
  data,
  isLoading,
  isRefreshing,
  onRefresh,
  aiBrief,
  aiLoading,
  aiError,
  onRequestAiBrief,
  onDismissAiBrief,
  onOpenAiSettings
}: SentimentPanelProps) {
  const [showBreakdown, setShowBreakdown] = useState(false);

  if (isLoading && !data) {
    return (
      <section className="rounded-xl border border-border bg-card p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-5 w-36" />
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-24 rounded-sm" />
            <Skeleton className="h-8 w-8 rounded-sm" />
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <Skeleton className="h-28 lg:col-span-4 rounded-lg" />
          <Skeleton className="h-28 lg:col-span-2 rounded-lg" />
          <Skeleton className="h-28 lg:col-span-2 rounded-lg" />
          <Skeleton className="h-28 lg:col-span-2 rounded-lg" />
          <Skeleton className="h-28 lg:col-span-2 rounded-lg" />
        </div>
      </section>
    );
  }

  if (!data) {
    return (
      <section className="rounded-xl border border-border bg-card p-5 flex items-center justify-between gap-4">
        <div className="text-sm text-muted-foreground">暂时无法加载市场情绪数据，请稍后重试。</div>
        <Button variant="outline" size="sm" onClick={onRefresh} className="cursor-pointer">
          <RefreshCw className="size-3.5 mr-1.5" />
          重试
        </Button>
      </section>
    );
  }

  const meta = getSentimentVisualMeta(data.level);
  const totalBreadth = Math.max(1, data.breadth.totalCount);
  const upPct = (data.breadth.upCount / totalBreadth) * 100;
  const flatPct = (data.breadth.flatCount / totalBreadth) * 100;
  const downPct = (data.breadth.downCount / totalBreadth) * 100;

  const styleLabel =
    data.styleComparison.leader === 'growth'
      ? '双创成长占优'
      : data.styleComparison.leader === 'large_cap'
        ? '大盘蓝筹占优'
        : '大小盘均衡';

  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:p-5 space-y-4">
      {/* 头部标题与操作条 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5">
            <Activity className="size-4 text-muted-foreground shrink-0" />
            <h2 className="text-base font-semibold text-foreground">市场情绪温度计</h2>
            <HelpTip
              title="情绪温度计（0~100 分）"
              content="把全市场涨跌家数、涨停封板情况、主力资金态度、成交量能和宽基指数强弱合在一起打分，直观反映今天市场是冷是热。"
              tip="0~40 偏冷谨慎 · 41~60 震荡分化 · 61~80 偏暖活跃 · 81~100 过热防追高"
            />
          </div>
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-xs text-xs font-medium bg-secondary text-secondary-foreground tabular-nums">
            <span
              className={cn(
                'size-1.5 rounded-full',
                data.isTradingSession ? 'bg-[var(--danger)]' : 'bg-muted-foreground/60'
              )}
            />
            {data.tradeDate} · {data.sessionLabel}
          </span>
          {data.degradedSources.length > 0 && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-xs text-xs bg-[var(--warning-soft)] text-[var(--warning)] border border-[var(--warning-border)] cursor-default">
                  <AlertTriangle className="size-3" />
                  部分源降级
                </span>
              </TooltipTrigger>
              <TooltipContent>
                <p>暂未返回的子源：{data.degradedSources.join(', ')}，已按其余维度自动重算</p>
              </TooltipContent>
            </Tooltip>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onRequestAiBrief(false)}
            disabled={aiLoading}
            className="h-8 px-3 text-xs font-medium cursor-pointer gap-1.5 bg-[var(--primary-soft)] text-[var(--portfolio-link)] border-[var(--primary-border)] hover:bg-primary hover:text-primary-foreground hover:border-primary transition-colors"
          >
            <Sparkles className={cn('size-3.5', aiLoading && 'animate-pulse')} />
            {aiLoading ? '解读生成中...' : 'AI 盘面简评'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="size-8 cursor-pointer text-muted-foreground hover:text-foreground"
            aria-label="刷新市场情报"
          >
            <RefreshCw className={cn('size-3.5', isRefreshing && 'animate-spin')} />
          </Button>
        </div>
      </div>

      {/* 核心栅格：情绪主卡 + 4个KPI卡片 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* 情绪主卡 */}
        <div className="lg:col-span-4 rounded-lg border border-border bg-background/50 p-3.5 flex flex-col justify-between gap-2.5">
          <div className="flex items-center gap-3.5">
            <SentimentGauge score={data.score} stroke={meta.stroke} />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={cn('px-2 py-0.5 text-xs font-semibold rounded-xs border', meta.badgeClass)}>
                  {data.label}
                </span>
                {!isNil(data.mainNetInflow) && (
                  <span className={cn('text-xs font-semibold tabular-nums', getFinColorClass(data.mainNetInflow))}>
                    主力 {formatSignedYi(data.mainNetInflow, 1)}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
                {SENTIMENT_PLAIN_HINT[data.level]}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowBreakdown((v) => !v)}
            className="flex items-center justify-between w-full pt-2 border-t border-border/70 text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <span>查看 5 维情绪打分构成</span>
            <ChevronDown className={cn('size-3.5 transition-transform duration-150', showBreakdown && 'rotate-180')} />
          </button>
        </div>

        {/* KPI 1：全A涨跌广度 */}
        <div className="lg:col-span-2 rounded-lg border border-border bg-background/50 p-3.5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <span>全 A 涨跌广度</span>
              <HelpTip
                title="全 A 涨跌广度"
                content="统计全市场 5,000 多只股票里，今天有多少在涨、多少在跌。"
                tip="占比高于 60% 通常是普涨好赚钱；若指数红但下跌家数多，说明只是少数大权重拉盘。"
              />
            </span>
            <TrendingUp className="size-3.5 text-muted-foreground/70" />
          </div>
          <div>
            <div className="flex items-baseline justify-between gap-1">
              <span
                className={cn(
                  'text-lg font-bold tabular-nums',
                  data.breadth.upRatio >= 50 ? 'text-[var(--danger)]' : 'text-[var(--success)]'
                )}
              >
                {data.breadth.upRatio.toFixed(1)}%
              </span>
              <span className="text-xs text-muted-foreground">上涨占比</span>
            </div>
            <div className="mt-2 h-2 w-full rounded-xs overflow-hidden flex bg-secondary">
              <div style={{ width: `${upPct}%` }} className="bg-[var(--danger)] h-full" />
              <div style={{ width: `${flatPct}%` }} className="bg-muted-foreground/40 h-full" />
              <div style={{ width: `${downPct}%` }} className="bg-[var(--success)] h-full" />
            </div>
          </div>
          <div className="flex items-center justify-between text-xs tabular-nums">
            <span className="text-[var(--danger)] font-medium">涨 {data.breadth.upCount}</span>
            <span className="text-muted-foreground">平 {data.breadth.flatCount}</span>
            <span className="text-[var(--success)] font-medium">跌 {data.breadth.downCount}</span>
          </div>
        </div>

        {/* KPI 2：涨跌停与赚钱效应 */}
        <div className="lg:col-span-2 rounded-lg border border-border bg-background/50 p-3.5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <span>涨跌停 / 封板率</span>
              <HelpTip
                title="涨跌停与封板率"
                content="涨停多、跌停少说明短线人气旺。「封板率」是封住涨停没被砸开的比例；「炸板」指盘中涨停又回落；「最高连板」代表短线龙头连涨天数。"
                tip="封板率超过 75% 通常说明资金承接坚决，情绪较强。"
              />
            </span>
            <Flame className="size-3.5 text-muted-foreground/70" />
          </div>
          {data.limitStats ? (
            <>
              <div className="flex items-baseline gap-2 tabular-nums">
                <span className="text-lg font-bold text-[var(--danger)]">{data.limitStats.limitUpCount}</span>
                <span className="text-xs text-muted-foreground">/</span>
                <span className="text-base font-semibold text-[var(--success)]">{data.limitStats.limitDownCount}</span>
                <span className="text-xs text-muted-foreground ml-auto">
                  最高 <strong className="text-foreground">{data.limitStats.maxConsecutiveBoards}</strong> 板
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                <span>
                  封板率{' '}
                  <strong className="text-foreground">
                    {!isNil(data.limitStats.sealRate) ? `${data.limitStats.sealRate.toFixed(1)}%` : '--'}
                  </strong>
                </span>
                <span>炸板 {data.limitStats.brokenBoardCount}</span>
              </div>
            </>
          ) : (
            <div className="text-xs text-muted-foreground py-3">涨跌停池暂不可用</div>
          )}
        </div>

        {/* KPI 3：两市+北证成交额 */}
        <div className="lg:col-span-2 rounded-lg border border-border bg-background/50 p-3.5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <span>全 A 成交量能</span>
              <HelpTip
                title="全 A 成交量能"
                content="沪、深、北三市一共买卖了多少钱，用来衡量市场活跃度。右侧百分比是对比最近 5 个交易日平均成交额的增减。"
                tip="放量上涨通常更有持续性；持续缩量说明场外资金偏观望。"
              />
            </span>
            <BarChart2 className="size-3.5 text-muted-foreground/70" />
          </div>
          <div>
            <div className="flex items-baseline justify-between gap-1 tabular-nums">
              <span className="text-lg font-bold text-foreground">
                {formatTurnoverAmount(data.turnover.totalAmount)}
              </span>
              {!isNil(data.turnover.vsAvg5dRatio) && (
                <span className={cn('text-xs font-semibold', getFinColorClass(data.turnover.vsAvg5dRatio))}>
                  {formatSignedPct(data.turnover.vsAvg5dRatio, 1)}
                </span>
              )}
            </div>
            <div className="text-xs text-muted-foreground mt-0.5 tabular-nums">
              {data.turnover.estimatedFullDayAmount
                ? `预估全天 ${formatTurnoverAmount(data.turnover.estimatedFullDayAmount)}`
                : '对比近 5 日均量'}
            </div>
          </div>
          <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
            <span>沪 {formatTurnoverAmount(data.turnover.shAmount)}</span>
            <span>深 {formatTurnoverAmount(data.turnover.szAmount)}</span>
          </div>
        </div>

        {/* KPI 4：大小盘风格强弱 */}
        <div className="lg:col-span-2 rounded-lg border border-border bg-background/50 p-3.5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <span>市场风格强弱</span>
              <HelpTip
                title="大小盘风格强弱"
                content="「大盘蓝筹」看沪深300与上证50（大市值蓝筹公司）；「双创成长」看创业板指与科创50（科技与成长方向）。"
                tip="方便对照你手里持有的蓝筹宽基或科技成长类基金今天是否处于占优风格。"
              />
            </span>
            <Scale className="size-3.5 text-muted-foreground/70" />
          </div>
          <div>
            <span className="inline-flex px-2 py-0.5 rounded-xs text-xs font-semibold bg-secondary text-secondary-foreground">
              {styleLabel}
            </span>
          </div>
          <div className="space-y-1 text-xs tabular-nums">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">大盘蓝筹</span>
              <span className={cn('font-semibold', getFinColorClass(data.styleComparison.largeCapAvgPct))}>
                {formatSignedPct(data.styleComparison.largeCapAvgPct)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">双创成长</span>
              <span className={cn('font-semibold', getFinColorClass(data.styleComparison.growthAvgPct))}>
                {formatSignedPct(data.styleComparison.growthAvgPct)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 可展开的 5 维情绪打分明细 */}
      {showBreakdown && (
        <div className="rounded-lg border border-border bg-background/40 p-3.5 grid grid-cols-2 sm:grid-cols-5 gap-3">
          {BREAKDOWN_LABELS.map(({ key, label, weight }) => {
            const val = data.breakdown[key];
            return (
              <div key={key} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">
                    {label} <span className="opacity-65">({weight})</span>
                  </span>
                  <span className="font-semibold tabular-nums text-foreground">
                    {!isNil(val) ? Math.round(val) : '--'}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-xs bg-secondary overflow-hidden">
                  <div
                    className={cn('h-full rounded-xs', meta.barClass)}
                    style={{ width: `${!isNil(val) ? Math.max(2, Math.min(100, val)) : 0}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* AI 盘面简评卡片（按需展示） */}
      {(aiBrief || aiError) && (
        <div className="rounded-lg border border-[var(--primary-border)] bg-[var(--primary-soft)] p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <Sparkles className="size-3.5 text-[var(--portfolio-link)]" />
              <span>AI 盘面与持仓适配简评</span>
              {aiBrief && (
                <span className="text-muted-foreground font-normal tabular-nums">
                  {aiBrief.model} · {aiBrief.cached ? '缓存命中' : '刚刚生成'}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              {aiBrief && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onRequestAiBrief(true)}
                  disabled={aiLoading}
                  className="h-6 px-2 text-xs cursor-pointer text-muted-foreground hover:text-foreground"
                >
                  重新生成
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={onDismissAiBrief}
                className="size-6 cursor-pointer text-muted-foreground hover:text-foreground"
                aria-label="收起 AI 简评"
              >
                <X className="size-3.5" />
              </Button>
            </div>
          </div>

          {aiError ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>{aiError}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onOpenAiSettings}
                className="h-7 px-2.5 text-xs cursor-pointer"
              >
                前往配置 AI 模型
              </Button>
            </div>
          ) : (
            aiBrief && (
              <>
                <div className="text-xs sm:text-[13px] leading-relaxed text-foreground/90 whitespace-pre-wrap">
                  {aiBrief.content}
                </div>
                <div className="text-[11px] text-muted-foreground pt-1 border-t border-border/50">
                  {aiBrief.disclaimer}
                </div>
              </>
            )
          )}
        </div>
      )}
    </section>
  );
}
