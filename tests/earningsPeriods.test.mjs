import assert from 'node:assert/strict';
import test from 'node:test';
import { formatEarningsPeriod, groupEarningsByPeriod, summarizeEarnings } from '../app/lib/earningsPeriods.ts';

const records = [
  { date: '2024-12-30', earnings: 20, baseCostAmount: 1000 },
  { date: '2024-12-31', earnings: 0, rate: 0 },
  { date: '2025-01-02', earnings: -10, rate: -1 },
  { date: '2025-01-06', earnings: 15, rate: 1.5 },
  { date: '2025-02-05', earnings: -2, rate: -0.2 }
];

test('跨年周按周一至周日合并，按已记录天数复合收益率', () => {
  const weeks = groupEarningsByPeriod(records, 'week');
  assert.equal(weeks.length, 3);
  assert.deepEqual(weeks[2], { start: '2024-12-30', end: '2025-01-05', earnings: 10, rate: 0.98, days: 3 });
  assert.equal(formatEarningsPeriod(weeks[2], 'week'), '2024.12.30–2025.01.05');
});

test('按日保留实际零收益，月度和年度从新到旧按自然周期汇总', () => {
  const amounts = (period) => groupEarningsByPeriod(records, period).map((row) => row.earnings);
  assert.deepEqual(amounts('day'), [-2, 15, -10, 0, 20]);
  assert.deepEqual(amounts('month'), [-2, 5, 20]);
  assert.deepEqual(amounts('year'), [3, 20]);
});

test('空区间与零收益分开，成本为零或缺失时只汇总金额', () => {
  assert.deepEqual(summarizeEarnings([]), { earnings: null, rate: null, days: 0 });
  assert.deepEqual(summarizeEarnings([records[1]]), { earnings: 0, rate: 0, days: 1 });
  for (const baseCostAmount of [0, undefined]) {
    const missingRate = { date: '2024-12-31', earnings: -5, baseCostAmount };
    assert.deepEqual(summarizeEarnings([records[0], missingRate]), { earnings: 15, rate: null, days: 2 });
  }
});
