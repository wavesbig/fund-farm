import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { isArray, isNil, isObject, isString } from 'lodash';
import { DEFAULT_TZ } from '@/app/constants';

dayjs.extend(utc);
dayjs.extend(timezone);

const REQUEST_TIMEOUT_MS = 8000;
const FUND_VALUATION_LAST_FIELDS = 'FCODE,SHORTNAME,GSZZL,GZTIME,GSZ,NAV,PDATE';
const FUND_VALUATION_BATCH_SIZE = 50;
const TREND_CACHE_TTL_MS = 5 * 60 * 1000; // 5 分钟轻量内存缓存，减少高频巡检对上游接口的压力

export interface LiveFundValuation {
  code: string;
  name?: string;
  dwjz?: number | null;
  jzrq?: string | null;
  gsz?: number | null;
  gszzl?: number | null;
  gztime?: string | null;
  valuationSource: string;
}

export interface MarketIndexQuote {
  code: string;
  name: string;
  price: number;
  change: number;
  changePercent: number;
}

export interface FundSearchItem {
  code: string;
  name: string;
  type: string;
  pinyin?: string;
}

export interface FundNavPoint {
  date: string;
  nav: number;
  equityReturn: number | null;
}

export interface FundTrendMetrics {
  code: string;
  name?: string;
  dwjz: number | null;
  jzrq: string | null;
  zzl: number | null;
  lastNav: number | null;
  yesterdayZzl: number | null;
  consecutiveDays: number;
  drawdownFrom1YHigh: number | null;
  periodReturns: {
    last1Week: number | null;
    last1Month: number | null;
    last3Months: number | null;
    last6Months: number | null;
    last1Year: number | null;
  };
  history: FundNavPoint[];
}

export const CORE_MONITOR_INDEX_CODES = [
  'sh000001',
  'sz399001',
  'sz399006',
  'sh000688',
  'sh000300',
  'hkHSTECH',
  'usNDX',
  'usINX'
];

export const MARKET_INDEX_KEYS: Array<{ code: string; name: string }> = [
  { code: 'sh000001', name: '上证指数' },
  { code: 'sh000016', name: '上证50' },
  { code: 'sz399001', name: '深证成指' },
  { code: 'sz399330', name: '深证100' },
  { code: 'bj899050', name: '北证50' },
  { code: 'sh000300', name: '沪深300' },
  { code: 'sz399006', name: '创业板指' },
  { code: 'sz399102', name: '创业板综' },
  { code: 'sz399673', name: '创业板50' },
  { code: 'sh000688', name: '科创50' },
  { code: 'sz399005', name: '中小100' },
  { code: 'sh000905', name: '中证500' },
  { code: 'sh000906', name: '中证800' },
  { code: 'sh000852', name: '中证1000' },
  { code: 'sh000903', name: '中证A100' },
  { code: 'sh000932', name: '中证消费' },
  { code: 'sz399303', name: '国证2000' },
  { code: 'usIXIC', name: '纳斯达克' },
  { code: 'usNDX', name: '纳斯达克100' },
  { code: 'usINX', name: '标普500' },
  { code: 'usDJI', name: '道琼斯' },
  { code: 'hkHSI', name: '恒生指数' },
  { code: 'hkHSTECH', name: '恒生科技指数' },
  { code: 'gzFTSE', name: '富时100' },
  { code: 'gzFCHI', name: 'CAC40' },
  { code: 'gzGDAXI', name: '德国DAX' },
  { code: 'gzN225', name: '日经225' },
  { code: 'gzTPX', name: '东证指数' },
  { code: 'gzKS11', name: '韩国综合' },
  { code: 'gzKOSDAQ', name: '韩国创业板' }
];

interface CachedTrendEntry {
  expiresAt: number;
  metrics: FundTrendMetrics;
  allPoints: FundNavPoint[];
}

const trendCache = new Map<string, CachedTrendEntry>();

function toFiniteNumber(value: unknown): number | null {
  if (isNil(value) || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

/**
 * 批量从天天基金 FundValuationLast 接口获取实时估值与最新净值（服务端直连，无需 JSONP）
 */
export async function fetchLiveValuations(codes: string[]): Promise<Record<string, LiveFundValuation>> {
  const uniqueCodes = Array.from(new Set(codes.map((c) => String(c || '').trim()).filter((c) => /^\d{6}$/.test(c))));
  if (uniqueCodes.length === 0) return {};

  const result: Record<string, LiveFundValuation> = {};
  const chunks: string[][] = [];
  for (let i = 0; i < uniqueCodes.length; i += FUND_VALUATION_BATCH_SIZE) {
    chunks.push(uniqueCodes.slice(i, i + FUND_VALUATION_BATCH_SIZE));
  }

  await Promise.all(
    chunks.map(async (chunk) => {
      try {
        const url = `https://fundcomapi.tiantianfunds.com/mm/newCore/FundValuationLast?FCODES=${encodeURIComponent(
          chunk.join(',')
        )}&FIELDS=${encodeURIComponent(FUND_VALUATION_LAST_FIELDS)}`;
        const res = await fetch(url, {
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          cache: 'no-store'
        });
        if (!res.ok) return;
        const json = await res.json();
        if (!json?.success || !isArray(json.data)) return;

        for (const item of json.data) {
          const code = !isNil(item?.FCODE) ? String(item.FCODE).trim() : '';
          if (!code) continue;
          result[code] = {
            code,
            name: !isNil(item.SHORTNAME) ? String(item.SHORTNAME) : undefined,
            dwjz: toFiniteNumber(item.NAV),
            jzrq: !isNil(item.PDATE) ? String(item.PDATE) : null,
            gsz: toFiniteNumber(item.GSZ),
            gszzl: toFiniteNumber(item.GSZZL),
            gztime: !isNil(item.GZTIME) ? String(item.GZTIME).replace(/:(\d{2}):\d{2}$/, ':$1') : null,
            valuationSource: 'fundgz'
          };
        }
      } catch {
        // 上游超时或不可用时静默回退到 SQLite 缓存数据
      }
    })
  );

  return result;
}

function parseIndexFields(code: string, raw: string | undefined, defaultName: string): MarketIndexQuote | null {
  if (!isString(raw) || !raw) return null;
  const parts = raw.split('~');
  const isGlobal = code.startsWith('gz');
  if (isGlobal) {
    if (parts.length < 6) return null;
    const price = toFiniteNumber(parts[3]);
    if (isNil(price)) return null;
    return {
      code,
      name: defaultName || parts[1] || code,
      price,
      change: toFiniteNumber(parts[4]) ?? 0,
      changePercent: toFiniteNumber(parts[5]) ?? 0
    };
  }

  if (parts.length < 33) return null;
  const price = toFiniteNumber(parts[3]);
  if (isNil(price)) return null;
  return {
    code,
    name: defaultName || parts[1] || code,
    price,
    change: toFiniteNumber(parts[31]) ?? 0,
    changePercent: toFiniteNumber(parts[32]) ?? 0
  };
}

async function fetchTopixFallback(): Promise<MarketIndexQuote | null> {
  try {
    const res = await fetch('https://getgztpx.934585316.workers.dev/', {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: 'no-store'
    });
    if (!res.ok) return null;
    const json = await res.json();
    const d = json?.success && isObject(json.data) ? (json.data as Record<string, unknown>) : null;
    const price = d ? toFiniteNumber(d.price) : null;
    if (!d || isNil(price)) return null;
    return {
      code: 'gzTPX',
      name: '东证指数',
      price,
      change: toFiniteNumber(d.change) ?? 0,
      changePercent: toFiniteNumber(d.changePercent) ?? 0
    };
  } catch {
    return null;
  }
}

/**
 * 服务端直连腾讯财经获取大盘指数实时行情（正确按 GBK 解码）
 */
export async function fetchServerMarketIndices(filterCodes?: string[]): Promise<MarketIndexQuote[]> {
  const nameMap = new Map(MARKET_INDEX_KEYS.map((item) => [item.code, item.name]));
  const targets =
    isArray(filterCodes) && filterCodes.length > 0
      ? Array.from(new Set(filterCodes.map((c) => String(c || '').trim()).filter(Boolean)))
      : MARKET_INDEX_KEYS.map((item) => item.code);

  if (targets.length === 0) return [];

  const needTopix = targets.includes('gzTPX');
  const [tencentRes, topixQuote] = await Promise.all([
    fetch(`https://qt.gtimg.cn/q=${encodeURIComponent(targets.join(','))}&_t=${Date.now()}`, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: 'no-store'
    }).catch(() => null),
    needTopix ? fetchTopixFallback() : Promise.resolve(null)
  ]);

  const rawByCode = new Map<string, string>();
  if (tencentRes && tencentRes.ok) {
    try {
      const buffer = await tencentRes.arrayBuffer();
      const text = new TextDecoder('gbk').decode(buffer);
      const lineRegex = /v_([A-Za-z0-9_]+)="([^"]*)";/g;
      let match: RegExpExecArray | null;
      while ((match = lineRegex.exec(text)) !== null) {
        rawByCode.set(match[1], match[2]);
      }
    } catch {
      // ignore decode error
    }
  }

  const results: MarketIndexQuote[] = [];
  for (const code of targets) {
    if (code === 'gzTPX' && topixQuote) {
      results.push(topixQuote);
      continue;
    }
    const quote = parseIndexFields(code, rawByCode.get(code), nameMap.get(code) || code);
    if (quote) {
      results.push(quote);
    }
  }

  return results;
}

/**
 * 服务端直连东方财富搜索公募基金
 */
export async function searchServerFunds(query: string, limit = 10): Promise<FundSearchItem[]> {
  const key = String(query || '').trim();
  if (!key) return [];
  const safeLimit = Math.min(Math.max(Math.floor(limit) || 10, 1), 30);

  const url = `https://fundsuggest.eastmoney.com/FundSearch/api/FundSearchAPI.ashx?m=1&key=${encodeURIComponent(key)}&_=${Date.now()}`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    cache: 'no-store'
  });
  if (!res.ok) {
    throw new Error(`基金搜索接口异常: HTTP ${res.status}`);
  }
  const json = await res.json();
  const rows = isArray(json?.Datas) ? json.Datas : [];
  return rows
    .filter((d: any) => d?.CATEGORY === 700 || d?.CATEGORY === '700' || d?.CATEGORYDESC === '基金')
    .slice(0, safeLimit)
    .map((d: any) => ({
      code: String(d.CODE || ''),
      name: String(d.NAME || d.SHORTNAME || ''),
      type: String(d.FundBaseInfo?.FTYPE || d.CATEGORYDESC || '基金'),
      pinyin: isString(d.JP) ? d.JP : undefined
    }))
    .filter((item: FundSearchItem) => Boolean(item.code));
}

function calcPeriodReturn(points: FundNavPoint[], daysAgo: number): number | null {
  if (points.length < 2) return null;
  const latest = points[points.length - 1];
  const targetDate = dayjs.tz(latest.date, DEFAULT_TZ).subtract(daysAgo, 'day').format('YYYY-MM-DD');
  let base: FundNavPoint | null = null;
  for (let i = points.length - 1; i >= 0; i--) {
    if (points[i].date <= targetDate) {
      base = points[i];
      break;
    }
  }
  if (!base || base.nav <= 0) return null;
  return Number((((latest.nav - base.nav) / base.nav) * 100).toFixed(2));
}

/**
 * 计算近期连涨/连跌天数（正数表示连涨，负数表示连跌，0 表示无连续或平盘）
 */
function calcConsecutiveDays(points: FundNavPoint[]): number {
  let streak = 0;
  let direction = 0;
  for (let i = points.length - 1; i >= 0; i--) {
    const ret = points[i].equityReturn;
    if (isNil(ret) || ret === 0) break;
    const sign = ret > 0 ? 1 : -1;
    if (direction === 0) {
      direction = sign;
      streak = sign;
    } else if (sign === direction) {
      streak += sign;
    } else {
      break;
    }
  }
  return streak;
}

/**
 * 计算最新净值相对近 1 年高点的回撤百分比（负数或 0，例如 -12.34 表示距高点回撤 12.34%）
 */
function calcDrawdownFrom1YHigh(points: FundNavPoint[]): number | null {
  if (points.length === 0) return null;
  const latest = points[points.length - 1];
  const cutoff = dayjs.tz(latest.date, DEFAULT_TZ).subtract(365, 'day').format('YYYY-MM-DD');
  let high = 0;
  for (const p of points) {
    if (p.date >= cutoff && p.nav > high) {
      high = p.nav;
    }
  }
  if (high <= 0) return null;
  return Number((((latest.nav - high) / high) * 100).toFixed(2));
}

/**
 * 服务端直连东方财富 pingzhongdata 提取净值走势、真实日涨跌、连涨跌天数与回撤（带 5 分钟内存缓存，纯 JSON.parse）
 */
export async function fetchFundTrendMetrics(code: string, historyDays = 30): Promise<FundTrendMetrics | null> {
  const c = String(code || '').trim();
  if (!/^\d{6}$/.test(c)) return null;

  const safeDays = Math.min(Math.max(Math.floor(historyDays) || 30, 1), 365);
  const cached = trendCache.get(c);
  if (cached && cached.expiresAt > Date.now()) {
    const latest = cached.allPoints[cached.allPoints.length - 1];
    const cutoffDate = latest ? dayjs.tz(latest.date, DEFAULT_TZ).subtract(safeDays, 'day').format('YYYY-MM-DD') : '';
    return {
      ...cached.metrics,
      history: cached.allPoints.filter((p) => p.date >= cutoffDate)
    };
  }

  const url = `https://fund.eastmoney.com/pingzhongdata/${c}.js?v=${Date.now()}`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    cache: 'no-store'
  });
  if (!res.ok) return null;

  const scriptText = await res.text();
  const nameMatch = scriptText.match(/var\s+fS_name\s*=\s*"([^"]*)"/);
  const trendMatch = scriptText.match(/var\s+Data_netWorthTrend\s*=\s*(\[[\s\S]*?\]);/);
  if (!trendMatch) return null;

  let rawTrend: unknown;
  try {
    rawTrend = JSON.parse(trendMatch[1]);
  } catch {
    return null;
  }
  if (!isArray(rawTrend) || rawTrend.length === 0) return null;

  const validPoints: FundNavPoint[] = [];
  for (const item of rawTrend) {
    if (!isObject(item)) continue;
    const rec = item as Record<string, unknown>;
    const x = toFiniteNumber(rec.x);
    const y = toFiniteNumber(rec.y);
    if (isNil(x) || isNil(y) || y <= 0) continue;
    const ret = toFiniteNumber(rec.equityReturn);
    validPoints.push({
      date: dayjs(x).tz(DEFAULT_TZ).format('YYYY-MM-DD'),
      nav: y,
      equityReturn: ret
    });
  }

  if (validPoints.length === 0) return null;
  validPoints.sort((a, b) => a.date.localeCompare(b.date));

  const dedupMap = new Map<string, FundNavPoint>();
  for (const p of validPoints) {
    dedupMap.set(p.date, p);
  }
  const points = Array.from(dedupMap.values()).sort((a, b) => a.date.localeCompare(b.date));
  const latest = points[points.length - 1];
  const prev = points.length > 1 ? points[points.length - 2] : null;
  const cutoffDate = dayjs.tz(latest.date, DEFAULT_TZ).subtract(safeDays, 'day').format('YYYY-MM-DD');

  const extractVarNumber = (varName: string): number | null => {
    const m = scriptText.match(new RegExp(`var\\s+${varName}\\s*=\\s*"([^"]*)"`));
    return m ? toFiniteNumber(m[1]) : null;
  };

  const metrics: FundTrendMetrics = {
    code: c,
    name: nameMatch ? nameMatch[1] : undefined,
    dwjz: latest.nav,
    jzrq: latest.date,
    zzl:
      latest.equityReturn ??
      (prev && prev.nav > 0 ? Number((((latest.nav - prev.nav) / prev.nav) * 100).toFixed(2)) : null),
    lastNav: prev ? prev.nav : null,
    yesterdayZzl: prev ? prev.equityReturn : null,
    consecutiveDays: calcConsecutiveDays(points),
    drawdownFrom1YHigh: calcDrawdownFrom1YHigh(points),
    periodReturns: {
      last1Week: calcPeriodReturn(points, 7),
      last1Month: extractVarNumber('syl_1y') ?? calcPeriodReturn(points, 30),
      last3Months: extractVarNumber('syl_3y') ?? calcPeriodReturn(points, 90),
      last6Months: extractVarNumber('syl_6y') ?? calcPeriodReturn(points, 180),
      last1Year: extractVarNumber('syl_1n') ?? calcPeriodReturn(points, 365)
    },
    history: points.filter((p) => p.date >= cutoffDate)
  };

  trendCache.set(c, {
    expiresAt: Date.now() + TREND_CACHE_TTL_MS,
    metrics,
    allPoints: points
  });

  return metrics;
}

/**
 * 批量获取多只基金的最新权威净值指标（并发受控，带内存缓存），彻底杜绝缓存过期错配
 */
export async function fetchBatchTrendMetrics(codes: string[]): Promise<Record<string, FundTrendMetrics>> {
  const uniqueCodes = Array.from(new Set(codes.map((c) => String(c || '').trim()).filter((c) => /^\d{6}$/.test(c))));
  if (uniqueCodes.length === 0) return {};

  const result: Record<string, FundTrendMetrics> = {};
  const concurrency = 6;
  for (let i = 0; i < uniqueCodes.length; i += concurrency) {
    const slice = uniqueCodes.slice(i, i + concurrency);
    const settled = await Promise.allSettled(slice.map((code) => fetchFundTrendMetrics(code, 7)));
    settled.forEach((entry, idx) => {
      if (entry.status === 'fulfilled' && entry.value) {
        result[slice[idx]] = entry.value;
      }
    });
  }
  return result;
}
