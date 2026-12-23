import findLast from 'lodash/findLast.js';
import isArray from 'lodash/isArray.js';
import type { Holding, Transaction } from '@/types';

interface Dividend {
  date: string;
  dividend: number;
  nav: number;
}

/** 还原指定净值日开盘时的持仓。申赎按当日净值成交，只影响之后的收益。 */
export function getHoldingSnapshot(
  holding: Holding & { dividendMethod?: string },
  transactions: Transaction[],
  dividends: Dividend[],
  groupId: string | null,
  date: string,
  today = date
) {
  // 按成交日期倒序撤销交易。加仓改变均价，减仓保留单位成本。
  const trades = (isArray(transactions) ? transactions : [])
    .filter((tx) => tx?.date && !tx.isHistoryOnly && (tx.groupId || null) === groupId && Number(tx.share) > 0)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.timestamp || 0) - (a.timestamp || 0));
  const firstPurchase = holding.firstPurchaseDate || findLast(trades, (tx) => tx.type === 'buy')?.date;
  function positionBefore(day: string) {
    if (holding.firstPurchaseDate && day <= holding.firstPurchaseDate) return { shares: 0, cost: null };
    let shares = holding.share;
    let cost = holding.cost * shares;
    for (const tx of trades) {
      if (tx.date < day) break;
      const quantity = Number(tx.share);
      if (tx.type === 'buy') {
        const paid = Number(tx.amount) || Number(tx.price) * quantity;
        cost = paid > 0 ? cost - paid : NaN;
        shares -= quantity;
      } else if (tx.type === 'sell') {
        cost = shares > 0 ? (cost / shares) * (shares + quantity) : NaN;
        shares += quantity;
      }
    }
    return { shares: Math.max(0, shares), cost: shares > 0 && cost > 0 && Number.isFinite(cost) ? cost : null };
  }

  const opening = positionBefore(date);
  let openingShares = opening.shares;
  let reinvested = 0;
  let dividendCash = 0;
  let dividendPerShare = 0;
  if (firstPurchase && isArray(dividends)) {
    for (const div of [...dividends].sort((a, b) => a.date.localeCompare(b.date))) {
      if (div.date <= firstPurchase || div.date > today || !(div.dividend > 0)) continue;
      const payout = (positionBefore(div.date).shares + reinvested) * div.dividend;
      if (div.date === date) dividendPerShare += Number(div.dividend);
      if (holding.dividendMethod === 'cash') {
        dividendCash += payout;
      } else if (div.nav > 0) {
        reinvested += payout / div.nav;
        if (div.date < date) openingShares += payout / div.nav;
      }
    }
  }
  return {
    openingShares,
    openingCost: opening.cost,
    dividendPerShare,
    currentShares: holding.share + reinvested,
    dividendCash
  };
}

/** 有前净值时计入除息日分红。仅有公布涨跌幅时，该涨幅已经包含分红。 */
export function getNavEarnings(
  nav: number,
  previousNav: number | null,
  rate: number | string | null | undefined,
  snapshot: ReturnType<typeof getHoldingSnapshot>
): number | null {
  if (!(snapshot.openingShares > 0) || !Number.isFinite(nav) || nav <= 0) return null;
  const adjustedNav = nav + snapshot.dividendPerShare;
  if (!Number.isFinite(previousNav) || !(previousNav > 0)) {
    const percent = Number(rate);
    if (rate == null || !String(rate).trim() || !Number.isFinite(percent) || percent <= -100) return null;
    previousNav = adjustedNav / (1 + percent / 100);
  }
  const earnings = (adjustedNav - previousNav) * snapshot.openingShares;
  return Number.isFinite(earnings) ? earnings : null;
}
