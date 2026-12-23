'use client';

import { useMemo, useState } from 'react';
import { ArrowLeftRight, ChevronRight, Eye, EyeOff, Pin } from 'lucide-react';
import { cn, earningsClass, formatEarnings, formatMoney } from '@/lib/utils';
import { summarizeHoldings, type SummaryTabPortfolioTotals } from '../hooks/useSummaryCalculations';
import type { HoldingProfitResult } from '../hooks/useHoldingProfit';
import { summarizeEarnings } from '../lib/earningsPeriods';
import { getProfitLabels, type TradingDayContext } from '../lib/tradingCalendar';
import { useModalStore } from '../stores';
import type { DailyEarningItem, Fund, Holding } from '@/types';
import FitText from './FitText';

export interface GroupSummaryProps {
  funds: Fund[];
  holdings: Record<string, Holding>;
  scope: string;
  getProfit: (fund: Fund, holding: Holding) => HoldingProfitResult | null;
  summaryTotalsOverride?: SummaryTabPortfolioTotals;
  tradingDay: TradingDayContext;
  dailySeries: DailyEarningItem[];
  stickyTop?: number;
  isSticky?: boolean;
  onToggleSticky?: (sticky: boolean) => void;
  masked?: boolean;
  onToggleMasked?: () => void;
}

interface MetricProps {
  label: string;
  amount: number | null;
  rate: number | null;
  caption: string;
  masked: boolean;
}

function EarningsMetric({ label, amount, rate, caption, masked }: MetricProps) {
  const [showRate, setShowRate] = useState(false);
  const canToggle = rate != null;
  const displayingRate = showRate && canToggle;
  const value = displayingRate ? rate : amount;
  return (
    <button
      type="button"
      className="portfolio-metric"
      disabled={!canToggle || masked}
      onClick={() => setShowRate(!showRate)}
      title={canToggle ? '切换收益金额和收益率' : undefined}
    >
      <span className="portfolio-label">
        {displayingRate && label.endsWith('收益') ? label + '率' : label}
        {canToggle && <ArrowLeftRight size={12} aria-hidden />}
      </span>
      <FitText className={cn('portfolio-value', earningsClass(value, masked))} maxFontSize={20} minFontSize={12}>
        {masked ? '******' : formatEarnings(value, false, displayingRate)}
      </FitText>
      <span className="portfolio-caption">{caption}</span>
    </button>
  );
}

export default function GroupSummary({
  funds,
  holdings,
  scope,
  getProfit,
  summaryTotalsOverride,
  tradingDay,
  dailySeries,
  stickyTop = 0,
  isSticky = false,
  onToggleSticky,
  masked = false,
  onToggleMasked
}: GroupSummaryProps) {
  const [assetMasked, setAssetMasked] = useState(false);
  const summary = useMemo(() => {
    if (summaryTotalsOverride) return summaryTotalsOverride;
    const positions = funds.map((fund) => {
      const holding = holdings[fund.code];
      return { holding, profit: getProfit(fund, holding) };
    });
    return summarizeHoldings(positions);
  }, [funds, holdings, getProfit, summaryTotalsOverride]);

  if (!summary.hasHolding) return null;
  const { today, isTradingDay, isYesterdayTradingDay, tradingDate, previousTradingDate } = tradingDay;
  const { todayProfitLabel, yesterdayProfitLabel } = getProfitLabels(tradingDay);
  const previous = summarizeEarnings(dailySeries.filter((day) => day.date === previousTradingDate));
  const month = summarizeEarnings(
    dailySeries.filter((day) => day.date.startsWith(today.slice(0, 7)) && day.date <= today)
  );
  const closeStatus = isTradingDay
    ? isYesterdayTradingDay
      ? '交易日'
      : '交易日 · 昨日休市'
    : isYesterdayTradingDay
      ? '休市'
      : '今日和昨日均休市';
  const { hasAnyTodayData, estimatedCount, updatedCount, holdingCount } = summary;
  const source = !hasAnyTodayData
    ? '待更新'
    : !estimatedCount
      ? '已确认'
      : estimatedCount === updatedCount
        ? '估算'
        : '含估算';
  const progress = updatedCount < holdingCount && hasAnyTodayData ? ' ' + updatedCount + '/' + holdingCount : '';
  const hideAsset = masked || assetMasked;
  return (
    <div
      className={isSticky ? 'group-summary-sticky' : undefined}
      style={isSticky ? { top: stickyTop + 14 } : undefined}
    >
      <section className="group-summary-card" aria-label="资产与收益">
        <div className="portfolio-toolbar">
          <span className="truncate font-medium">{scope}资产（元）</span>
          <button type="button" aria-label={masked ? '显示资产' : '隐藏资产'} onClick={onToggleMasked}>
            {masked ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
          <span className="portfolio-session">
            {today.slice(5)} {closeStatus}
          </span>
          <button
            type="button"
            className="portfolio-details"
            onClick={() => useModalStore.setState({ portfolioEarningsOpen: true, portfolioEarningsScoped: true })}
          >
            收益明细 <ChevronRight size={15} aria-hidden />
          </button>
          <button
            type="button"
            aria-label={isSticky ? '取消吸顶固定' : '吸顶固定收益卡片'}
            aria-pressed={isSticky}
            onClick={() => onToggleSticky?.(!isSticky)}
          >
            <Pin size={15} fill={isSticky ? 'currentColor' : 'none'} />
          </button>
        </div>
        <div className="portfolio-metrics">
          <button
            type="button"
            className="portfolio-asset"
            aria-label={hideAsset ? '显示资产金额' : '隐藏资产金额'}
            disabled={masked}
            onClick={() => setAssetMasked(!assetMasked)}
          >
            <FitText maxFontSize={30} minFontSize={16}>
              {hideAsset ? '******' : summary.totalAsset == null ? '—' : formatMoney(summary.totalAsset)}
            </FitText>
          </button>
          <EarningsMetric
            label={todayProfitLabel}
            amount={hasAnyTodayData ? summary.totalProfitToday : null}
            rate={summary.todayReturnRate}
            caption={tradingDate.slice(5) + ' ' + source + progress}
            masked={masked}
          />
          <EarningsMetric
            label={yesterdayProfitLabel}
            amount={previous.earnings}
            rate={previous.rate}
            caption={previousTradingDate.slice(5) + (previous.days ? ' 已确认' : ' 暂无记录')}
            masked={masked}
          />
          <EarningsMetric
            label="本月收益"
            amount={month.earnings}
            rate={month.rate}
            caption={month.days ? '已记录 ' + month.days + ' 天' : '暂无记录'}
            masked={masked}
          />
          <EarningsMetric
            label="持有收益"
            amount={summary.totalHoldingReturn}
            rate={summary.returnRate}
            caption="按最新净值"
            masked={masked}
          />
        </div>
      </section>
    </div>
  );
}
