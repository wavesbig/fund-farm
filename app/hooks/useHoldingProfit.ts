import { useCallback } from 'react';
import { isNumber } from 'lodash';
import type { Fund, Holding } from '@/types';
import { getHoldingSnapshot, getNavEarnings } from '../lib/holdingEarnings';
import { useStorageStore } from '../stores';
import { DAILY_EARNINGS_SCOPE_ALL } from '@/app/constants';
import { findDailyEarnings } from '../lib/dailyEarnings';
import { getFundProfitSource, type TradingDayContext } from '../lib/tradingCalendar';

export interface HoldingProfitResult {
  amount: number;
  nav: number;
  profitToday: number | null;
  profitDate: string;
  isEstimated: boolean;
  profitTotal: number | null;
  principalToday: number;
  dailyRate: number | null;
}

export interface UseHoldingProfitParams {
  activeGroupId?: string | null;
  tradingDay: TradingDayContext;
}

/**
 * 基金持仓与当日/累计收益计算逻辑自定义 Hook
 */
export function useHoldingProfit({ activeGroupId, tradingDay }: UseHoldingProfitParams) {
  const { today: todayStr, tradingDate: profitBasisDate } = tradingDay;
  const earnings = useStorageStore((s) => s.fundDailyEarnings);
  const dividends = useStorageStore((s) => s.fundDividends);
  const transactions = useStorageStore((s) => s.transactions);
  const getHoldingProfit = useCallback(
    (fund: Fund, holding: Holding, scopeGroupId: string | null = activeGroupId): HoldingProfitResult | null => {
      if (!holding || !Number.isFinite(holding.share)) return null;
      const source = getFundProfitSource(fund, profitBasisDate);
      const recorded = findDailyEarnings(
        earnings[scopeGroupId || DAILY_EARNINGS_SCOPE_ALL]?.[fund.code],
        profitBasisDate
      );
      const isEstimated = source === 'estimated' && !recorded;
      const nav = Number(fund.dwjz) || (isEstimated ? Number(fund.gsz) : 0);
      if (!Number.isFinite(nav) || nav <= 0) return null;

      const snapshot = getHoldingSnapshot(
        holding,
        transactions[fund.code],
        dividends[fund.code]?.list,
        scopeGroupId || null,
        profitBasisDate,
        todayStr
      );
      const amount = snapshot.currentShares * nav;
      const profitTotal = isNumber(holding.cost) ? amount - holding.cost * holding.share + snapshot.dividendCash : null;

      // 已公布的净值按归属日份额还原。历史确认值优先于盘中估算。
      let profitToday = snapshot.openingShares > 0 ? (recorded?.earnings ?? null) : null;
      if (source === 'confirmed') {
        profitToday = getNavEarnings(nav, Number(fund.lastNav), fund.zzl, snapshot) ?? profitToday;
      } else if (isEstimated) {
        profitToday = getNavEarnings(Number(fund.gsz), null, fund.gszzl, snapshot);
      }
      const principalToday = recorded ? (recorded.baseCostAmount ?? 0) : (snapshot.openingCost ?? 0);
      const dailyRate =
        profitToday != null && principalToday > 0 ? (profitToday / principalToday) * 100 : (recorded?.rate ?? null);
      return {
        amount,
        nav,
        profitToday,
        profitDate: profitBasisDate,
        isEstimated: isEstimated && profitToday != null,
        profitTotal,
        principalToday,
        dailyRate: profitToday == null ? null : dailyRate
      };
    },
    [todayStr, profitBasisDate, activeGroupId, earnings, dividends, transactions]
  );

  return { getHoldingProfit };
}
