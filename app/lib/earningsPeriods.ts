import dayjs from 'dayjs';
import type { DailyEarningsItem } from './dailyEarnings';

export type EarningsPeriod = 'day' | 'week' | 'month' | 'year';

export interface EarningsPeriodRow {
  start: string;
  end: string;
  earnings: number;
  rate: number | null;
  days: number;
}

// 输入已按日期汇总，每个净值日只有一条记录。收益率沿用日历的逐日复合算法。
export function summarizeEarnings(rows: readonly DailyEarningsItem[]) {
  let earnings = 0;
  let days = 0;
  let rate: number | null = 0;
  for (const row of rows) {
    if (!Number.isFinite(row?.earnings)) continue;
    earnings += row.earnings;
    days += 1;
    if (rate === null) continue;
    let dailyRate = row.rate;
    if (!Number.isFinite(dailyRate) && Number.isFinite(row.baseCostAmount) && row.baseCostAmount > 0) {
      dailyRate = (row.earnings / row.baseCostAmount) * 100;
    }
    // 任一天缺少收益率和成本时，保留完整金额，不将缺失日当作零收益。
    rate = Number.isFinite(dailyRate) ? rate + (1 + rate / 100) * dailyRate : null;
  }
  return { earnings: days ? earnings : null, rate: days && Number.isFinite(rate) ? rate : null, days };
}

export function groupEarningsByPeriod(rows: readonly DailyEarningsItem[], period: EarningsPeriod): EarningsPeriodRow[] {
  const groups = new Map<string, DailyEarningsItem[]>();
  for (const row of rows) {
    if (!row?.date || !Number.isFinite(row.earnings)) continue;
    const date = dayjs(row.date);
    if (date.format('YYYY-MM-DD') !== row.date) continue;
    // 始终以周一为起点，避免语言设置和跨年周影响分组。
    const start = period === 'week' ? date.subtract((date.day() + 6) % 7, 'day') : date.startOf(period);
    const key = start.format('YYYY-MM-DD');
    const entries = groups.get(key) ?? [];
    entries.push(row);
    groups.set(key, entries);
  }

  return [...groups.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([start, entries]) => {
      const end = period === 'week' ? dayjs(start).add(6, 'day') : dayjs(start).endOf(period);
      return { start, end: end.format('YYYY-MM-DD'), ...summarizeEarnings(entries) };
    });
}

export function formatEarningsPeriod(row: EarningsPeriodRow, period: EarningsPeriod, compact = false): string {
  const { start, end } = row;
  if (period === 'day') return compact ? start.slice(5) : start;
  if (period === 'month') return compact ? Number(start.slice(5, 7)) + '月' : start.slice(0, 7);
  if (period === 'year') return start.slice(0, 4) + '年';
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  const from = compact ? start.slice(5) : start;
  const to = compact || sameYear ? end.slice(5) : end;
  return (from + '–' + to).replaceAll('-', '.');
}
