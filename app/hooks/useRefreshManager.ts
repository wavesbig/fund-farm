'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import type { MutableRefObject, RefObject } from 'react';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { isArray, isNumber, isPlainObject, isString } from 'lodash';

import { useStorageStore, storageStore } from '../stores';
import { recordValuation, setValuationSeries as persistValuationSeries } from '../lib/valuationTimeseries';
import { DAILY_EARNINGS_SCOPE_ALL } from '@/app/constants';
import { asyncPool } from '../lib/asyncHelper';
import { fetchFundData, fetchNetValueRangeFromTrend, fetchFundDividends, fetchFundConfirmDays } from '../api/fund';
import { TZ } from '../lib/fundHelpers';
import { getPrevTradingDay } from '../lib/tradingCalendar';
import { getHoldingSnapshot, getNavEarnings } from '../lib/holdingEarnings';
import type { DailyEarningsItem } from '../lib/dailyEarnings';
import { getQueryClient } from '../lib/get-query-client';

dayjs.extend(utc);
dayjs.extend(timezone);

const getAddBaseSnapshotFromFund = (fund: any) => {
  const dwjz = Number(fund?.dwjz);
  if (Number.isFinite(dwjz) && dwjz > 0) {
    return { nav: dwjz, date: fund?.jzrq || null };
  }
  const gsz = Number(fund?.gsz);
  if (Number.isFinite(gsz) && gsz > 0) {
    return { nav: gsz, date: fund?.gztime || fund?.time || null };
  }
  return { nav: null, date: null };
};

export interface UseRefreshManagerDeps {
  scheduleDcaTrades?: () => Promise<void> | void;
  processPendingQueue?: () => Promise<void> | void;
  deviceConflictModalOpenRef?: RefObject<boolean | null> | MutableRefObject<boolean>;
}

export interface UseRefreshManagerReturn {
  refreshing: boolean;
  manualRefresh: () => Promise<void>;
  refreshAll: (codes: string[]) => Promise<void>;
}

/**
 * 刷新管理 Hook：负责定时刷新、手动刷新、每日收益计算、估值时序记录
 *
 * @param {object} deps
 * @param {Function} [deps.scheduleDcaTrades] - 生成定投待处理交易
 * @param {Function} [deps.processPendingQueue] - 执行积压的待处理交易
 * @param {React.RefObject} [deps.deviceConflictModalOpenRef] - 设备冲突弹窗是否打开
 */
export function useRefreshManager({
  scheduleDcaTrades,
  processPendingQueue,
  deviceConflictModalOpenRef = { current: false }
}: UseRefreshManagerDeps): UseRefreshManagerReturn {
  const [refreshing, setRefreshing] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const refreshingRef = useRef<boolean>(false);
  const refreshCodesRef = useRef<string[]>([]);

  const scheduleDcaTradesRef = useRef(scheduleDcaTrades);
  const processPendingQueueRef = useRef(processPendingQueue);

  useEffect(() => {
    scheduleDcaTradesRef.current = scheduleDcaTrades;
    processPendingQueueRef.current = processPendingQueue;
  }, [scheduleDcaTrades, processPendingQueue]);

  // 同步 funds → refreshCodesRef
  const funds = useStorageStore((s) => s.funds);
  useEffect(() => {
    refreshCodesRef.current = Array.from(new Set((isArray(funds) ? funds : []).map((f) => f.code))).filter(
      (c): c is string => Boolean(c)
    );
  }, [funds]);

  const refreshAll = useCallback(
    async (codes: string[]) => {
      const store = useStorageStore.getState();

      // 如果弹窗拦截同步中，则不允许执行数据刷新，但保持心跳循环
      if (deviceConflictModalOpenRef?.current) {
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          const nextCodes = refreshCodesRef.current || [];
          if (nextCodes.length) refreshAll(nextCodes);
        }, store.refreshMs);
        return;
      }

      // 重入锁检查
      if (refreshingRef.current) return;
      refreshingRef.current = true;
      setRefreshing(true);

      const uniqueCodes = Array.from(new Set(codes));

      const fundCodeStillInStorage = (code: string) => {
        if (!code) return false;
        try {
          const currentFunds = storageStore.getItem('funds', []) as any[];
          return currentFunds.some((f) => f.code === code);
        } catch {
          return false;
        }
      };

      const getStoredFundSnapshot = (code: string) => {
        if (!code) return null;
        try {
          const currentFunds = storageStore.getItem('funds', []) as any[];
          return currentFunds.find((f) => f.code === code) || null;
        } catch {
          return null;
        }
      };

      try {
        const updated: any[] = [];
        const dailyChanges: Record<string, Record<string, DailyEarningsItem[]>> = {};

        const isValidDateStr = (s: unknown): s is string => isString(s) && /^\d{4}-\d{2}-\d{2}$/.test(s);
        const subDays = (dateStr: string, days: number) =>
          dayjs.tz(dateStr, TZ).subtract(days, 'day').format('YYYY-MM-DD');
        const refreshDateStr = dayjs().tz(TZ).format('YYYY-MM-DD');

        const findPrevTradingNav = async (
          code: string,
          dateStr: string,
          navCache: Map<string, number>,
          u: any
        ): Promise<number | null> => {
          if (u && isValidDateStr(u.jzrq) && u.jzrq === dateStr) {
            const lastNav = u?.lastNav != null && u.lastNav !== '' ? Number(u.lastNav) : null;
            if (lastNav != null && Number.isFinite(lastNav) && lastNav > 0) return lastNav;
          }
          if (navCache && navCache.size) {
            let bestD = '';
            let bestNav: number | null = null;
            for (const d of navCache.keys()) {
              if (!isValidDateStr(d) || d >= dateStr) continue;
              const v = navCache.get(d);
              if (!v || !Number.isFinite(v) || v <= 0) continue;
              if (!bestD || d > bestD) {
                bestD = d;
                bestNav = v;
              }
            }
            if (bestNav != null) return bestNav;
          }
          const end = subDays(dateStr, 1);
          const start = subDays(dateStr, 120);
          const rows = await fetchNetValueRangeFromTrend(code, start, end);
          for (const r of rows) {
            if (navCache) navCache.set(r.date, r.nav);
          }
          for (let i = rows.length - 1; i >= 0; i--) {
            if (rows[i].date < dateStr) {
              const v = rows[i].nav;
              if (Number.isFinite(v) && v > 0) return v;
            }
          }
          return null;
        };

        const currentValuationSeries = useStorageStore.getState().valuationSeries;
        const nextValuationSeries = { ...currentValuationSeries };
        let valuationChanged = false;

        const currentFundDividends = useStorageStore.getState().fundDividends || {};
        const nextFundDividends: typeof currentFundDividends = {};

        try {
          const currentFunds = useStorageStore.getState().funds || [];
          const hasAutoSource = currentFunds.some((f) => f.autoSource);
          if (hasAutoSource) {
            useStorageStore
              .getState()
              .setFunds((prev) => prev.map((f) => (f.autoSource ? { ...f, autoSource: false } : f)));
          }
        } catch (e) {
          console.error('检查自动数据源失败', e);
        }

        await asyncPool(3, uniqueCodes, async (c) => {
          if (!fundCodeStillInStorage(c)) return;
          let data: any = null;
          try {
            data = await fetchFundData(c);
          } catch (e) {
            console.error(`刷新基金 ${c} 失败`, e);
            if (fundCodeStillInStorage(c)) {
              try {
                const arr = storageStore.getItem('funds', []) as any[];
                data = arr.find((f) => f.code === c);
              } catch {}
            }
          }

          if (!data || !fundCodeStillInStorage(c)) return;

          const oldData = getStoredFundSnapshot(c);
          const hasValidGsz = (row: any) => row?.gsz != null && row?.gsz !== '' && Number.isFinite(Number(row?.gsz));
          if (oldData && !hasValidGsz(data) && hasValidGsz(oldData)) {
            data.gsz = oldData.gsz;
            data.gszzl = oldData.gszzl;
            data.gztime = oldData.gztime;
            if (oldData.valuationSource) data.valuationSource = oldData.valuationSource;
            data.noValuation = oldData.noValuation ?? true;
          }

          const currentNavDate = isValidDateStr(data.jzrq) ? data.jzrq : null;
          const previousNavDate = isValidDateStr(oldData?.jzrq) ? oldData.jzrq : null;
          if (currentNavDate && previousNavDate && currentNavDate > previousNavDate) {
            data.navUpdatedAt = refreshDateStr;
          } else if (currentNavDate && previousNavDate === currentNavDate && oldData?.navUpdatedAt === refreshDateStr) {
            data.navUpdatedAt = oldData.navUpdatedAt;
          } else if (data.navUpdatedAt !== undefined) {
            delete data.navUpdatedAt;
          }

          updated.push(data);

          // 按需获取基金确认天数（仅在 localStorage 中无缓存时请求）
          try {
            const storedForConfirm = getStoredFundSnapshot(data.code);
            if (storedForConfirm?.confirmDays == null) {
              const days = await fetchFundConfirmDays(data.code);
              if (days != null) data.confirmDays = days;
            }
          } catch {
            // 获取确认天数失败不影响主流程
          }

          // 估值时序记录
          const storedFund = getStoredFundSnapshot(data.code);
          const fundDs = data.dataSource || storedFund?.dataSource || 1;
          if (data.code != null && !data.noValuation && Number.isFinite(Number(data.gsz))) {
            if (data.fundValuationTimeseries && isPlainObject(data.fundValuationTimeseries)) {
              for (const [tsCode, tsList] of Object.entries(data.fundValuationTimeseries)) {
                if (isArray(tsList) && tsList.length > 0) {
                  persistValuationSeries(tsCode, fundDs, tsList as any[]);
                  nextValuationSeries[tsCode] = tsList as any[];
                  valuationChanged = true;
                }
              }
            } else {
              const recorded = recordValuation(data.code, { gsz: data.gsz, gztime: data.gztime }, fundDs);
              if (recorded) {
                nextValuationSeries[data.code] = recorded;
                valuationChanged = true;
              }
            }
          }

          // 收益补齐逻辑
          try {
            const currentStore = useStorageStore.getState();
            const targetScopes: string[] = [];
            if (
              currentStore.holdings[data.code] &&
              isNumber(currentStore.holdings[data.code].share) &&
              (currentStore.holdings[data.code].share ?? 0) > 0
            ) {
              targetScopes.push(DAILY_EARNINGS_SCOPE_ALL);
            }
            Object.keys(currentStore.groupHoldings || {}).forEach((gid) => {
              if (
                currentStore.groupHoldings[gid]?.[data.code] &&
                isNumber(currentStore.groupHoldings[gid][data.code].share) &&
                (currentStore.groupHoldings[gid][data.code].share ?? 0) > 0
              ) {
                targetScopes.push(gid);
              }
            });

            if (targetScopes.length === 0) return;

            // ----- 获取并缓存分红数据 -----
            let earliestDate: string | null = null;
            if (currentStore.holdings[data.code]?.firstPurchaseDate) {
              earliestDate = currentStore.holdings[data.code].firstPurchaseDate;
            }
            Object.values(currentStore.groupHoldings || {}).forEach((g) => {
              if (g[data.code]?.firstPurchaseDate) {
                if (!earliestDate || g[data.code].firstPurchaseDate < earliestDate)
                  earliestDate = g[data.code].firstPurchaseDate;
              }
            });
            const txs = currentStore.transactions[data.code] || [];
            for (const tx of txs) {
              if (tx.type === 'buy' && isValidDateStr(tx.date)) {
                if (!earliestDate || tx.date < earliestDate) earliestDate = tx.date;
              }
            }

            if (earliestDate) {
              const cached = currentFundDividends[data.code];
              const todayStr = dayjs().tz(TZ).format('YYYY-MM-DD');
              if (!cached || cached.lastFetchDate !== todayStr) {
                try {
                  const divs = await fetchFundDividends(data.code, earliestDate);
                  // 历史接口失败时也返回空列表，保留已经取得的分红记录供本次计算。
                  if (divs.length || !cached?.list?.length) {
                    nextFundDividends[data.code] = { lastFetchDate: todayStr, list: divs };
                  }
                } catch (e) {
                  console.error(`拉取 ${data.code} 历史分红失败`, e);
                }
              }
            }
            // ----- 分红数据获取完毕 -----

            const latestNavDate = data.jzrq;
            if (!isValidDateStr(latestNavDate)) return;

            const navCache = new Map<string, number>();
            const latestNav = Number(data.dwjz);
            const previousDate = getPrevTradingDay(dayjs.tz(latestNavDate, TZ).subtract(1, 'day'))?.format(
              'YYYY-MM-DD'
            );
            const dividends = nextFundDividends[data.code]?.list ?? currentFundDividends[data.code]?.list;
            for (const scope of targetScopes) {
              const groupId = scope === DAILY_EARNINGS_SCOPE_ALL ? null : scope;
              const holding = groupId
                ? currentStore.groupHoldings[groupId][data.code]
                : currentStore.holdings[data.code];
              const history = currentStore.fundDailyEarnings[scope]?.[data.code];
              const existing: DailyEarningsItem[] = isArray(history) ? history : [];
              const last = existing.at(-1);
              if (last?.date > latestNavDate || holding.firstPurchaseDate >= latestNavDate) continue;

              // 首次有明确建仓日时从建仓日开始补齐，之后只请求未记录的净值区间。
              const start = last?.date || holding.firstPurchaseDate;
              const needsHistory = isValidDateStr(start) && start < previousDate;
              const rows = needsHistory ? await fetchNetValueRangeFromTrend(data.code, start, latestNavDate) : [];
              // 请求失败时保留补齐起点，避免单独写入最新净值后永久跳过缺失区间。
              if (needsHistory && !rows.length) continue;
              for (const row of rows) navCache.set(row.date, row.nav);
              if (rows.at(-1)?.date !== latestNavDate) {
                rows.push({ date: latestNavDate, nav: latestNav, growth: 0 });
              }
              const additions: DailyEarningsItem[] = [];
              for (const [index, row] of rows.entries()) {
                const latest = row.date === latestNavDate;
                if (!latest && row.date <= start) continue;
                const snapshot = getHoldingSnapshot(holding, txs, dividends, groupId, row.date);
                if (snapshot.openingShares <= 0) continue;
                const nav = latest && latestNav > 0 ? latestNav : row.nav;
                const previous = latest && Number(data.lastNav) > 0 ? Number(data.lastNav) : rows[index - 1]?.nav;
                let earnings = getNavEarnings(nav, previous, latest ? data.zzl : null, snapshot);
                if (earnings == null) {
                  const prevNav = await findPrevTradingNav(data.code, row.date, navCache, data);
                  earnings = getNavEarnings(nav, prevNav, null, snapshot);
                }
                if (earnings == null) break;

                // 已保存的成本快照不能随之后的申赎变动。
                const saved = last?.date === row.date ? last : null;
                const baseCostAmount =
                  Number(saved?.baseCostAmount) > 0 ? Number(saved.baseCostAmount) : snapshot.openingCost;
                const rate = baseCostAmount > 0 ? (earnings / baseCostAmount) * 100 : (saved?.rate ?? null);
                if (
                  saved &&
                  saved.earnings === earnings &&
                  saved.rate === rate &&
                  saved.baseCostAmount === baseCostAmount
                )
                  continue;
                additions.push({ date: row.date, earnings, rate, baseCostAmount });
              }
              if (!additions.length) continue;
              const prior = last?.date === latestNavDate ? existing.slice(0, -1) : existing;
              dailyChanges[scope] ??= {};
              dailyChanges[scope][data.code] = [...prior, ...additions];
            }
          } catch (e) {
            console.warn(`记录 ${data.code} 每日收益失败`, e);
          }
        });

        // UI 与存储同步
        if (updated.length > 0) {
          useStorageStore.getState().setFunds((prev) => {
            const updatedMap = new Map(updated.map((x) => [x.code, x]));
            let changed = false;
            const next = prev.map((f) => {
              const u = updatedMap.get(f.code);
              if (!u) return f;
              changed = true;
              const merged = { ...u };
              if (f.addedAt != null) merged.addedAt = f.addedAt;
              if (f.addBaseNav != null) merged.addBaseNav = f.addBaseNav;
              if (f.addBaseDate != null) merged.addBaseDate = f.addBaseDate;
              if (f.dataSource != null) merged.dataSource = f.dataSource;
              if (f.autoSource != null) merged.autoSource = f.autoSource;
              if (f.showImageChart !== undefined) merged.showImageChart = f.showImageChart;
              if (f.confirmDays != null) merged.confirmDays = f.confirmDays;
              if (merged.addedAt == null || merged.addBaseNav == null || merged.addBaseDate == null) {
                const snap = getAddBaseSnapshotFromFund(merged);
                if (merged.addedAt == null) merged.addedAt = Date.now();
                if (merged.addBaseNav == null && snap.nav != null) merged.addBaseNav = snap.nav;
                if (merged.addBaseDate == null && snap.date) merged.addBaseDate = snap.date;
              }
              return merged;
            });
            return changed ? next : prev;
          });
          if (valuationChanged) {
            useStorageStore.getState().setValuationSeries((prev) => {
              const next = { ...prev };
              Object.entries(nextValuationSeries).forEach(([code, list]) => {
                next[code] = list;
              });
              return next;
            });
          }
        }

        if (Object.keys(dailyChanges).length) {
          const current = useStorageStore.getState();
          current.setFundDailyEarnings((prev) => {
            const next = { ...prev };
            for (const [scope, bucket] of Object.entries(dailyChanges)) {
              const holdings = scope === DAILY_EARNINGS_SCOPE_ALL ? current.holdings : current.groupHoldings[scope];
              const originalHoldings = scope === DAILY_EARNINGS_SCOPE_ALL ? store.holdings : store.groupHoldings[scope];
              const updated = { ...prev[scope] };
              for (const [code, rows] of Object.entries(bucket)) {
                // 刷新过程中被移除、迁移或手动修改的记录交给下一轮处理。
                if (
                  holdings?.[code] &&
                  holdings[code] === originalHoldings?.[code] &&
                  current.transactions[code] === store.transactions[code] &&
                  prev[scope]?.[code] === store.fundDailyEarnings[scope]?.[code]
                )
                  updated[code] = rows;
              }
              if (holdings) next[scope] = updated;
            }
            return next;
          });
        }

        if (Object.keys(nextFundDividends).length) {
          useStorageStore.getState().setFundDividends((prev) => {
            const next = { ...prev };
            for (const [code, entry] of Object.entries(nextFundDividends)) {
              if (prev[code] === currentFundDividends[code] && fundCodeStillInStorage(code)) next[code] = entry;
            }
            return next;
          });
        }
      } catch (e) {
        console.error('刷新过程出错', e);
      } finally {
        const currentRefreshMs = useStorageStore.getState().refreshMs;
        refreshingRef.current = false;
        setRefreshing(false);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          const codes = refreshCodesRef.current || [];
          if (codes.length) refreshAll(codes);
        }, currentRefreshMs);

        try {
          if (scheduleDcaTradesRef.current) await scheduleDcaTradesRef.current();
        } catch (e) {
          console.warn('生成定投待处理交易出错', e);
        }

        try {
          if (processPendingQueueRef.current) await processPendingQueueRef.current();
        } catch (e) {
          console.warn('待交易处理出错', e);
        }

        try {
          const qc = getQueryClient();
          qc.refetchQueries({ queryKey: ['hotSectors'], type: 'active', stale: true });
          qc.refetchQueries({ queryKey: ['valuationRanking'], type: 'active', stale: true });
        } catch (e) {
          console.warn('刷新行情数据出错', e);
        }
      }
    },
    [deviceConflictModalOpenRef]
  );

  const manualRefresh = useCallback(async () => {
    if (refreshingRef.current) return;
    const currentFunds = useStorageStore.getState().funds;
    const codes = Array.from(new Set((isArray(currentFunds) ? currentFunds : []).map((f) => f.code)));
    if (!codes.length) return;
    await refreshAll(codes);
  }, [refreshAll]);

  // 定时刷新 effect
  const refreshMs = useStorageStore((s) => s.refreshMs);
  useEffect(() => {
    const tick = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        const codes = refreshCodesRef.current || [];
        if (codes.length) {
          refreshAll(codes);
        } else {
          tick();
        }
      }, refreshMs);
    };

    tick();

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [refreshMs, refreshAll]);

  return { refreshing, manualRefresh, refreshAll };
}
