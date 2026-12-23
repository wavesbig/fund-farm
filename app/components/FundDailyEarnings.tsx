'use client';

import { useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { BarElement, CategoryScale, Chart as ChartJS, LinearScale, Tooltip, type ChartOptions } from 'chart.js';
import { Bar } from 'react-chartjs-2';
import { ChevronDown } from 'lucide-react';
import { isArray } from 'lodash';
import FundDailyEarningsDetailModal from './FundDailyEarningsDetailModal';
import { Button } from '@/components/ui/button';
import {
  formatEarningsPeriod,
  groupEarningsByPeriod,
  summarizeEarnings,
  type EarningsPeriod
} from '@/app/lib/earningsPeriods';
import { earningsClass, formatEarnings } from '@/lib/utils';
import { normalizeDailyEarning } from '@/app/lib/dailyEarnings';
import type { DailyEarningItem } from '@/types';

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip);

const periods = [
  { value: 'day', label: '按日', heading: '日期' },
  { value: 'week', label: '按周', heading: '周一至周日' },
  { value: 'month', label: '按月', heading: '月份' },
  { value: 'year', label: '按年', heading: '年度' }
] as const;

const ranges = [
  { months: 1, label: '近1月' },
  { months: 3, label: '近3月' },
  { months: 6, label: '近6月' },
  { months: 12, label: '近1年' },
  { months: 0, label: '全部' }
];

export interface FundDailyEarningsProps {
  series?: DailyEarningItem[];
  theme?: string;
  masked?: boolean;
}

export default function FundDailyEarnings({ series = [], theme = 'dark', masked = false }: FundDailyEarningsProps) {
  const [months, setMonths] = useState(3);
  const [period, setPeriod] = useState<EarningsPeriod>('day');
  const [detailOpen, setDetailOpen] = useState(false);
  const selectedPeriod = periods.find((option) => option.value === period);

  const filteredSeries = useMemo(() => {
    if (!isArray(series)) return [];
    const entries = series
      .map(normalizeDailyEarning)
      .filter((row) => Number.isFinite(row?.earnings) && row.date && dayjs(row.date).format('YYYY-MM-DD') === row.date)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (!entries.length || !months) return entries;
    // 以最后一条已公布净值为截止日，按日历月回溯，避免本地零点转 UTC 后偏移一天。
    const cutoff = dayjs(entries.at(-1).date).subtract(months, 'month').format('YYYY-MM-DD');
    return entries.filter((row) => row.date > cutoff);
  }, [series, months]);

  const summary = useMemo(() => summarizeEarnings(filteredSeries), [filteredSeries]);
  const rows = useMemo(() => groupEarningsByPeriod(filteredSeries, period), [filteredSeries, period]);
  const details = useMemo(
    () =>
      rows
        .map((row) => ({ date: formatEarningsPeriod(row, period), earnings: row.earnings, rate: row.rate }))
        .reverse(),
    [rows, period]
  );

  const colors = useMemo(() => {
    const style = typeof document === 'undefined' ? null : getComputedStyle(document.documentElement);
    const fallback =
      theme === 'light'
        ? { up: '#c9363e', down: '#087b5c', muted: '#586675', border: '#e2e8f0', tooltip: '#0f172a' }
        : { up: '#ff7d79', down: '#4cca9c', muted: '#a2adba', border: 'rgba(255, 255, 255, 0.1)', tooltip: '#1e293b' };
    const read = (name: string, fallbackValue: string) => style?.getPropertyValue(name).trim() || fallbackValue;
    return {
      up: read('--danger', fallback.up),
      down: read('--success', fallback.down),
      muted: read('--muted-foreground', fallback.muted),
      border: read('--border', fallback.border),
      tooltip: read(theme === 'light' ? '--foreground' : '--muted-bg', fallback.tooltip)
    };
  }, [theme]);

  const chartData = useMemo(() => {
    const sameYear = rows[0]?.start.slice(0, 4) === rows.at(-1)?.start.slice(0, 4);
    return {
      labels: rows.map((row) => formatEarningsPeriod(row, period, sameYear)).reverse(),
      datasets: [
        {
          label: '收益（元）',
          data: details.map((row) => row.earnings),
          backgroundColor: details.map((row) => (row.earnings > 0 ? colors.up : colors.down)),
          maxBarThickness: 24
        }
      ]
    };
  }, [rows, details, colors, period]);

  const options = useMemo<ChartOptions<'bar'>>(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          displayColors: false,
          backgroundColor: colors.tooltip,
          callbacks: {
            title: ([item]) => details[item.dataIndex].date,
            label: (item) => {
              const row = details[item.dataIndex];
              return [`收益 ${formatEarnings(row.earnings)} 元`, `收益率 ${formatEarnings(row.rate, false, true)}`];
            }
          }
        }
      },
      scales: {
        x: {
          border: { display: false },
          grid: { display: false },
          ticks: { color: colors.muted, font: { size: 11 }, maxTicksLimit: 5, maxRotation: 0 }
        },
        y: {
          beginAtZero: true,
          border: { display: false },
          grid: { color: (context) => (context.tick.value === 0 ? colors.muted : colors.border) },
          ticks: { color: colors.muted, font: { size: 11 }, maxTicksLimit: 5 }
        }
      }
    }),
    [colors, details]
  );

  if (!rows.length) return <p className="py-6 text-center text-sm text-muted-foreground">暂无收益记录</p>;

  return (
    <div className="mt-2 min-w-0 text-[13px] tabular-nums" onClick={(event) => event.stopPropagation()}>
      <div className="flex items-center justify-between gap-3 border-b border-border">
        <div role="group" aria-label="收益周期" className="flex flex-1 max-w-56">
          {periods.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={period === value}
              className="h-10 flex-1 cursor-pointer border-b-2 border-transparent whitespace-nowrap text-muted-foreground aria-pressed:border-primary aria-pressed:font-medium aria-pressed:text-foreground hover:text-foreground"
              onClick={() => setPeriod(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative shrink-0">
          <select
            aria-label="收益时间范围"
            className="h-10 cursor-pointer appearance-none bg-card pl-2 pr-5 text-[16PX] text-foreground sm:text-sm"
            value={months}
            onChange={(event) => setMonths(Number(event.target.value))}
          >
            {ranges.map(({ label, months }) => (
              <option key={months} value={months}>
                {label}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-0 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-muted-foreground">区间收益（元）</span>
        <strong className={`text-lg font-semibold ${earningsClass(summary.earnings, masked)}`}>
          {formatEarnings(summary.earnings, masked)}
        </strong>
        <span className="ml-1 text-muted-foreground">收益率</span>
        <strong className={`font-semibold ${earningsClass(summary.rate, masked)}`}>
          {formatEarnings(summary.rate, masked, true)}
        </strong>
      </div>
      <p className="text-xs text-muted-foreground">
        {filteredSeries[0].date} 至 {filteredSeries.at(-1).date} · 已记录 {summary.days} 天
      </p>
      <div className="relative my-3 h-36 w-full touch-pan-y">
        {masked ? (
          <div className="grid h-full place-items-center text-muted-foreground">收益已隐藏</div>
        ) : (
          <Bar data={chartData} options={options} aria-label={`${selectedPeriod.label}收益（元）`} />
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-right">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="py-2 text-left font-normal">
                {selectedPeriod.heading}
              </th>
              <th scope="col" className="whitespace-nowrap px-2 py-2 font-normal">
                收益（元）
              </th>
              <th scope="col" className="whitespace-nowrap py-2 font-normal">
                收益率
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 5).map((row) => (
              <tr key={row.start} className="border-t border-border">
                <th scope="row" className="py-2 text-left font-normal">
                  {formatEarningsPeriod(row, period)}
                  {period !== 'day' && (
                    <span className="block text-xs text-muted-foreground">已记录 {row.days} 天</span>
                  )}
                </th>
                <td className={`whitespace-nowrap px-2 py-2 ${earningsClass(row.earnings, masked)}`}>
                  {formatEarnings(row.earnings, masked)}
                </td>
                <td className={`whitespace-nowrap py-2 ${earningsClass(row.rate, masked)}`}>
                  {formatEarnings(row.rate, masked, true)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 0 && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mt-1 w-full text-muted-foreground"
          onClick={() => setDetailOpen(true)}
        >
          查看全部 {rows.length} 条收益明细
        </Button>
      )}
      {detailOpen && (
        <FundDailyEarningsDetailModal
          open={detailOpen}
          onOpenChange={setDetailOpen}
          title={`${selectedPeriod.label}收益明细`}
          series={details}
          masked={masked}
        />
      )}
    </div>
  );
}
