import dayjs, { type Dayjs } from 'dayjs';
import utc from 'dayjs/plugin/utc.js';
import isNumber from 'lodash/isNumber.js';
import isString from 'lodash/isString.js';
import type { Fund } from '@/types';

dayjs.extend(utc);

const CDN_BASE = 'https://cdn.jsdelivr.net/npm/chinese-days@1/dist/years';
const yearCache = new Map<number, Set<string>>();

// 上交所公布的工作日休市安排。调休补班的周末仍休市，其他年份按需加载 chinese-days。
// https://www.sse.com.cn/disclosure/announcement/general/c/c_20231226_5733939.shtml
// https://www.sse.com.cn/disclosure/announcement/general/c/c_20241223_10767108.shtml
// https://www.sse.com.cn/disclosure/announcement/general/c/c_20251222_10802507.shtml
const publishedHolidays = {
  2024: '01-01 02-09 02-12 02-13 02-14 02-15 02-16 04-04 04-05 05-01 05-02 05-03 06-10 09-16 09-17 10-01 10-02 10-03 10-04 10-07',
  2025: '01-01 01-28 01-29 01-30 01-31 02-03 02-04 04-04 05-01 05-02 05-05 06-02 10-01 10-02 10-03 10-06 10-07 10-08',
  2026: '01-01 01-02 02-16 02-17 02-18 02-19 02-20 02-23 04-06 05-01 05-04 05-05 06-19 09-25 10-01 10-02 10-05 10-06 10-07'
};
for (const [year, dates] of Object.entries(publishedHolidays)) {
  yearCache.set(Number(year), new Set(dates.split(' ').map((date) => year + '-' + date)));
}

/**
 * 加载某年的节假日数据
 * @param year
 * @returns 节假日日期集合，格式 YYYY-MM-DD
 */
export async function loadHolidaysForYear(year: number): Promise<Set<string>> {
  if (yearCache.has(year)) {
    return yearCache.get(year)!;
  }
  try {
    const res = await fetch(`${CDN_BASE}/${year}.json`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const holidays = new Set<string>(Object.keys(data?.holidays ?? {}));
    if (!holidays.size) throw new Error('缺少节假日数据');
    yearCache.set(year, holidays);
    return holidays;
  } catch (e) {
    console.warn(`[tradingCalendar] 加载 ${year} 年节假日失败:`, e);
    // 不永久缓存空集合，以便后续重试
    return new Set();
  }
}

/**
 * 检查某年份的节假日数据是否已成功加载
 */
export function isHolidaysLoaded(year: number, cache: Map<number, Set<string>> = yearCache): boolean {
  return cache.has(year);
}

/**
 * 加载多个年份的节假日数据
 * @param years
 */
export async function loadHolidaysForYears(years: number[]): Promise<void> {
  await Promise.all([...new Set(years)].map(loadHolidaysForYear));
}

/**
 * 判断某日期是否为 A股交易日
 * @param date - dayjs 对象
 * @param cache - 可选，已加载的年份缓存，默认使用内部 yearCache
 */
export function isTradingDay(date: Dayjs, cache: Map<number, Set<string>> = yearCache): boolean {
  const dayOfWeek = date.day(); // 0=周日, 6=周六
  if (dayOfWeek === 0 || dayOfWeek === 6) return false;

  const dateStr = date.format('YYYY-MM-DD');
  const year = date.year();
  const holidays = cache.get(year);
  if (!holidays) return true; // 未加载该年数据时，仅排除周末
  return !holidays.has(dateStr);
}

export interface TradingDayContext {
  /** 北京时间的自然日 */
  today: string;
  /** 北京时间的自然日昨天，用来区分周末/节假日与数据缺失 */
  yesterday: string;
  /** 今天或之前最近一个交易日 */
  tradingDate: string;
  /** tradingDate 之前最近一个交易日 */
  previousTradingDate: string;
  isTradingDay: boolean;
  isYesterdayTradingDay: boolean;
}

/** 北京时间 (UTC+8) 的自然日和收益交易日。仅在日历加载失败时参考上证指数日期。 */
export function getTradingDayContext(now = dayjs(), indexDate?: string | null): TradingDayContext {
  // 先取绝对时间，避免对已带 .tz() 时区的对象重复施加浏览器本地偏移。
  const today = dayjs.utc(now.valueOf()).add(8, 'hour').startOf('day');
  const yesterday = today.subtract(1, 'day');
  let tradingDay = getPrevTradingDay(today) ?? today;

  if (!isHolidaysLoaded(today.year()) && indexDate && /^\d{8}$/.test(indexDate)) {
    const indexDay = dayjs.utc(indexDate);
    if (indexDay.format('YYYYMMDD') === indexDate && isTradingDay(indexDay) && indexDay.isBefore(tradingDay)) {
      tradingDay = indexDay;
    }
  }
  const previousTradingDay = getPrevTradingDay(tradingDay.subtract(1, 'day'));
  return {
    today: today.format('YYYY-MM-DD'),
    yesterday: yesterday.format('YYYY-MM-DD'),
    tradingDate: tradingDay.format('YYYY-MM-DD'),
    previousTradingDate: previousTradingDay?.format('YYYY-MM-DD') ?? '',
    isTradingDay: tradingDay.isSame(today, 'day'),
    isYesterdayTradingDay: !tradingDay.isBefore(yesterday) && isTradingDay(yesterday)
  };
}

export function getProfitLabels({ isTradingDay, tradingDate, previousTradingDate, yesterday }: TradingDayContext) {
  return {
    todayProfitLabel: isTradingDay ? '今日收益' : tradingDate === yesterday ? '昨日收益' : '最近交易日',
    yesterdayProfitLabel: previousTradingDate === yesterday ? '昨日收益' : isTradingDay ? '上一交易日' : '前一交易日'
  };
}

export type FundProfitSource = 'confirmed' | 'estimated';

function numericValue(value: unknown): number {
  if (isNumber(value)) return value;
  return isString(value) && value.trim() ? Number(value) : NaN;
}

/** 净值和估算都按数据日期归属。确认日期已到时，缺失的涨幅交由历史净值补齐。 */
export function getFundProfitSource(fund: Partial<Fund>, tradingDate: string): FundProfitSource | null {
  if (!fund || !tradingDate) return null;
  if (fund.jzrq === tradingDate) {
    const nav = numericValue(fund.dwjz);
    return Number.isFinite(nav) && nav > 0 ? 'confirmed' : null;
  }
  if (fund.noValuation || !isString(fund.gztime) || fund.gztime.slice(0, 10) !== tradingDate) return null;
  const estimate = numericValue(fund.gsz);
  const change = numericValue(fund.gszzl);
  return Number.isFinite(estimate) && estimate > 0 && Number.isFinite(change) && change > -100 ? 'estimated' : null;
}

/**
 * 返回 date 当天或之前最近的一个 A 股交易日（dayjs 对象）。
 * 如果 date 自身是交易日则返回自身。最多向前回溯 30 天。
 * @param date - dayjs 对象
 * @returns 最近的交易日，找不到时返回 null
 */
export function getPrevTradingDay(date: Dayjs): Dayjs | null {
  let d = date.startOf('day');
  let attempts = 30;
  while (attempts-- > 0) {
    if (isTradingDay(d)) return d;
    d = d.subtract(1, 'day');
  }
  return null;
}

/**
 * 计算 startDateStr 与 endDateStr 之间有多少个 A 股交易日
 * （不含 start 当天，含 end 当天；若 start >= end 返回 0）。
 * @param startDateStr - 起始日期 YYYY-MM-DD
 * @param endDateStr   - 结束日期 YYYY-MM-DD
 * @param toDayjs    - 将日期字符串转为 dayjs 对象的函数
 * @returns 交易日天数
 */
export function countTradingDaysBetween(
  startDateStr: string,
  endDateStr: string,
  toDayjs: (dateStr: string) => Dayjs
): number {
  const start = toDayjs(startDateStr).startOf('day');
  const end = toDayjs(endDateStr).startOf('day');
  const totalDays = end.diff(start, 'day');
  if (totalDays <= 0) return 0;
  let count = 0;
  let d = start.add(1, 'day');
  // 安全上限：最多遍历 1500 天（约 4 年交易日计算）
  const limit = Math.min(totalDays, 1500);
  for (let i = 0; i < limit; i++) {
    if (isTradingDay(d)) count++;
    d = d.add(1, 'day');
  }
  return count;
}
