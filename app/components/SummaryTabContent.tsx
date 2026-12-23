'use client';

import * as React from 'react';
import GroupSummary from './GroupSummary';
import GroupAccountSummaryCard, { type SparklinePoint } from './GroupAccountSummaryCard';
import { SUMMARY_SOURCE_GLOBAL } from '@/app/constants';
import type { Fund, Holding, DailyEarningItem } from '@/types';
import type { TradingDayContext } from '../lib/tradingCalendar';

export interface SummaryCardItem {
  groupId: string;
  groupName: string;
  totalAsset: number;
  holdingReturn: number;
  holdingReturnPercent: number;
  accountReturn: number;
  accountReturnPercent: number;
  hasAnyTodayData: boolean;
  hasEstimate: boolean;
  partial: boolean;
  upCount: number;
  downCount: number;
  sparkSeries?: SparklinePoint[];
}

export interface SummaryTabContentProps {
  funds: Fund[];
  holdings: Record<string, Holding>;
  scope: string;
  getProfit: (fund: Fund, holding: Holding) => any;
  summaryTabPortfolioTotals: any;
  dailySeries: DailyEarningItem[];
  tradingDay: TradingDayContext;
  navbarHeight: number;
  filterBarHeight: number;
  isGroupSummarySticky: boolean;
  setIsGroupSummarySticky: (next: boolean) => void;
  maskAmounts: boolean;
  setMaskAmounts: React.Dispatch<React.SetStateAction<boolean>> | ((val: (v: boolean) => boolean) => void);
  summaryCardItems: SummaryCardItem[];
  isMobile: boolean;
  startTransition: React.TransitionStartFunction;
  setCurrentTab: (tab: string) => void;
}

export default function SummaryTabContent({
  funds,
  holdings,
  scope,
  getProfit,
  summaryTabPortfolioTotals,
  dailySeries,
  tradingDay,
  navbarHeight,
  filterBarHeight,
  isGroupSummarySticky,
  setIsGroupSummarySticky,
  maskAmounts,
  setMaskAmounts,
  summaryCardItems,
  isMobile,
  startTransition,
  setCurrentTab
}: SummaryTabContentProps) {
  return (
    <>
      <GroupSummary
        funds={funds}
        holdings={holdings}
        scope={scope}
        getProfit={getProfit}
        summaryTotalsOverride={summaryTabPortfolioTotals}
        tradingDay={tradingDay}
        dailySeries={dailySeries}
        stickyTop={navbarHeight + filterBarHeight + (isMobile ? -14 : 0)}
        isSticky={isGroupSummarySticky}
        onToggleSticky={(next: boolean) => setIsGroupSummarySticky(next)}
        masked={maskAmounts}
        onToggleMasked={() => (setMaskAmounts as any)((v: boolean) => !v)}
      />
      {summaryCardItems.length > 0 && (
        <div
          className="grid"
          style={{
            marginTop: 10,
            gridColumn: 'span 12',
            gap: isMobile ? 10 : 16
          }}
        >
          {summaryCardItems.map((row) => (
            <div
              key={row.groupId}
              style={{
                minWidth: 0,
                gridColumn: isMobile ? 'span 12' : 'span 6'
              }}
            >
              <GroupAccountSummaryCard
                onActivate={() =>
                  startTransition(() => setCurrentTab(row.groupId === SUMMARY_SOURCE_GLOBAL ? 'all' : row.groupId))
                }
                groupName={row.groupName}
                totalAsset={row.totalAsset}
                holdingReturn={row.holdingReturn}
                holdingReturnPercent={row.holdingReturnPercent}
                accountReturn={row.accountReturn}
                accountReturnPercent={row.accountReturnPercent}
                hasAnyTodayData={row.hasAnyTodayData}
                accountReturnLabel={
                  tradingDay.tradingDate.slice(5) +
                  (row.partial ? ' 部分' : ' ') +
                  (row.hasEstimate ? '估算收益' : '收益')
                }
                upCount={row.upCount}
                downCount={row.downCount}
                sparkSeries={row.sparkSeries}
                masked={maskAmounts}
              />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
