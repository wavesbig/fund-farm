import { useEffect, useState } from 'react';
import { isEqual } from 'lodash';
import { fetchShanghaiIndexDate } from '../api/fund';
import { nowInTz } from '../lib/fundHelpers';
import {
  getTradingDayContext,
  isHolidaysLoaded,
  loadHolidaysForYears,
  type TradingDayContext
} from '../lib/tradingCalendar';

export type UseTradingDayReturn = TradingDayContext;

export function useTradingDay(): UseTradingDayReturn {
  const [context, setContext] = useState(() => getTradingDayContext());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let revision = 0;

    const refresh = async () => {
      const request = ++revision;
      const now = nowInTz();
      clearTimeout(timer);
      const untilMidnight = now.endOf('day').diff(now) + 1;
      timer = setTimeout(refresh, Math.min(30 * 60_000, untilMidnight));

      // 元旦期间还要回溯去年最后两个交易日。跨日立即切换，旧请求返回时丢弃。
      const years = [now.year(), now.subtract(1, 'month').year()];
      if (years.some((year) => !isHolidaysLoaded(year))) {
        const current = getTradingDayContext(now);
        setContext((prev) => (prev.today === current.today ? prev : current));
        await loadHolidaysForYears(years);
        if (request !== revision) return;
      }

      // 仅在日历不可用且开盘半小时后参考指数，避免盘前或指数行情延迟造成误判。
      const needsIndex = !isHolidaysLoaded(now.year()) && now.hour() >= 10;
      const indexDate = needsIndex ? await fetchShanghaiIndexDate().catch(() => null) : null;
      if (request !== revision) return;
      const next = getTradingDayContext(now, indexDate);
      setContext((prev) => (isEqual(prev, next) ? prev : next));
    };

    const resume = () => {
      if (!document.hidden) refresh();
    };
    refresh();
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pageshow', resume);
    return () => {
      revision++;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('pageshow', resume);
    };
  }, []);

  return context;
}
