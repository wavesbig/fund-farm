import assert from 'node:assert/strict';
import test from 'node:test';
import { isNoiseConceptName, normalizeSectorName } from '../app/lib/market/noiseFilter.ts';
import {
  buildCapitalFlowVerdict,
  classifySentimentLevel,
  computeMarketSentiment,
  computeSectorHotScore
} from '../app/lib/market/sentimentModel.ts';

test('概念噪音过滤器准确剔除非产业标签并保留真实产业主线', () => {
  assert.equal(isNoiseConceptName('融资融券'), true);
  assert.equal(isNoiseConceptName('深股通'), true);
  assert.equal(isNoiseConceptName('HS300_'), true);
  assert.equal(isNoiseConceptName('昨日涨停_含一字'), true);
  assert.equal(isNoiseConceptName('机构重仓'), true);
  assert.equal(isNoiseConceptName('广东板块'), true);

  assert.equal(isNoiseConceptName('人工智能'), false);
  assert.equal(isNoiseConceptName('商业航天'), false);
  assert.equal(isNoiseConceptName('固态电池'), false);
  assert.equal(isNoiseConceptName('低空经济'), false);
  assert.equal(isNoiseConceptName('CPO概念'), false);
});

test('板块名称归一化去除罗马数字与尾部下划线', () => {
  assert.equal(normalizeSectorName('IT服务Ⅱ'), 'IT服务');
  assert.equal(normalizeSectorName('横向通用软件Ⅲ'), '横向通用软件');
  assert.equal(normalizeSectorName('中证500_'), '中证500');
  assert.equal(normalizeSectorName(' 半导体 '), '半导体');
});

test('市场情绪温度计在普涨放量场景下给出偏暖/亢奋高分', () => {
  const result = computeMarketSentiment({
    breadth: { upCount: 4484, downCount: 697, flatCount: 115, totalCount: 5296, upRatio: 84.7 },
    limitStats: {
      limitUpCount: 95,
      limitDownCount: 6,
      brokenBoardCount: 15,
      sealRate: 86.4,
      maxConsecutiveBoards: 6,
      topLimitUpSectors: [{ name: '软件开发', count: 12 }]
    },
    mainNetRatio: 2.8,
    vsAvg5dTurnoverRatio: 22,
    coreIndicesAvgPct: 1.9
  });

  assert.ok(result.score >= 81, `预期亢奋过热高分，实际为 ${result.score}`);
  assert.equal(result.level, 'hot');
  assert.equal(result.label, '亢奋过热');
  assert.match(result.summary, /全市场普涨/);
});

test('市场情绪温度计在普跌冰点场景下给出极寒/偏冷低分', () => {
  const result = computeMarketSentiment({
    breadth: { upCount: 520, downCount: 4680, flatCount: 90, totalCount: 5290, upRatio: 9.8 },
    limitStats: {
      limitUpCount: 12,
      limitDownCount: 68,
      brokenBoardCount: 25,
      sealRate: 32.4,
      maxConsecutiveBoards: 2,
      topLimitUpSectors: []
    },
    mainNetRatio: -3.9,
    vsAvg5dTurnoverRatio: -28,
    coreIndicesAvgPct: -2.4
  });

  assert.ok(result.score <= 20, `预期冰点低分，实际为 ${result.score}`);
  assert.equal(result.level, 'ice');
  assert.equal(result.label, '极寒冰点');
});

test('市场情绪温度计在部分上游降级缺失时自动重归一化而不崩塌', () => {
  const result = computeMarketSentiment({
    breadth: { upCount: 3600, downCount: 1500, flatCount: 100, totalCount: 5200, upRatio: 69.2 },
    limitStats: null,
    mainNetRatio: 1.5,
    vsAvg5dTurnoverRatio: null,
    coreIndicesAvgPct: 1.1
  });

  assert.equal(result.breakdown.limitScore, null);
  assert.equal(result.breakdown.volumeScore, null);
  assert.ok(result.score >= 65 && result.score <= 85, `重归一化得分应合理，实际为 ${result.score}`);
  assert.equal(classifySentimentLevel(50).level, 'neutral');
});

test('板块综合热度区分多周期并给放量领涨板块更高分', () => {
  const strongSector = {
    changePct1d: 6.1,
    changePct5d: 10.5,
    changePct10d: 14.2,
    mainNetInflow1d: 134e8,
    mainNetRatio1d: 7.3,
    mainNetInflow5d: 126e8,
    mainNetRatio5d: 4.1,
    mainNetInflow10d: 95e8,
    mainNetRatio10d: 2.2,
    upCount: 348,
    downCount: 8,
    limitUpCount: 10
  };
  const weakSector = {
    changePct1d: -1.8,
    changePct5d: -4.2,
    changePct10d: -6.5,
    mainNetInflow1d: -18e8,
    mainNetRatio1d: -4.5,
    mainNetInflow5d: -45e8,
    mainNetRatio5d: -3.1,
    mainNetInflow10d: -72e8,
    mainNetRatio10d: -2.8,
    upCount: 5,
    downCount: 45,
    limitUpCount: 0
  };

  const strong1d = computeSectorHotScore(strongSector, '1d');
  const weak1d = computeSectorHotScore(weakSector, '1d');
  const strong5d = computeSectorHotScore(strongSector, '5d');

  assert.ok(strong1d >= 85, `强势板块1日热度应高，实际 ${strong1d}`);
  assert.ok(weak1d <= 25, `弱势板块1日热度应低，实际 ${weak1d}`);
  assert.ok(strong5d >= 80, `强势板块5日热度应高，实际 ${strong5d}`);
});

test('资金结构定性文案正确区分主力吸筹与小单接盘', () => {
  assert.match(
    buildCapitalFlowVerdict({
      mainNetInflow: 220e8,
      mainNetRatio: 2.1,
      superLargeNetInflow: 180e8,
      smallNetInflow: -120e8
    }),
    /主力大幅净流入/
  );
  assert.match(
    buildCapitalFlowVerdict({
      mainNetInflow: -260e8,
      mainNetRatio: -2.5,
      superLargeNetInflow: -190e8,
      smallNetInflow: 160e8
    }),
    /小单逆势接盘/
  );
});
