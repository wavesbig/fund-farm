import assert from 'node:assert/strict';
import test from 'node:test';
import { getHoldingSnapshot, getNavEarnings } from '../app/lib/holdingEarnings.ts';

const date = '2026-12-18';
const holding = { share: 100, cost: 1.2, firstPurchaseDate: '2026-12-01' };

test('建仓日不享受当日涨跌，加仓日按原有份额计算，仅使用同一账本的实际交易', () => {
  const trades = [
    { type: 'buy', date, share: 30 },
    { type: 'buy', date, share: 80, groupId: 'other' },
    { type: 'sell', date, share: 20, isHistoryOnly: true }
  ];
  const before = getHoldingSnapshot(holding, [], [], null, holding.firstPurchaseDate);
  assert.equal(before.openingShares, 0);
  const addition = getHoldingSnapshot({ share: 130 }, trades, [], null, date);
  assert.equal(addition.openingShares, 100);
  const sale = getHoldingSnapshot(holding, [{ type: 'sell', date, share: 10 }], [], null, date);
  assert.equal(sale.openingShares, 110);
});

test('从加仓、减仓流水倒推期初成本，缺少买入金额时保持未知', () => {
  const added = { type: 'buy', date, share: 100, amount: 300 };
  const afterBuy = { ...holding, share: 200, cost: 2 };
  assert.equal(getHoldingSnapshot(afterBuy, [added], [], null, date).openingCost, 100);
  const sale = { type: 'sell', date: '2026-12-21', share: 50 };
  const afterSell = { ...afterBuy, share: 150 };
  const original = getHoldingSnapshot(afterSell, [added, sale], [], null, date);
  assert.equal(original.openingShares, 100);
  assert.equal(original.openingCost, 100);
  const missing = getHoldingSnapshot(afterBuy, [{ ...added, amount: null }], [], null, date);
  assert.equal(missing.openingCost, null);
});

test('红利再投只从下一净值日起计入份额，现金分红与再投除息日收益相同', () => {
  const dividends = [{ date, dividend: 0.1, nav: 1 }];
  const nextDate = '2026-12-21';
  const exDate = getHoldingSnapshot(holding, [], dividends, null, date);
  assert.equal(exDate.openingShares, 100);
  assert.equal(exDate.currentShares, 110);
  assert.equal(getNavEarnings(1, 1.1, 0, exDate), 0);
  const next = getHoldingSnapshot(holding, [], dividends, null, nextDate);
  assert.equal(next.openingShares, 110);
  assert.equal(getNavEarnings(1.1, 1, 10, next).toFixed(2), '11.00');
  const cash = getHoldingSnapshot({ ...holding, dividendMethod: 'cash' }, [], dividends, null, date);
  assert.equal(cash.currentShares, 100);
  assert.equal(cash.dividendCash, 10);
  assert.equal(getNavEarnings(1, 1.1, 0, cash), 0);
});

test('净值涨幅缺失、无效、零涨幅分别处理', () => {
  const snapshot = getHoldingSnapshot(holding, [], [], null, date);
  for (const invalid of [null, '', ' ', Infinity, -100]) {
    assert.equal(getNavEarnings(1, null, invalid, snapshot), null);
  }
  assert.equal(getNavEarnings(1, null, 0, snapshot), 0);
  assert.equal(getNavEarnings(1.1, null, '10', snapshot).toFixed(2), '10.00');
});
