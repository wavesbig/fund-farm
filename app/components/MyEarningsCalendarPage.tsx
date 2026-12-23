'use client';

import { useMemo, useState, useEffect, useRef } from 'react';
import { isArray } from 'lodash';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { zhCN } from 'date-fns/locale/zh-CN';
import { Calendar, CalendarDayButton } from '@/components/ui/calendar';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { Button } from '@/components/ui/button';
import { cn, earningsClass, formatEarnings } from '@/lib/utils';
import { findDailyEarnings, mergeAllScopedDailyEarnings, type DailyEarningsItem } from '@/app/lib/dailyEarnings';
import {
  formatEarningsPeriod,
  groupEarningsByPeriod,
  summarizeEarnings,
  type EarningsPeriod
} from '@/app/lib/earningsPeriods';
import { isTradingDay } from '@/app/lib/tradingCalendar';
import { useTradingDay } from '@/app/hooks/useTradingDay';
import { useStorageStore } from '@/app/stores';
import { searchFunds } from '@/app/api/fund';
import { useIsMobile } from '@/app/hooks/useIsMobile';
import FitText from './FitText';

dayjs.locale('zh-cn');

const VIEWS = [
  { id: 'day', label: '按日' },
  { id: 'week', label: '按周' },
  { id: 'month', label: '按月' },
  { id: 'year', label: '按年' },
  { id: 'calendar', label: '日历' }
] as const;
const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

export interface MyEarningsCalendarPageProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  series?: DailyEarningsItem[];
  scopedDaily?: Record<string, DailyEarningsItem[]>;
  scopeLabel?: string;
  masked?: boolean;
  onGoHome?: () => void;
}

export default function MyEarningsCalendarPage({
  open,
  onOpenChange,
  series = [],
  scopedDaily,
  scopeLabel = '全部组合',
  masked,
  onGoHome
}: MyEarningsCalendarPageProps) {
  const isMobile = useIsMobile();
  const { today, yesterday, tradingDate, previousTradingDate, isTradingDay: marketIsTradingDay } = useTradingDay();
  const fundDailyEarnings = useStorageStore((state) => state.fundDailyEarnings);
  const funds = useStorageStore((state) => state.funds);
  const [view, setView] = useState<EarningsPeriod | 'calendar'>('day');
  const [calendarRate, setCalendarRate] = useState(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [resolvedNames, setResolvedNames] = useState<Record<string, string>>({});
  const [browsingMonth, setBrowsingMonth] = useState<string | null>(null);

  const records = useMemo(() => {
    if (!isArray(series)) return [];
    return series
      .filter(
        (row) =>
          row?.date &&
          row.date <= today &&
          Number.isFinite(row.earnings) &&
          dayjs(row.date).format('YYYY-MM-DD') === row.date
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [series, today]);
  const period = view === 'calendar' ? 'day' : view;
  const cursor = dayjs(browsingMonth || records[0]?.date || today).startOf('month');
  const pageUnit = period === 'day' ? 'month' : period === 'month' ? 'year' : null;
  const prefix = pageUnit === 'month' ? cursor.format('YYYY-MM') : pageUnit === 'year' ? cursor.format('YYYY') : '';
  const visibleRecords = records.filter((row) => row.date.startsWith(prefix));
  const rows = groupEarningsByPeriod(visibleRecords, period);
  const byDate = new Map(rows.map((row) => [row.start, row]));
  const total = summarizeEarnings(visibleRecords);
  const ytdRate = summarizeEarnings(records.filter((row) => row.date.startsWith(today.slice(0, 4)))).rate;
  const maxAmount = rows.reduce((max, row) => Math.max(max, Math.abs(row.earnings)), 0);
  const firstDay = records[records.length - 1]?.date;
  const canGoBack = pageUnit && cursor.isAfter(dayjs(firstDay), pageUnit);
  const canGoForward = pageUnit && cursor.isBefore(dayjs(today), pageUnit);

  function dayLabel(date: string) {
    if (date === today) return '今日';
    if (date === yesterday) return '昨日';
    if (date === tradingDate) return '最近交易日';
    if (date === previousTradingDate) return marketIsTradingDay ? '上一交易日' : '前一交易日';
    return '周' + WEEKDAY_LABELS[dayjs(date).day()];
  }

  function stepPage(direction: -1 | 1) {
    if (!pageUnit || (direction === -1 ? !canGoBack : !canGoForward)) return;
    const next = cursor.add(direction, pageUnit);
    setBrowsingMonth(next.isAfter(dayjs(today), 'month') ? today : next.format('YYYY-MM-DD'));
  }

  const selectedDateFunds = useMemo(() => {
    if (!selectedDate) return [];
    const dailyMap = scopedDaily ?? mergeAllScopedDailyEarnings(fundDailyEarnings);
    const list: { code: string; name: string; earnings: number; rate: number | null }[] = [];
    for (const [code, dates] of Object.entries(dailyMap)) {
      if (!isArray(dates)) continue;
      const item = findDailyEarnings(dates, selectedDate);
      if (!item) continue;
      const name = funds.find((fund) => fund.code === code)?.name || resolvedNames[code];
      list.push({ code, name, earnings: item.earnings, rate: summarizeEarnings([item]).rate });
    }
    return masked ? list : list.sort((a, b) => b.earnings - a.earnings);
  }, [selectedDate, scopedDaily, fundDailyEarnings, funds, resolvedNames, masked]);

  useEffect(() => {
    const unknownFunds = selectedDateFunds.filter((item) => !item.name);
    if (!unknownFunds.length) return;
    let cancelled = false;
    Promise.all(
      unknownFunds.map(async ({ code }) => {
        try {
          const results = await searchFunds(code);
          const found = results.find((fund) => fund.CODE === code);
          return [code, found?.NAME || found?.SHORTNAME || code];
        } catch {
          return [code, code];
        }
      })
    ).then((entries) => {
      if (!cancelled) setResolvedNames((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
    });
    return () => {
      cancelled = true;
    };
  }, [selectedDateFunds]);

  const current = selectedDate ? byDate.get(selectedDate) : total;
  const title = selectedDate ? selectedDate + ' 收益明细' : '我的收益';
  const Title = isMobile ? DrawerTitle : DialogTitle;
  const header = (
    <>
      {selectedDate && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="返回收益列表"
          onClick={() => setSelectedDate(null)}
        >
          <ChevronLeft aria-hidden />
        </Button>
      )}
      <Title className="shrink-0 text-[17px] font-semibold">{title}</Title>
      <span
        className={cn('truncate text-[13px] text-muted-foreground', selectedDate && 'max-[360px]:sr-only')}
        title={scopeLabel}
      >
        {scopeLabel}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="ml-auto shrink-0"
        aria-label="关闭"
        onClick={() => onOpenChange(false)}
      >
        <X aria-hidden />
      </Button>
    </>
  );

  const toolbar = (
    <div className="my-earnings-tabs" role="group" aria-label="收益视图">
      {VIEWS.map(({ id, label }) => (
        <button type="button" key={id} aria-pressed={view === id} onClick={() => setView(id)}>
          {id === 'calendar' && <CalendarDays size={15} aria-hidden />}
          {label}
        </button>
      ))}
    </div>
  );

  const pager = (
    <div className="my-earnings-period">
      {pageUnit ? (
        <>
          <button
            type="button"
            aria-label={pageUnit === 'month' ? '上个月' : '上一年'}
            disabled={!canGoBack}
            onClick={() => stepPage(-1)}
          >
            <ChevronLeft size={18} aria-hidden />
          </button>
          <strong aria-live="polite">{cursor.format(pageUnit === 'month' ? 'YYYY年M月' : 'YYYY年')}</strong>
          <button
            type="button"
            aria-label={pageUnit === 'month' ? '下个月' : '下一年'}
            disabled={!canGoForward}
            onClick={() => stepPage(1)}
          >
            <ChevronRight size={18} aria-hidden />
          </button>
        </>
      ) : (
        <strong>{period === 'week' ? '自然周 · 周一至周日' : '历年收益'}</strong>
      )}
      {view === 'calendar' ? (
        <div role="group" aria-label="日历显示" className="my-earnings-mode">
          <button type="button" aria-pressed={!calendarRate} onClick={() => setCalendarRate(false)}>
            金额
          </button>
          <button type="button" aria-pressed={calendarRate} onClick={() => setCalendarRate(true)}>
            收益率
          </button>
        </div>
      ) : (
        <span className="ml-auto text-[13px] text-muted-foreground">已记录 {total.days} 天</span>
      )}
    </div>
  );

  const summary = (
    <dl className="my-earnings-summary">
      <div>
        <dt>{selectedDate ? '当日收益（元）' : '合计收益（元）'}</dt>
        <dd className={earningsClass(current?.earnings, masked)}>{formatEarnings(current?.earnings, masked)}</dd>
      </div>
      <div>
        <dt>{selectedDate ? '当日收益率' : '区间收益率'}</dt>
        <dd className={earningsClass(current?.rate, masked)}>{formatEarnings(current?.rate, masked, true)}</dd>
      </div>
      {!selectedDate && (
        <div>
          <dt>今年以来收益率</dt>
          <dd className={earningsClass(ytdRate, masked)}>{formatEarnings(ytdRate, masked, true)}</dd>
        </div>
      )}
    </dl>
  );

  const earningsTable = (
    <table className="my-earnings-table" aria-label={VIEWS.find((option) => option.id === view)?.label + '收益明细'}>
      <thead>
        <tr>
          <th scope="col">{period === 'day' ? '日期' : '周期'}</th>
          {!masked && (
            <th scope="col" className="my-earnings-bar-column">
              盈亏对比
            </th>
          )}
          <th scope="col">收益（元）</th>
          <th scope="col">收益率</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const label = formatEarningsPeriod(row, period, period !== 'week');
          return (
            <tr key={row.start}>
              <td>
                {period === 'day' ? (
                  <button
                    type="button"
                    className="my-earnings-detail-link"
                    aria-label={row.start + ' ' + dayLabel(row.start) + ' 查看基金明细'}
                    onClick={() => setSelectedDate(row.start)}
                  >
                    {label}
                    <small>{dayLabel(row.start)}</small>
                    <ChevronRight size={14} aria-hidden />
                  </button>
                ) : (
                  <div>
                    {label}
                    <small>{row.days} 天</small>
                  </div>
                )}
              </td>
              {!masked && (
                <td className="my-earnings-bar-column" aria-hidden>
                  <div className="my-earnings-bar">
                    {earningsClass(row.earnings) && (
                      <span
                        className={earningsClass(row.earnings)}
                        style={{ width: (Math.abs(row.earnings) / maxAmount) * 50 + '%' }}
                      />
                    )}
                  </div>
                </td>
              )}
              <td className={earningsClass(row.earnings, masked)}>{formatEarnings(row.earnings, masked)}</td>
              <td className={earningsClass(row.rate, masked)}>{formatEarnings(row.rate, masked, true)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  const details = selectedDateFunds.length ? (
    <table className="my-earnings-table" aria-label={selectedDate + '基金收益明细'}>
      <thead>
        <tr>
          <th scope="col">基金</th>
          <th scope="col">收益（元）</th>
          <th scope="col">收益率</th>
        </tr>
      </thead>
      <tbody>
        {selectedDateFunds.map((item) => (
          <tr key={item.code}>
            <td>
              {item.name || item.code}
              {item.name && item.name !== item.code && <small>{item.code}</small>}
            </td>
            <td className={earningsClass(item.earnings, masked)}>{formatEarnings(item.earnings, masked)}</td>
            <td className={earningsClass(item.rate, masked)}>{formatEarnings(item.rate, masked, true)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  ) : (
    <p className="my-earnings-empty">当天没有基金明细</p>
  );

  const calendar = (
    <Calendar
      mode="single"
      today={dayjs(today).toDate()}
      month={cursor.toDate()}
      onMonthChange={(date) => setBrowsingMonth(dayjs(date).format('YYYY-MM-DD'))}
      startMonth={dayjs(firstDay).toDate()}
      endMonth={dayjs(today).toDate()}
      showOutsideDays={false}
      hideNavigation
      locale={zhCN}
      formatters={{ formatWeekdayName: (date) => WEEKDAY_LABELS[date.getDay()] }}
      className="w-full bg-transparent p-0"
      classNames={{
        root: 'w-full',
        months: 'w-full',
        month: 'w-full gap-2',
        month_grid: 'w-full',
        month_caption: 'hidden',
        nav: 'hidden',
        weekdays: 'flex gap-1',
        weekday: 'flex-1 text-[13px] font-normal text-muted-foreground select-none',
        week: 'mt-1 flex w-full gap-1',
        day: 'group/day relative h-14 min-w-0 flex-1 p-0 text-center select-none',
        today: 'bg-transparent text-inherit',
        disabled: 'text-muted-foreground'
      }}
      disabled={(date) => !byDate.has(dayjs(date).format('YYYY-MM-DD'))}
      onSelect={(date) => date && setSelectedDate(dayjs(date).format('YYYY-MM-DD'))}
      components={{
        DayButton: ({ children, modifiers, day, ...props }) => {
          const date = dayjs(day.date);
          const key = date.format('YYYY-MM-DD');
          const item = byDate.get(key);
          const value = calendarRate ? item?.rate : item?.earnings;
          const closed = key === today ? !marketIsTradingDay : !isTradingDay(date);
          const amount = item ? formatEarnings(value, masked, calendarRate) : closed ? '休市' : '—';
          const label = key > today ? '' : amount;
          return (
            <CalendarDayButton
              day={day}
              modifiers={modifiers}
              {...props}
              aria-label={key + ' ' + label}
              className={cn('my-earnings-calendar-cell', earningsClass(value, masked), modifiers.today && 'is-today')}
            >
              <span>{modifiers.today ? '今' : children}</span>
              <FitText maxFontSize={isMobile ? 11 : 12} minFontSize={8}>
                {label}
              </FitText>
            </CalendarDayButton>
          );
        }
      }}
    />
  );

  const body = (
    <div className="my-earnings-drawer-inner">
      {!selectedDate && toolbar}
      {records.length ? (
        <>
          {!selectedDate && pager}
          {summary}
          <div
            key={selectedDate || view + prefix}
            className="my-earnings-scroll"
            onTouchStart={(event) => {
              const touch = event.touches[0];
              touchStart.current = { x: touch.clientX, y: touch.clientY };
            }}
            onTouchEnd={(event) => {
              const start = touchStart.current;
              if (!start || selectedDate || !pageUnit) return;
              const touch = event.changedTouches[0];
              const dx = touch.clientX - start.x;
              if (Math.abs(dx) > 72 && Math.abs(dx) > Math.abs(touch.clientY - start.y)) stepPage(dx > 0 ? -1 : 1);
            }}
          >
            {selectedDate ? (
              details
            ) : view === 'calendar' ? (
              calendar
            ) : rows.length ? (
              earningsTable
            ) : (
              <p className="my-earnings-empty">本期暂无收益记录</p>
            )}
          </div>
          {!selectedDate && <p className="my-earnings-note">仅统计已记录的净值日，收益率按日复合计算。</p>}
        </>
      ) : (
        <div className="my-earnings-empty">
          <p>暂无收益记录</p>
          <p>添加持仓后，净值更新时会自动记录收益。</p>
          {onGoHome && (
            <Button type="button" variant="outline" onClick={onGoHome}>
              返回首页
            </Button>
          )}
        </div>
      )}
    </div>
  );

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent
          className="my-earnings-drawer-content"
          defaultHeight="90vh"
          maxHeight="96vh"
          minHeight="48vh"
          aria-describedby={undefined}
        >
          <DrawerHeader className="my-earnings-header">{header}</DrawerHeader>
          {body}
        </DrawerContent>
      </Drawer>
    );
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="my-earnings-drawer-content" aria-describedby={undefined}>
        <DialogHeader className="my-earnings-header">{header}</DialogHeader>
        {body}
      </DialogContent>
    </Dialog>
  );
}
