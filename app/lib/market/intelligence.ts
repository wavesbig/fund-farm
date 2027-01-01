import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { isNil } from 'lodash';
import { DEFAULT_TZ } from '@/app/constants';
import { isTradingDay, loadHolidaysForYear } from '@/app/lib/tradingCalendar';
import { fetchLiveValuations } from '@/app/lib/mcp/marketData';
import {
  fetchCrossBorderFlow,
  fetchLimitPools,
  fetchMarketBreadthAndFlow,
  fetchMarketFlowDailyHistory,
  fetchMarketFlowIntraday,
  fetchRecentMarketDailyTurnoverMap,
  fetchSectorListRaw,
  type BreadthAndFlowRaw,
  type IntradayFlowRaw,
  type LimitPoolsRaw
} from './eastmoneyClient';
import { normalizeSectorName } from './noiseFilter';
import { computeMarketSentiment, computeSectorHotScore, roundNum } from './sentimentModel';
import { findRelatedFundsForSector } from './sectorFundMatcher';
import type {
  CrossBorderFlowStats,
  DailyCapitalFlowPoint,
  HotSectorItem,
  HotSectorsResponse,
  MarketCapitalFlows,
  MarketSentimentOverview,
  SectorCategory,
  SectorDetailResponse,
  SectorPeriod,
  SectorSortKey
} from './types';

dayjs.extend(utc);
dayjs.extend(timezone);

const TRADING_CACHE_TTL_MS = 45 * 1000;
const OFF_HOURS_CACHE_TTL_MS = 15 * 60 * 1000;
const FORCE_REFRESH_COOLDOWN_MS = 10 * 1000;

interface CacheEntry<T> {
  data: T;
  fetchedAt: number;
  expiresAt: number;
}

const cacheStore = new Map<string, CacheEntry<any>>();
const inFlightStore = new Map<string, Promise<any>>();

export interface SessionStatus {
  isTradingDay: boolean;
  isTradingSession: boolean;
  sessionLabel: string;
  elapsedTradingMinutes: number | null;
}

export async function getMarketSessionStatus(): Promise<SessionStatus> {
  const now = dayjs().tz(DEFAULT_TZ);
  await loadHolidaysForYear(now.year()).catch(() => {});
  const tradingDay = isTradingDay(now);
  const minutesOfDay = now.hour() * 60 + now.minute();

  if (!tradingDay) {
    return {
      isTradingDay: false,
      isTradingSession: false,
      sessionLabel: '休市',
      elapsedTradingMinutes: null
    };
  }

  // 09:25 ~ 11:30（上午交易时段 120 分钟）
  if (minutesOfDay >= 9 * 60 + 25 && minutesOfDay <= 11 * 60 + 32) {
    const elapsed = Math.max(0, Math.min(120, minutesOfDay - (9 * 60 + 30)));
    return {
      isTradingDay: true,
      isTradingSession: true,
      sessionLabel: '盘中交易',
      elapsedTradingMinutes: elapsed
    };
  }

  // 11:33 ~ 12:57 午间休市
  if (minutesOfDay > 11 * 60 + 32 && minutesOfDay < 12 * 60 + 58) {
    return {
      isTradingDay: true,
      isTradingSession: false,
      sessionLabel: '午间休市',
      elapsedTradingMinutes: 120
    };
  }

  // 12:58 ~ 15:05（下午交易时段 120~240 分钟）
  if (minutesOfDay >= 12 * 60 + 58 && minutesOfDay <= 15 * 60 + 5) {
    const elapsed = 120 + Math.max(0, Math.min(120, minutesOfDay - 13 * 60));
    return {
      isTradingDay: true,
      isTradingSession: true,
      sessionLabel: '盘中交易',
      elapsedTradingMinutes: elapsed
    };
  }

  if (minutesOfDay < 9 * 60 + 25) {
    return {
      isTradingDay: true,
      isTradingSession: false,
      sessionLabel: '盘前',
      elapsedTradingMinutes: null
    };
  }

  return {
    isTradingDay: true,
    isTradingSession: false,
    sessionLabel: '已收盘',
    elapsedTradingMinutes: 240
  };
}

async function getOrFetchCached<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: { forceRefresh?: boolean; isTradingSession?: boolean } = {}
): Promise<T> {
  const now = Date.now();
  const cached = cacheStore.get(key) as CacheEntry<T> | undefined;

  if (cached) {
    if (options.forceRefresh) {
      if (now - cached.fetchedAt < FORCE_REFRESH_COOLDOWN_MS) {
        return cached.data;
      }
    } else if (now < cached.expiresAt) {
      return cached.data;
    }
  }

  const existingFlight = inFlightStore.get(key) as Promise<T> | undefined;
  if (existingFlight) {
    return existingFlight;
  }

  const ttl = options.isTradingSession ? TRADING_CACHE_TTL_MS : OFF_HOURS_CACHE_TTL_MS;
  const flight = fetcher()
    .then((data) => {
      const finishedAt = Date.now();
      cacheStore.set(key, {
        data,
        fetchedAt: finishedAt,
        expiresAt: finishedAt + ttl
      });
      return data;
    })
    .catch((err) => {
      // Stale-If-Error：上游瞬时抖动时优先返回最近一次有效缓存，避免整页 500
      if (cached) {
        return cached.data;
      }
      throw err;
    })
    .finally(() => {
      inFlightStore.delete(key);
    });

  inFlightStore.set(key, flight);
  return flight;
}

interface CoreMarketBundle {
  asOf: string;
  tradeDate: string;
  session: SessionStatus;
  breadthFlow: BreadthAndFlowRaw | null;
  intradayFlow: IntradayFlowRaw | null;
  dailyHistory: DailyCapitalFlowPoint[];
  limitPools: LimitPoolsRaw | null;
  crossBorder: CrossBorderFlowStats | null;
  avgTurnover5d: number | null;
  degradedSources: string[];
}

async function fetchCoreMarketBundle(forceRefresh = false): Promise<CoreMarketBundle> {
  const session = await getMarketSessionStatus();

  return getOrFetchCached(
    'core_market_bundle',
    async () => {
      const degradedSources: string[] = [];

      // 第一波并行：广度与资金分层、分时资金（用于动态拿最近交易日）、日线资金流、沪深港通
      const [breadthRes, intradayRes, dailyRes, crossRes] = await Promise.allSettled([
        fetchMarketBreadthAndFlow(),
        fetchMarketFlowIntraday(),
        fetchMarketFlowDailyHistory(20),
        fetchCrossBorderFlow()
      ]);

      const breadthFlow = breadthRes.status === 'fulfilled' ? breadthRes.value : null;
      if (breadthRes.status === 'rejected') degradedSources.push('market_breadth');

      const intradayFlow = intradayRes.status === 'fulfilled' ? intradayRes.value : null;
      if (intradayRes.status === 'rejected') degradedSources.push('intraday_flow');

      const dailyHistory = dailyRes.status === 'fulfilled' ? dailyRes.value : [];
      if (dailyRes.status === 'rejected') degradedSources.push('daily_flow_history');

      let crossBorder = crossRes.status === 'fulfilled' ? crossRes.value : null;
      if (crossRes.status === 'rejected') degradedSources.push('cross_border');

      // 推导最新有效交易日（优先分时流 -> 日线最后一条 -> 当日日期）
      const fallbackToday = dayjs().tz(DEFAULT_TZ).format('YYYY-MM-DD');
      const tradeDate =
        intradayFlow?.tradeDate ||
        (dailyHistory.length > 0 ? dailyHistory[dailyHistory.length - 1].date : null) ||
        crossBorder?.date ||
        fallbackToday;

      // 补充北向成交占全市场比例
      if (crossBorder && !isNil(crossBorder.northboundTurnover) && breadthFlow?.turnover.totalAmount) {
        crossBorder = {
          ...crossBorder,
          northboundShareOfMarket: roundNum(
            (crossBorder.northboundTurnover / breadthFlow.turnover.totalAmount) * 100,
            2
          )
        };
      }

      // 第二波并行：涨跌停/炸板池（依赖 tradeDate） + 近 25 日沪深成交额（算 5 日均量 + 修正历史主力净占比分母）
      const [limitRes, turnoverMapRes] = await Promise.allSettled([
        fetchLimitPools(tradeDate),
        fetchRecentMarketDailyTurnoverMap(25)
      ]);

      const limitPools = limitRes.status === 'fulfilled' ? limitRes.value : null;
      if (limitRes.status === 'rejected') degradedSources.push('limit_pools');

      const turnoverMap = turnoverMapRes.status === 'fulfilled' ? turnoverMapRes.value : null;
      if (turnoverMapRes.status === 'rejected') degradedSources.push('turnover_5d_avg');

      // 计算近 5 个历史交易日均量（不含 tradeDate 当日）
      let avgTurnover5d: number | null = null;
      if (turnoverMap && turnoverMap.size > 0) {
        const prevDates = Array.from(turnoverMap.keys())
          .filter((d) => d < tradeDate)
          .sort()
          .slice(-5);
        if (prevDates.length > 0) {
          avgTurnover5d = prevDates.reduce((acc, d) => acc + (turnoverMap.get(d) || 0), 0) / prevDates.length;
        }
      }

      // 用沪深真实总成交额修正历史日线 mainRatio（东财 daykline 原 f57 仅除了上证单市成交额导致虚高约 2 倍）
      const normalizedDailyHistory: DailyCapitalFlowPoint[] = dailyHistory.map((item) => {
        const dayTurn = turnoverMap?.get(item.date);
        if (dayTurn && dayTurn > 0) {
          return { ...item, mainRatio: roundNum((item.mainNet / dayTurn) * 100, 2) };
        }
        return item;
      });

      // 若盘中 daykline 尚未落盘当日条目，用当日实时沪深资金结构补齐末尾；若已存在则对齐最新实时值
      if (breadthFlow?.todayStructure) {
        const ts = breadthFlow.todayStructure;
        const lastIdx = normalizedDailyHistory.findIndex((d) => d.date === tradeDate);
        const livePoint: DailyCapitalFlowPoint = {
          date: tradeDate,
          mainNet: ts.mainNetInflow,
          mainRatio: ts.mainNetRatio,
          superLargeNet: ts.superLargeNetInflow,
          largeNet: ts.largeNetInflow,
          mediumNet: ts.mediumNetInflow,
          smallNet: ts.smallNetInflow,
          shClose: lastIdx >= 0 ? normalizedDailyHistory[lastIdx].shClose : null,
          shChangePct: lastIdx >= 0 ? normalizedDailyHistory[lastIdx].shChangePct : null
        };
        if (lastIdx >= 0) {
          normalizedDailyHistory[lastIdx] = livePoint;
        } else if (
          normalizedDailyHistory.length === 0 ||
          tradeDate > normalizedDailyHistory[normalizedDailyHistory.length - 1].date
        ) {
          normalizedDailyHistory.push(livePoint);
        }
      }

      return {
        asOf: dayjs().tz(DEFAULT_TZ).format('YYYY-MM-DD HH:mm:ss'),
        tradeDate,
        session,
        breadthFlow,
        intradayFlow,
        dailyHistory: normalizedDailyHistory,
        limitPools,
        crossBorder,
        avgTurnover5d,
        degradedSources
      };
    },
    { forceRefresh, isTradingSession: session.isTradingSession }
  );
}

/**
 * 获取市场情绪与大盘广度总览
 */
export async function getMarketOverview(options: { forceRefresh?: boolean } = {}): Promise<MarketSentimentOverview> {
  const bundle = await fetchCoreMarketBundle(options.forceRefresh);
  const { breadthFlow, limitPools, avgTurnover5d, session, tradeDate, asOf, degradedSources } = bundle;

  const breadth = breadthFlow?.breadth ?? {
    upCount: 0,
    downCount: 0,
    flatCount: 0,
    totalCount: 0,
    upRatio: 50
  };

  const shAmount = breadthFlow?.turnover.shAmount ?? 0;
  const szAmount = breadthFlow?.turnover.szAmount ?? 0;
  const bjAmount = breadthFlow?.turnover.bjAmount ?? 0;
  const totalAmount = breadthFlow?.turnover.totalAmount ?? 0;

  // 盘中按交易分钟数折算预估全天成交额（开盘满15分钟后才做线性外推）
  let estimatedFullDayAmount: number | null = null;
  if (
    session.isTradingSession &&
    !isNil(session.elapsedTradingMinutes) &&
    session.elapsedTradingMinutes >= 15 &&
    session.elapsedTradingMinutes < 240 &&
    totalAmount > 0
  ) {
    estimatedFullDayAmount = Math.round((totalAmount * 240) / session.elapsedTradingMinutes);
  }

  // 与5日均量对比（沪+深口径一致）
  const shSzCurrent = shAmount + szAmount;
  const shSzCompare =
    estimatedFullDayAmount && totalAmount > 0 ? (shSzCurrent / totalAmount) * estimatedFullDayAmount : shSzCurrent;
  const vsAvg5dRatio =
    !isNil(avgTurnover5d) && avgTurnover5d > 0 && shSzCompare > 0
      ? roundNum(((shSzCompare - avgTurnover5d) / avgTurnover5d) * 100, 1)
      : null;

  const sentiment = computeMarketSentiment({
    breadth: breadth.totalCount > 0 ? breadth : null,
    limitStats: limitPools?.stats ?? null,
    mainNetRatio: breadthFlow?.todayStructure.mainNetRatio ?? null,
    vsAvg5dTurnoverRatio: vsAvg5dRatio,
    coreIndicesAvgPct: breadthFlow?.coreIndicesAvgPct ?? null
  });

  return {
    asOf,
    tradeDate,
    isTradingSession: session.isTradingSession,
    sessionLabel: session.sessionLabel,
    score: sentiment.score,
    level: sentiment.level,
    label: sentiment.label,
    summary: sentiment.summary,
    breakdown: sentiment.breakdown,
    breadth,
    limitStats: limitPools?.stats ?? null,
    turnover: {
      totalAmount,
      shAmount,
      szAmount,
      bjAmount,
      estimatedFullDayAmount,
      vsAvg5dRatio
    },
    styleComparison: breadthFlow?.styleComparison ?? {
      largeCapAvgPct: null,
      growthAvgPct: null,
      leader: 'balanced'
    },
    mainNetInflow: breadthFlow?.todayStructure.mainNetInflow ?? null,
    mainNetRatio: breadthFlow?.todayStructure.mainNetRatio ?? null,
    degradedSources
  };
}

function getSectorSortValue(item: HotSectorItem, period: SectorPeriod, sort: SectorSortKey): number {
  if (sort === 'hot') return item.hotScore;
  if (sort === 'change_pct') {
    const val = period === '5d' ? item.changePct5d : period === '10d' ? item.changePct10d : item.changePct1d;
    return val ?? -999999;
  }
  if (sort === 'net_inflow') {
    const val =
      period === '5d' ? item.mainNetInflow5d : period === '10d' ? item.mainNetInflow10d : item.mainNetInflow1d;
    return val ?? -1e18;
  }
  const val = period === '5d' ? item.mainNetRatio5d : period === '10d' ? item.mainNetRatio10d : item.mainNetRatio1d;
  return val ?? -999999;
}

/**
 * 获取多周期热点板块列表
 */
export async function getHotSectors(
  options: {
    type?: SectorCategory;
    period?: SectorPeriod;
    sort?: SectorSortKey;
    order?: 'desc' | 'asc';
    filterNoise?: boolean;
    limit?: number;
    forceRefresh?: boolean;
  } = {}
): Promise<HotSectorsResponse> {
  const type: SectorCategory = options.type || 'industry_l1';
  const period: SectorPeriod = options.period || '1d';
  const sort: SectorSortKey = options.sort || 'hot';
  const order: 'desc' | 'asc' = options.order || 'desc';
  const filterNoise = options.filterNoise !== false;
  const limit = Math.max(1, Math.min(600, options.limit ?? 30));

  const session = await getMarketSessionStatus();
  const sortKeyPart = type === 'industry_l1' ? 'all' : `${period}:${sort}:${order}`;
  const cacheKey = `sectors_raw:${type}:${filterNoise ? '1' : '0'}:${sortKeyPart}`;

  const [bundle, sectorFetchResult] = await Promise.all([
    fetchCoreMarketBundle(options.forceRefresh),
    getOrFetchCached(cacheKey, () => fetchSectorListRaw(type, { filterNoise, period, sort, order }), {
      forceRefresh: options.forceRefresh,
      isTradingSession: session.isTradingSession
    })
  ]);

  const rawSectors = sectorFetchResult.items;
  const degradedSources = sectorFetchResult.fallbackSource
    ? Array.from(new Set([...bundle.degradedSources, sectorFetchResult.fallbackSource]))
    : bundle.degradedSources;

  const limitUpMap = bundle.limitPools?.limitUpCountBySector ?? {};

  const enriched: HotSectorItem[] = rawSectors.map((row) => {
    const normalized = normalizeSectorName(row.name);
    let limitUpCount = limitUpMap[normalized] || limitUpMap[row.name] || 0;
    if (limitUpCount === 0 && normalized.length >= 3) {
      // 适配涨停池 hybk 被截断为 4 字的情况（如“计算机设”前缀匹配“计算机设备”），仅做前缀匹配避免“能源”误匹配“新能源”
      for (const [k, cnt] of Object.entries(limitUpMap)) {
        if (k.length >= 3 && (normalized.startsWith(k) || k.startsWith(normalized))) {
          limitUpCount += cnt;
        }
      }
    }

    const base: HotSectorItem = {
      ...row,
      limitUpCount,
      hotScore: 50
    };
    base.hotScore = computeSectorHotScore(base, period);
    return base;
  });

  enriched.sort((a, b) => {
    const va = getSectorSortValue(a, period, sort);
    const vb = getSectorSortValue(b, period, sort);
    return order === 'asc' ? va - vb : vb - va;
  });

  return {
    asOf: bundle.asOf,
    tradeDate: bundle.tradeDate,
    type,
    period,
    sort,
    order,
    filterNoise,
    total: enriched.length,
    items: enriched.slice(0, limit),
    degradedSources
  };
}

/**
 * 获取资金走向全景（五档分层 + 分时 + 历史日线 + 南北向 + 行业主力攻防）
 */
export async function getMarketFlows(
  options: {
    days?: number;
    sectorPeriod?: SectorPeriod;
    forceRefresh?: boolean;
  } = {}
): Promise<MarketCapitalFlows> {
  const days = Math.max(5, Math.min(20, options.days ?? 10));
  const sectorPeriod: SectorPeriod = options.sectorPeriod || '1d';

  const [bundle, sectorsRes] = await Promise.all([
    fetchCoreMarketBundle(options.forceRefresh),
    getHotSectors({
      type: 'industry_l1',
      period: sectorPeriod,
      sort: 'net_inflow',
      order: 'desc',
      limit: 50,
      forceRefresh: options.forceRefresh
    }).catch(() => null)
  ]);

  const history = bundle.dailyHistory.slice(-days);

  // 计算连续净流入/净流出天数
  let consecutiveMainFlowDays = 0;
  for (let i = bundle.dailyHistory.length - 1; i >= 0; i--) {
    const val = bundle.dailyHistory[i].mainNet;
    if (val === 0) break;
    if (consecutiveMainFlowDays === 0) {
      consecutiveMainFlowDays = val > 0 ? 1 : -1;
    } else if (consecutiveMainFlowDays > 0 && val > 0) {
      consecutiveMainFlowDays += 1;
    } else if (consecutiveMainFlowDays < 0 && val < 0) {
      consecutiveMainFlowDays -= 1;
    } else {
      break;
    }
  }

  const last5 = bundle.dailyHistory.slice(-5);
  const last10 = bundle.dailyHistory.slice(-10);
  const sum5dMainNet = last5.reduce((acc, item) => acc + item.mainNet, 0);
  const sum10dMainNet = last10.reduce((acc, item) => acc + item.mainNet, 0);

  const allIndustrySectors = (sectorsRes?.items ?? []).filter((item) => {
    const val =
      sectorPeriod === '5d'
        ? item.mainNetInflow5d
        : sectorPeriod === '10d'
          ? item.mainNetInflow10d
          : item.mainNetInflow1d;
    return !isNil(val);
  });
  const topInflow = allIndustrySectors.slice(0, 5);
  const topOutflow = [...allIndustrySectors].reverse().slice(0, 5);

  return {
    asOf: bundle.asOf,
    tradeDate: bundle.tradeDate,
    isTradingSession: bundle.session.isTradingSession,
    todayStructure: bundle.breadthFlow?.todayStructure ?? null,
    intradaySeries: bundle.intradayFlow?.series ?? [],
    dailyHistory: history,
    consecutiveMainFlowDays,
    sum5dMainNet,
    sum10dMainNet,
    crossBorder: bundle.crossBorder,
    sectorFlowLeaders: {
      period: sectorPeriod,
      topInflow,
      topOutflow
    },
    degradedSources: bundle.degradedSources
  };
}

/**
 * 获取单个板块的多周期详情与关联基金 / ETF 推荐列表
 */
export async function getSectorDetail(options: {
  code?: string;
  name?: string;
  type?: SectorCategory;
  limit?: number;
}): Promise<SectorDetailResponse> {
  const limit = Math.max(5, Math.min(40, options.limit ?? 20));
  const categoriesToSearch: SectorCategory[] = options.type
    ? [options.type]
    : ['industry_l1', 'industry_l2', 'concept'];

  let matchedSector: HotSectorItem | null = null;
  let asOf = dayjs().tz(DEFAULT_TZ).format('YYYY-MM-DD HH:mm:ss');
  let tradeDate = dayjs().tz(DEFAULT_TZ).format('YYYY-MM-DD');

  for (const cat of categoriesToSearch) {
    try {
      const res = await getHotSectors({
        type: cat,
        period: '1d',
        sort: 'hot',
        filterNoise: false,
        limit: 600
      });
      asOf = res.asOf;
      tradeDate = res.tradeDate;
      const found = res.items.find(
        (item) =>
          (options.code && item.code === options.code) ||
          (options.name && normalizeSectorName(item.name) === normalizeSectorName(options.name))
      );
      if (found) {
        matchedSector = found;
        break;
      }
    } catch {
      // try next category
    }
  }

  const targetName = matchedSector?.name || options.name || '';
  const { keywords, funds } = targetName ? findRelatedFundsForSector(targetName, limit) : { keywords: [], funds: [] };

  // 批量补充关联基金的实时估算涨幅与最新净值，让弹窗直接可读可对比
  const liveMap =
    funds.length > 0
      ? await fetchLiveValuations(funds.map((f) => f.code)).catch(
          () =>
            ({}) as Record<
              string,
              {
                dwjz: number | null;
                jzrq: string | null;
                gsz: number | null;
                gszzl: number | null;
                gztime: string | null;
              }
            >
        )
      : {};

  const enrichedFunds = funds.map((f) => {
    const live = liveMap[f.code];
    return {
      ...f,
      dwjz: live?.dwjz ?? null,
      jzrq: live?.jzrq ?? null,
      gsz: live?.gsz ?? null,
      gszzl: live?.gszzl ?? null,
      gztime: live?.gztime ?? null
    };
  });

  return {
    asOf,
    tradeDate,
    sector: matchedSector,
    keywords,
    relatedFunds: enrichedFunds
  };
}
