'use client';

import { useMemo, useEffect } from 'react';
import { isArray, isNumber, isPlainObject } from 'lodash';
import { useShallow } from 'zustand/react/shallow';
import { useStorageStore } from '../stores';
import { SUMMARY_TAB_ID, SUMMARY_SOURCE_GLOBAL, DAILY_EARNINGS_SCOPE_ALL } from '@/app/constants';
import { aggregatePortfolioDailyEarnings } from '../lib/dailyEarnings';
import type { SummaryCardItem } from '@/app/components/SummaryTabContent';
import type { FundGroup, Holding } from '@/types';
import type { HoldingProfitResult } from './useHoldingProfit';

export interface UseSummaryCalculationsParams {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  getHoldingProfit: (fund: any, holding: any, scopeGid?: string | null) => any;
}

interface Position {
  holding: Holding;
  profit: HoldingProfitResult | null;
}

export function summarizeHoldings(positions: Position[]) {
  let totalAsset: number | null = null;
  let totalProfitToday = 0;
  let totalHoldingReturn: number | null = null;
  let totalCost = 0;
  let principalToday = 0;
  let holdingCount = 0;
  let updatedCount = 0;
  let estimatedCount = 0;
  let completeDailyCost = true;
  let singleRate: number | null = null;

  for (const { holding, profit } of positions) {
    if (!holding || !isNumber(holding.share)) continue;
    holdingCount++;
    if (!profit || !Number.isFinite(profit.amount)) continue;
    totalAsset = (totalAsset ?? 0) + Math.round(profit.amount * 100) / 100;
    if (profit.profitToday != null) {
      updatedCount++;
      singleRate = profit.dailyRate;
      if (profit.isEstimated) estimatedCount++;
      totalProfitToday += profit.profitToday;
      principalToday += profit.principalToday;
      if (!(profit.principalToday > 0)) completeDailyCost = false;
    }
    if (profit.profitTotal != null && isNumber(holding.cost)) {
      totalHoldingReturn = (totalHoldingReturn ?? 0) + profit.profitTotal;
      totalCost += holding.cost * holding.share;
    }
  }
  return {
    totalAsset,
    totalProfitToday,
    totalHoldingReturn,
    hasHolding: holdingCount > 0,
    holdingCount,
    updatedCount,
    estimatedCount,
    returnRate: totalCost > 0 ? (totalHoldingReturn / totalCost) * 100 : null,
    todayReturnRate:
      updatedCount === 1
        ? singleRate
        : completeDailyCost && principalToday > 0
          ? (totalProfitToday / principalToday) * 100
          : null,
    hasAnyTodayData: updatedCount > 0
  };
}

export type SummaryTabPortfolioTotals = ReturnType<typeof summarizeHoldings>;

export interface UseSummaryCalculationsReturn {
  groupsWithHoldings: FundGroup[];
  summaryTabPortfolioTotals: SummaryTabPortfolioTotals;
  hasGlobalPortfolioForSummary: boolean;
  showPortfolioSummaryTab: boolean;
  summaryMergedHoldings: Record<string, any>;
  summaryHoldingSourceGroupByCode: Record<string, string>;
  summaryCardItems: SummaryCardItem[];
}

/**
 * 虚拟 Summary Tab 收益/汇总资产计算 Hook
 */
export function useSummaryCalculations({
  currentTab,
  setCurrentTab,
  getHoldingProfit
}: UseSummaryCalculationsParams): UseSummaryCalculationsReturn {
  const { funds, holdings, groupHoldings, groups, fundDailyEarnings } = useStorageStore(
    useShallow((s) => ({
      funds: s.funds,
      holdings: s.holdings,
      groupHoldings: s.groupHoldings,
      groups: s.groups,
      fundDailyEarnings: s.fundDailyEarnings
    }))
  );

  // 1. 过滤出当前含有持仓的自定义分组
  const groupsWithHoldings = useMemo(() => {
    const fundByCode = new Map((isArray(funds) ? funds : []).map((f) => [f.code, f]));
    return (groups || []).filter((g) => {
      if (!g?.id || !isArray(g.codes)) return false;
      const bucket = groupHoldings[g.id] || {};
      return g.codes.some((code) => {
        const fund = fundByCode.get(code);
        const h = bucket[code];
        if (!fund || !h) return false;
        const p = getHoldingProfit(fund, h, g.id);
        return p && Number.isFinite(p.amount) && p.amount >= 0;
      });
    });
  }, [groups, groupHoldings, funds, getHoldingProfit]);

  // 2. 计算「全部」全局 + 各自定义分组账本的累加数据
  const summaryTabPortfolioTotals = useMemo(() => {
    const fundByCode = new Map((isArray(funds) ? funds : []).map((f) => [f.code, f]));
    const positions: Position[] = [];
    const accumulate = (fund, holding, groupId) => {
      if (fund && holding) positions.push({ holding, profit: getHoldingProfit(fund, holding, groupId) });
    };

    Object.entries(holdings || {}).forEach(([code, h]) => {
      accumulate(fundByCode.get(code), h, null);
    });
    (groups || []).forEach((g) => {
      if (!g?.id) return;
      const bucket = groupHoldings[g.id] || {};
      Object.entries(bucket).forEach(([code, h]) => {
        accumulate(fundByCode.get(code), h, g.id);
      });
    });

    return summarizeHoldings(positions);
  }, [funds, holdings, groupHoldings, groups, getHoldingProfit]);

  // 3. 全局持仓在 Summary 中是否有持仓占比
  const hasGlobalPortfolioForSummary = useMemo(() => {
    const fundByCode = new Map((isArray(funds) ? funds : []).map((f) => [f.code, f]));
    return Object.entries(holdings || {}).some(([code, h]) => {
      const fund = fundByCode.get(code);
      if (!fund || !h) return false;
      const p = getHoldingProfit(fund, h, null);
      return p && Number.isFinite(p.amount) && p.amount >= 0;
    });
  }, [funds, holdings, getHoldingProfit]);

  const showPortfolioSummaryTab = summaryTabPortfolioTotals.hasHolding;

  // 4. 多分组汇总持仓合并与最优数据选择
  const { summaryMergedHoldings, summaryHoldingSourceGroupByCode } = useMemo(() => {
    const fundByCode = new Map((isArray(funds) ? funds : []).map((f) => [f.code, f]));
    const merged: Record<string, any> = {};
    const sourceByCode: Record<string, string> = {};
    const codes = new Set<string>();
    Object.entries(holdings || {}).forEach(([code, h]) => {
      const fund = fundByCode.get(code);
      if (!fund || !h) return;
      const p = getHoldingProfit(fund, h, null);
      if (p && Number.isFinite(p.amount) && p.amount >= 0) codes.add(code);
    });
    for (const g of groupsWithHoldings) {
      for (const c of g.codes || []) codes.add(c);
    }
    for (const code of codes) {
      const fund = fundByCode.get(code);
      if (!fund) continue;
      let bestAmt = -Infinity;
      let bestH: any = null;
      let bestGid: string | null = null;
      const globalH = holdings[code];
      if (globalH) {
        const p = getHoldingProfit(fund, globalH, null);
        const amt = p?.amount;
        if (Number.isFinite(amt) && amt > bestAmt) {
          bestAmt = amt;
          bestH = globalH;
          bestGid = SUMMARY_SOURCE_GLOBAL;
        }
      }
      for (const g of groupsWithHoldings) {
        const h = groupHoldings[g.id]?.[code];
        if (!h) continue;
        const p = getHoldingProfit(fund, h, g.id);
        const amt = p?.amount;
        if (!Number.isFinite(amt)) continue;
        if (amt > bestAmt) {
          bestAmt = amt;
          bestH = h;
          bestGid = g.id;
        }
      }
      if (bestH != null && bestGid != null) {
        merged[code] = bestH;
        sourceByCode[code] = bestGid;
      }
    }
    return { summaryMergedHoldings: merged, summaryHoldingSourceGroupByCode: sourceByCode };
  }, [groupsWithHoldings, groupHoldings, funds, getHoldingProfit, holdings]);

  // 5. 自动跳转：当位于汇总且所有持仓都被清空时，跳回全部 Tab
  useEffect(() => {
    if (currentTab === SUMMARY_TAB_ID && !summaryTabPortfolioTotals.hasHolding) {
      setCurrentTab('all');
    }
  }, [currentTab, summaryTabPortfolioTotals.hasHolding, setCurrentTab]);

  // 6. 各分组详情卡片数据计算
  const summaryCardItems = useMemo<SummaryCardItem[]>(() => {
    if (currentTab !== SUMMARY_TAB_ID) return [];
    const items: SummaryCardItem[] = [];

    const addCard = (groupId: string, groupName: string, groupFunds, bucket, scope: string | null) => {
      const positions = groupFunds.map((fund) => ({
        holding: bucket[fund.code],
        profit: getHoldingProfit(fund, bucket[fund.code], scope)
      }));
      const totals = summarizeHoldings(positions);
      const daily = fundDailyEarnings?.[scope ?? DAILY_EARNINGS_SCOPE_ALL];
      const dailySeries = aggregatePortfolioDailyEarnings(isPlainObject(daily) ? daily : {});
      let cumulative = 0;
      const sparkSeries = dailySeries.map((point) => {
        cumulative += point.earnings;
        return { date: point.date, earnings: cumulative };
      });

      items.push({
        groupId,
        groupName,
        totalAsset: totals.totalAsset,
        holdingReturn: totals.totalHoldingReturn,
        holdingReturnPercent: totals.returnRate,
        accountReturn: totals.totalProfitToday,
        accountReturnPercent: totals.todayReturnRate,
        hasAnyTodayData: totals.hasAnyTodayData,
        hasEstimate: totals.estimatedCount > 0,
        partial: totals.updatedCount > 0 && totals.updatedCount < totals.holdingCount,
        upCount: positions.filter(({ profit }) => profit?.profitToday > 0).length,
        downCount: positions.filter(({ profit }) => profit?.profitToday < 0).length,
        sparkSeries
      });
    };

    if (hasGlobalPortfolioForSummary) addCard(SUMMARY_SOURCE_GLOBAL, '全部', funds, holdings, null);
    for (const group of groupsWithHoldings) {
      const groupFunds = funds.filter((fund) => group.codes.includes(fund.code));
      addCard(group.id, group.name || '分组', groupFunds, groupHoldings[group.id] || {}, group.id);
    }
    return items;
  }, [
    currentTab,
    groupsWithHoldings,
    funds,
    groupHoldings,
    holdings,
    getHoldingProfit,
    fundDailyEarnings,
    hasGlobalPortfolioForSummary
  ]);

  return {
    groupsWithHoldings,
    summaryTabPortfolioTotals,
    hasGlobalPortfolioForSummary,
    showPortfolioSummaryTab,
    summaryMergedHoldings,
    summaryHoldingSourceGroupByCode,
    summaryCardItems
  };
}
