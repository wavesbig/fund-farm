'use client';

import type { HeaderContext } from '@tanstack/react-table';
import { PROFIT_COLUMN_LABELS } from '@/app/constants';
import { earningsClass } from '@/lib/utils';
import FitText from '../FitText';

export function ProfitHeader({ table, column }: HeaderContext<any, unknown>) {
  const row = table.options.data[0];
  const field = column.id;
  const label = row?.[field + 'Label'] || PROFIT_COLUMN_LABELS[field];
  const date = row?.[field + 'Date'];
  return (
    <span className="inline-flex flex-col items-end leading-tight">
      {label}
      {date && (
        <time className="mt-0.5 text-[11px] font-normal tabular-nums" dateTime={date} title={date}>
          {date.slice(5)}
        </time>
      )}
    </span>
  );
}

interface ProfitCellProps {
  row: Record<string, any>;
  field: 'todayProfit' | 'yesterdayProfit' | 'holdingProfit' | 'estimateProfit';
  masked: boolean;
}

export function ProfitCell({ row, field, masked }: ProfitCellProps) {
  const amount = row[field];
  const value = row[field + 'Value'];
  if (!Number.isFinite(value) || !amount) return <span className="text-muted-foreground">—</span>;
  if (masked) return <span className="mask-text">******</span>;

  const percent = row[field + 'Percent'];
  const rate = field === 'yesterdayProfit' ? row.yesterdaySecondLinePctValue : value;
  const estimated = field === 'todayProfit' && row.isEstimatedProfit;
  return (
    <div className="w-full min-w-0 text-right leading-snug tabular-nums">
      <FitText maxFontSize={15} minFontSize={8} className={`font-semibold ${earningsClass(value)}`}>
        {amount}
      </FitText>
      {(percent || estimated) && (
        <FitText maxFontSize={12} minFontSize={8} className={`font-medium ${earningsClass(rate)}`}>
          {estimated && (
            <span className="mr-1 text-muted-foreground" title="估算收益">
              估
            </span>
          )}
          {percent}
        </FitText>
      )}
    </div>
  );
}
