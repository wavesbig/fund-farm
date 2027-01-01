import { isArray, isNil, isNumber, isString } from 'lodash';
import { isNoiseConceptName, normalizeSectorName } from './noiseFilter';
import { buildCapitalFlowVerdict, roundNum } from './sentimentModel';
import type {
  CapitalFlowStructure,
  CrossBorderFlowStats,
  DailyCapitalFlowPoint,
  HotSectorItem,
  IntradayCapitalFlowPoint,
  LimitUpSectorBucket,
  MarketBreadthStats,
  MarketLimitStats,
  MarketStyleComparison,
  MarketTurnoverStats,
  SectorCategory
} from './types';

const EM_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Referer: 'https://quote.eastmoney.com/',
  Accept: 'application/json, text/plain, */*'
};

const REQUEST_TIMEOUT_MS = 5500;

function toNum(val: unknown): number | null {
  if (isNil(val) || val === '-' || val === '') return null;
  const n = isNumber(val) ? val : Number(val);
  return Number.isFinite(n) ? n : null;
}

async function fetchJsonWithFallback(primaryUrl: string, fallbackUrl?: string): Promise<any> {
  const urls = fallbackUrl ? [primaryUrl, fallbackUrl] : [primaryUrl];
  let lastError: unknown = null;

  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: EM_HEADERS,
        cache: 'no-store',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json = await res.json();
      if (json && (json.data !== undefined || json.rc === 0)) {
        return json;
      }
      throw new Error('Invalid JSON payload');
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Upstream request failed');
}

export interface BreadthAndFlowRaw {
  breadth: MarketBreadthStats;
  turnover: Omit<MarketTurnoverStats, 'estimatedFullDayAmount' | 'vsAvg5dRatio'>;
  todayStructure: CapitalFlowStructure;
  styleComparison: MarketStyleComparison;
  coreIndicesAvgPct: number | null;
}

/**
 * 1. 拉取沪深北及核心宽基实时快照：市场广度 + 成交额 + 五档资金分层 + 风格强弱
 */
export async function fetchMarketBreadthAndFlow(): Promise<BreadthAndFlowRaw> {
  // 1.000001 上证指数, 0.399001 深证成指, 0.399006 创业板指, 1.000688 科创50, 0.899050 北证50, 1.000300 沪深300, 1.000016 上证50
  const query =
    '/api/qt/ulist.np/get?fltt=2&secids=1.000001,0.399001,0.399006,1.000688,0.899050,1.000300,1.000016&fields=f12,f14,f2,f3,f6,f62,f184,f66,f72,f78,f84,f104,f105,f106';
  const json = await fetchJsonWithFallback(
    `https://push2.eastmoney.com${query}`,
    `https://push2delay.eastmoney.com${query}`
  );
  const diff: any[] = isArray(json?.data?.diff) ? json.data.diff : [];
  if (diff.length === 0) {
    throw new Error('Market breadth data empty');
  }

  const byCode = new Map<string, any>();
  for (const row of diff) {
    if (isString(row?.f12)) {
      byCode.set(row.f12, row);
    }
  }

  const sh = byCode.get('000001');
  const sz = byCode.get('399001');
  const bj = byCode.get('899050');
  const cyb = byCode.get('399006');
  const kc50 = byCode.get('000688');
  const hs300 = byCode.get('000300');
  const sz50 = byCode.get('000016');

  const marketNodes = [sh, sz, bj].filter(Boolean);
  let upCount = 0;
  let downCount = 0;
  let flatCount = 0;
  for (const node of marketNodes) {
    upCount += toNum(node.f104) ?? 0;
    downCount += toNum(node.f105) ?? 0;
    flatCount += toNum(node.f106) ?? 0;
  }
  const totalCount = upCount + downCount + flatCount;
  const upRatio = totalCount > 0 ? roundNum((upCount / totalCount) * 100, 1) : 50;

  const shAmount = toNum(sh?.f6) ?? 0;
  const szAmount = toNum(sz?.f6) ?? 0;
  const bjAmount = toNum(bj?.f6) ?? 0;
  const totalAmount = shAmount + szAmount + bjAmount;

  // 两市主力五档资金严格取沪+深守恒口径（与 fflow 分时/日线口径 100% 对齐，避免北证50成分股非守恒资金混入）
  const flowNodes = [sh, sz].filter(Boolean);
  let mainNetInflow = 0;
  let superLargeNetInflow = 0;
  let largeNetInflow = 0;
  let mediumNetInflow = 0;
  let smallNetInflow = 0;
  for (const node of flowNodes) {
    mainNetInflow += toNum(node.f62) ?? 0;
    superLargeNetInflow += toNum(node.f66) ?? 0;
    largeNetInflow += toNum(node.f72) ?? 0;
    mediumNetInflow += toNum(node.f78) ?? 0;
    smallNetInflow += toNum(node.f84) ?? 0;
  }
  const shSzTurnover = shAmount + szAmount;
  const mainNetRatio = shSzTurnover > 0 ? roundNum((mainNetInflow / shSzTurnover) * 100, 2) : 0;

  const verdict = buildCapitalFlowVerdict({
    mainNetInflow,
    mainNetRatio,
    superLargeNetInflow,
    smallNetInflow
  });

  // 风格对比：大盘蓝筹（沪深300、上证50）vs 成长双创（创业板指、科创50）
  const largePcts = [toNum(hs300?.f3), toNum(sz50?.f3)].filter((n): n is number => !isNil(n));
  const growthPcts = [toNum(cyb?.f3), toNum(kc50?.f3)].filter((n): n is number => !isNil(n));
  const largeCapAvgPct =
    largePcts.length > 0 ? roundNum(largePcts.reduce((a, b) => a + b, 0) / largePcts.length, 2) : null;
  const growthAvgPct =
    growthPcts.length > 0 ? roundNum(growthPcts.reduce((a, b) => a + b, 0) / growthPcts.length, 2) : null;

  let leader: 'large_cap' | 'growth' | 'balanced' = 'balanced';
  if (!isNil(largeCapAvgPct) && !isNil(growthAvgPct)) {
    const spread = growthAvgPct - largeCapAvgPct;
    if (spread >= 0.35) leader = 'growth';
    else if (spread <= -0.35) leader = 'large_cap';
  }

  const corePcts = [toNum(sh?.f3), toNum(sz?.f3), toNum(cyb?.f3), toNum(kc50?.f3)].filter(
    (n): n is number => !isNil(n)
  );
  const coreIndicesAvgPct =
    corePcts.length > 0 ? roundNum(corePcts.reduce((a, b) => a + b, 0) / corePcts.length, 2) : null;

  return {
    breadth: { upCount, downCount, flatCount, totalCount, upRatio },
    turnover: { totalAmount, shAmount, szAmount, bjAmount },
    todayStructure: {
      mainNetInflow,
      mainNetRatio,
      superLargeNetInflow,
      largeNetInflow,
      mediumNetInflow,
      smallNetInflow,
      verdict
    },
    styleComparison: { largeCapAvgPct, growthAvgPct, leader },
    coreIndicesAvgPct
  };
}

export interface IntradayFlowRaw {
  tradeDate: string | null;
  series: IntradayCapitalFlowPoint[];
}

/**
 * 2. 拉取两市分时主力资金流曲线 + 推导最新有效交易日
 */
export async function fetchMarketFlowIntraday(): Promise<IntradayFlowRaw> {
  const query =
    '/api/qt/stock/fflow/kline/get?lmt=0&klt=1&secid=1.000001&secid2=0.399001&fields1=f1,f2,f3,f7&fields2=f51,f52,f53,f54,f55,f56';
  const json = await fetchJsonWithFallback(
    `https://push2.eastmoney.com${query}`,
    `https://push2delay.eastmoney.com${query}`
  );
  const data = json?.data;
  const klines: unknown[] = isArray(data?.klines) ? data.klines : [];

  let tradeDate: string | null = null;
  const periods = data?.tradePeriods?.periods;
  if (isArray(periods) && periods.length > 0) {
    const firstB = String(periods[0]?.b || '');
    if (/^\d{8}/.test(firstB)) {
      tradeDate = `${firstB.slice(0, 4)}-${firstB.slice(4, 6)}-${firstB.slice(6, 8)}`;
    }
  }

  const series: IntradayCapitalFlowPoint[] = [];
  for (const line of klines) {
    if (!isString(line)) continue;
    const parts = line.split(',');
    if (parts.length < 6) continue;
    const ts = parts[0]; // "2026-12-31 09:31"
    if (!tradeDate && /^\d{4}-\d{2}-\d{2}/.test(ts)) {
      tradeDate = ts.slice(0, 10);
    }
    const time = ts.length >= 16 ? ts.slice(11, 16) : ts;
    series.push({
      time,
      mainNet: toNum(parts[1]) ?? 0,
      smallNet: toNum(parts[2]) ?? 0,
      mediumNet: toNum(parts[3]) ?? 0,
      largeNet: toNum(parts[4]) ?? 0,
      superLargeNet: toNum(parts[5]) ?? 0
    });
  }

  return { tradeDate, series };
}

/**
 * 3. 拉取近 N 日两市资金流历史日线
 */
export async function fetchMarketFlowDailyHistory(limit = 20): Promise<DailyCapitalFlowPoint[]> {
  const safeLimit = Math.max(5, Math.min(30, Math.floor(limit)));
  const url = `https://push2his.eastmoney.com/api/qt/stock/fflow/daykline/get?lmt=${safeLimit}&klt=101&secid=1.000001&secid2=0.399001&fields1=f1,f2,f3,f7&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61,f62,f63`;
  const json = await fetchJsonWithFallback(url);
  const klines: unknown[] = isArray(json?.data?.klines) ? json.data.klines : [];

  const history: DailyCapitalFlowPoint[] = [];
  for (const line of klines) {
    if (!isString(line)) continue;
    const parts = line.split(',');
    if (parts.length < 13) continue;
    history.push({
      date: parts[0],
      mainNet: toNum(parts[1]) ?? 0,
      smallNet: toNum(parts[2]) ?? 0,
      mediumNet: toNum(parts[3]) ?? 0,
      largeNet: toNum(parts[4]) ?? 0,
      superLargeNet: toNum(parts[5]) ?? 0,
      mainRatio: toNum(parts[6]) ?? 0,
      shClose: toNum(parts[11]),
      shChangePct: toNum(parts[12])
    });
  }

  return history;
}

export interface LimitPoolsRaw {
  stats: MarketLimitStats;
  limitUpCountBySector: Record<string, number>;
}

/**
 * 4. 拉取涨停池 / 跌停池 / 炸板池，计算封板率、连板高度及涨停行业聚集度
 */
export async function fetchLimitPools(tradeDate: string): Promise<LimitPoolsRaw> {
  const compactDate = tradeDate.replace(/-/g, '');
  const ut = '7eea3edcaed734bea9cbfc24409ed989';

  const [ztRes, dtRes, zbRes] = await Promise.allSettled([
    fetchJsonWithFallback(
      `https://push2ex.eastmoney.com/getTopicZTPool?ut=${ut}&dpt=wz.ztzt&Pageindex=0&pagesize=200&sort=lbc:desc&date=${compactDate}`
    ),
    fetchJsonWithFallback(
      `https://push2ex.eastmoney.com/getTopicDTPool?ut=${ut}&dpt=wz.ztzt&Pageindex=0&pagesize=50&sort=fund:asc&date=${compactDate}`
    ),
    fetchJsonWithFallback(
      `https://push2ex.eastmoney.com/getTopicZBPool?ut=${ut}&dpt=wz.ztzt&Pageindex=0&pagesize=50&sort=fbt:asc&date=${compactDate}`
    )
  ]);

  if (ztRes.status === 'rejected' && dtRes.status === 'rejected' && zbRes.status === 'rejected') {
    throw new Error('Limit pools unavailable');
  }

  const ztData = ztRes.status === 'fulfilled' ? ztRes.value?.data : null;
  const dtData = dtRes.status === 'fulfilled' ? dtRes.value?.data : null;
  const zbData = zbRes.status === 'fulfilled' ? zbRes.value?.data : null;

  const ztPool: any[] = isArray(ztData?.pool) ? ztData.pool : [];
  const limitUpCount = toNum(ztData?.tc) ?? ztPool.length;
  const limitDownCount = toNum(dtData?.tc) ?? (isArray(dtData?.pool) ? dtData.pool.length : 0);
  const brokenBoardCount = toNum(zbData?.tc) ?? (isArray(zbData?.pool) ? zbData.pool.length : 0);

  const sealDenom = limitUpCount + brokenBoardCount;
  const sealRate = sealDenom > 0 ? roundNum((limitUpCount / sealDenom) * 100, 1) : null;

  let maxConsecutiveBoards = 0;
  const sectorCounts: Record<string, number> = {};
  for (const item of ztPool) {
    const lbc = toNum(item?.lbc) ?? 1;
    if (lbc > maxConsecutiveBoards) {
      maxConsecutiveBoards = lbc;
    }
    const rawSector = isString(item?.hybk) ? normalizeSectorName(item.hybk) : '';
    if (rawSector) {
      sectorCounts[rawSector] = (sectorCounts[rawSector] || 0) + 1;
    }
  }

  const topLimitUpSectors: LimitUpSectorBucket[] = Object.entries(sectorCounts)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  return {
    stats: {
      limitUpCount,
      limitDownCount,
      brokenBoardCount,
      sealRate,
      maxConsecutiveBoards,
      topLimitUpSectors
    },
    limitUpCountBySector: sectorCounts
  };
}

/**
 * 5. 拉取沪深港通（南向净流入 + 北向成交总额）
 * 注意：kamt/get 接口中金额单位为“万元”，统一转换为“元”输出
 */
export async function fetchCrossBorderFlow(totalMarketTurnover?: number): Promise<CrossBorderFlowStats> {
  const query = '/api/qt/kamt/get?fields1=f1,f2,f3,f4&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f62,f63,f64,f65,f66';
  const json = await fetchJsonWithFallback(
    `https://push2.eastmoney.com${query}`,
    `https://push2delay.eastmoney.com${query}`
  );
  const d = json?.data;
  if (!d) {
    throw new Error('Cross-border flow data empty');
  }

  const toYuanFromWan = (val: unknown): number | null => {
    const n = toNum(val);
    return isNil(n) ? null : n * 10000;
  };

  const sh2hkNet = toYuanFromWan(d.sh2hk?.netBuyAmt);
  const sz2hkNet = toYuanFromWan(d.sz2hk?.netBuyAmt);
  const southboundNetBuy = !isNil(sh2hkNet) || !isNil(sz2hkNet) ? (sh2hkNet ?? 0) + (sz2hkNet ?? 0) : null;

  const sh2hkTurn = toYuanFromWan(d.sh2hk?.buySellAmt);
  const sz2hkTurn = toYuanFromWan(d.sz2hk?.buySellAmt);
  const southboundTurnover = !isNil(sh2hkTurn) || !isNil(sz2hkTurn) ? (sh2hkTurn ?? 0) + (sz2hkTurn ?? 0) : null;

  const hk2shTurn = toYuanFromWan(d.hk2sh?.buySellAmt);
  const hk2szTurn = toYuanFromWan(d.hk2sz?.buySellAmt);
  const northboundTurnover = !isNil(hk2shTurn) || !isNil(hk2szTurn) ? (hk2shTurn ?? 0) + (hk2szTurn ?? 0) : null;

  const northboundShareOfMarket =
    !isNil(northboundTurnover) && !isNil(totalMarketTurnover) && totalMarketTurnover > 0
      ? roundNum((northboundTurnover / totalMarketTurnover) * 100, 2)
      : null;

  const date = (isString(d.hk2sh?.date2) && d.hk2sh.date2) || (isString(d.sh2hk?.date2) && d.sh2hk.date2) || null;

  return {
    southboundNetBuy,
    southboundShNetBuy: sh2hkNet,
    southboundSzNetBuy: sz2hkNet,
    southboundTurnover,
    northboundTurnover,
    northboundShTurnover: hk2shTurn,
    northboundSzTurnover: hk2szTurn,
    northboundShareOfMarket,
    northboundNote: '沪深交易所已停止披露北向盘中实时净买入额，当前展示北向总成交额口径',
    date
  };
}

/**
 * 6. 拉取东财行业/概念板块全量列表（含今日 / 5日 / 10日涨跌幅与主力净流入）
 * 注意：东方财富 clist/get 单页硬上限为 100 条，因此按 total 自动并行分页拉齐全量，避免热门概念/细分行业被截断
 */
export async function fetchSectorListRaw(
  category: SectorCategory,
  options: { filterNoise?: boolean } = {}
): Promise<Omit<HotSectorItem, 'hotScore' | 'limitUpCount'>[]> {
  const fsMap: Record<SectorCategory, string> = {
    industry_l1: 'm:90+t:2+s:2',
    industry_l2: 'm:90+t:2+s:4',
    concept: 'm:90+t:3+f:!50'
  };
  const maxPagesMap: Record<SectorCategory, number> = {
    industry_l1: 1,
    industry_l2: 2,
    concept: 7
  };

  const fs = fsMap[category];
  const pageSize = 100;
  const maxPages = maxPagesMap[category];
  const fields = 'f12,f14,f3,f6,f8,f62,f184,f109,f160,f164,f165,f174,f175,f104,f105,f128,f140,f136';

  const fetchPage = async (pageNum: number) => {
    const query = `/api/qt/clist/get?pn=${pageNum}&pz=${pageSize}&po=1&np=1&fltt=2&invt=2&fid=f62&fs=${encodeURIComponent(fs)}&fields=${fields}`;
    return fetchJsonWithFallback(`https://push2.eastmoney.com${query}`, `https://push2delay.eastmoney.com${query}`);
  };

  const firstPage = await fetchPage(1);
  const firstDiff: any[] = isArray(firstPage?.data?.diff) ? firstPage.data.diff : [];
  const totalCount = toNum(firstPage?.data?.total) ?? firstDiff.length;
  const totalPages = Math.min(maxPages, Math.max(1, Math.ceil(totalCount / pageSize)));

  const allRows: any[] = [...firstDiff];
  if (totalPages > 1) {
    const restPages = Array.from({ length: totalPages - 1 }, (_, i) => i + 2);
    const settled = await Promise.allSettled(restPages.map((pn) => fetchPage(pn)));
    for (const res of settled) {
      if (res.status === 'fulfilled' && isArray(res.value?.data?.diff)) {
        allRows.push(...res.value.data.diff);
      }
    }
  }

  const shouldFilterNoise = category === 'concept' && options.filterNoise !== false;
  const seenCodes = new Set<string>();
  const items: Omit<HotSectorItem, 'hotScore' | 'limitUpCount'>[] = [];

  for (const row of allRows) {
    const code = isString(row?.f12) ? row.f12.trim() : '';
    const rawName = isString(row?.f14) ? row.f14.trim() : '';
    if (!code || !rawName || seenCodes.has(code)) continue;
    seenCodes.add(code);
    if (shouldFilterNoise && isNoiseConceptName(rawName)) continue;

    const cleanName = normalizeSectorName(rawName) || rawName;
    const leaderName = isString(row?.f128) && row.f128 !== '-' ? row.f128.trim() : '';
    const leaderCode = isString(row?.f140) && row.f140 !== '-' ? row.f140.trim() : '';

    items.push({
      code,
      name: cleanName,
      type: category,
      changePct1d: toNum(row?.f3),
      changePct5d: toNum(row?.f109),
      changePct10d: toNum(row?.f160),
      mainNetInflow1d: toNum(row?.f62),
      mainNetRatio1d: toNum(row?.f184),
      mainNetInflow5d: toNum(row?.f164),
      mainNetRatio5d: toNum(row?.f165),
      mainNetInflow10d: toNum(row?.f174),
      mainNetRatio10d: toNum(row?.f175),
      turnover: toNum(row?.f6),
      turnoverRate: toNum(row?.f8),
      upCount: toNum(row?.f104) ?? 0,
      downCount: toNum(row?.f105) ?? 0,
      leaderStock: leaderName
        ? {
            code: leaderCode,
            name: leaderName,
            changePct: toNum(row?.f136)
          }
        : null
    });
  }

  return items;
}

/**
 * 7. 拉取沪深两市近 N 日每日成交额映射（既用于算 5 日均量，也用于修正历史日线主力净占比分母）
 */
export async function fetchRecentMarketDailyTurnoverMap(limit = 25): Promise<Map<string, number>> {
  const safeLimit = Math.max(8, Math.min(35, Math.floor(limit)));
  const fetchIndexHistory = async (secid: string): Promise<Array<{ date: string; amount: number }>> => {
    const url = `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${secid}&fields1=f1,f2,f3&fields2=f51,f57&klt=101&fqt=0&end=20500101&lmt=${safeLimit}`;
    const json = await fetchJsonWithFallback(url);
    const klines: unknown[] = isArray(json?.data?.klines) ? json.data.klines : [];
    return klines
      .map((line) => {
        if (!isString(line)) return null;
        const [date, amountStr] = line.split(',');
        const amount = toNum(amountStr);
        if (!date || isNil(amount)) return null;
        return { date, amount };
      })
      .filter((x): x is { date: string; amount: number } => Boolean(x));
  };

  const [shList, szList] = await Promise.all([fetchIndexHistory('1.000001'), fetchIndexHistory('0.399001')]);
  const byDate = new Map<string, number>();
  for (const item of shList) {
    byDate.set(item.date, (byDate.get(item.date) || 0) + item.amount);
  }
  for (const item of szList) {
    byDate.set(item.date, (byDate.get(item.date) || 0) + item.amount);
  }
  return byDate;
}
