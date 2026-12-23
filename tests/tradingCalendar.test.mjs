import assert from 'node:assert/strict';
import test from 'node:test';
import dayjs from 'dayjs';
import timezone from 'dayjs/plugin/timezone.js';
import { getFundProfitSource, getTradingDayContext } from '../app/lib/tradingCalendar.ts';

dayjs.extend(timezone);

test('跨北京时间零点，元旦显示上年末收益，调休周日仍休市', () => {
  assert.equal(getTradingDayContext(dayjs('2025-12-31T15:59:59Z')).today, '2025-12-31');
  assert.deepEqual(getTradingDayContext(dayjs('2025-12-31T16:00:00Z').tz('Asia/Shanghai')), {
    today: '2026-01-01',
    yesterday: '2025-12-31',
    tradingDate: '2025-12-31',
    previousTradingDate: '2025-12-30',
    isTradingDay: false,
    isYesterdayTradingDay: true
  });
  const sunday = getTradingDayContext(dayjs('2026-01-04T12:00:00+08:00'));
  assert.equal(sunday.tradingDate, '2025-12-31');
  assert.equal(sunday.isYesterdayTradingDay, false);
});

test('春节后首个交易日使用已公布的休市表，忽略延迟的指数行情', () => {
  const first = getTradingDayContext(dayjs('2026-02-24T10:00:00+08:00'), '20260213');
  assert.equal(first.isTradingDay, true);
  assert.equal(first.previousTradingDate, '2026-02-13');
  assert.equal(first.isYesterdayTradingDay, false);
  assert.equal(getTradingDayContext(dayjs('2024-02-09T12:00:00+08:00')).tradingDate, '2024-02-08');
});

test('无日历时用指数补齐交易日，同时校正前一交易日', () => {
  const context = getTradingDayContext(dayjs('2030-10-03T12:00:00+08:00'), '20300930');
  assert.equal(context.isTradingDay, false);
  assert.equal(context.isYesterdayTradingDay, false);
  assert.equal(context.tradingDate, '2030-09-30');
  assert.equal(context.previousTradingDate, '2030-09-27');
});

test('收益只归属目标交易日，已确认净值优先，估算缺值与零涨跌区分', () => {
  const date = '2026-02-24';
  const fund = { jzrq: '2026-02-13', dwjz: '1.2', gztime: date + ' 10:30', gsz: '1.2', gszzl: 0, confirmDays: 2 };
  assert.equal(getFundProfitSource(fund, date), 'estimated');
  assert.equal(getFundProfitSource({ ...fund, jzrq: date }, date), 'confirmed');
  assert.equal(getFundProfitSource({ ...fund, noValuation: true }, date), null);
  assert.equal(getFundProfitSource({ ...fund, gszzl: ' ' }, date), null);
  assert.equal(getFundProfitSource({ ...fund, gsz: null }, date), null);
  assert.equal(getFundProfitSource(fund, '2026-02-25'), null);
});
