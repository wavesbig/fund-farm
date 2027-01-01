import isNil from 'lodash/isNil.js';
import isNumber from 'lodash/isNumber.js';
import type {
  CapitalFlowStructure,
  HotSectorItem,
  MarketBreadthStats,
  MarketLimitStats,
  MarketSentimentBreakdown,
  SectorPeriod,
  SentimentLevel
} from './types.ts';

function toValidNumber(val: unknown): number | null {
  if (isNil(val)) return null;
  const n = isNumber(val) ? val : Number(val);
  return Number.isFinite(n) ? n : null;
}

export function clampScore(value: number, min = 0, max = 100): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function roundNum(value: number, digits = 2): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * 将数值线性映射到 [0, 100]
 */
export function linearMapScore(value: number, minVal: number, maxVal: number): number {
  if (!Number.isFinite(value) || maxVal === minVal) return 50;
  const ratio = (value - minVal) / (maxVal - minVal);
  return roundNum(clampScore(ratio * 100), 1);
}

export interface SentimentModelInput {
  breadth: MarketBreadthStats | null;
  limitStats: MarketLimitStats | null;
  mainNetRatio: number | null;
  vsAvg5dTurnoverRatio: number | null;
  coreIndicesAvgPct: number | null;
}

export interface SentimentModelOutput {
  score: number;
  level: SentimentLevel;
  label: string;
  summary: string;
  breakdown: MarketSentimentBreakdown;
}

export function classifySentimentLevel(score: number): { level: SentimentLevel; label: string } {
  if (score <= 20) return { level: 'ice', label: '极寒冰点' };
  if (score <= 40) return { level: 'cold', label: '偏冷谨慎' };
  if (score <= 60) return { level: 'neutral', label: '中性震荡' };
  if (score <= 80) return { level: 'warm', label: '偏暖活跃' };
  return { level: 'hot', label: '亢奋过热' };
}

/**
 * 市场情绪温度计（0-100 加权模型）
 * - 广度（上涨家数占比）: 30%
 * - 涨跌停与封板率赚钱效应: 25%
 * - 两市主力净占比态度: 20%
 * - 成交量能相对5日均量活跃度: 15%
 * - 核心宽基涨跌幅强弱: 10%
 *
 * 任一子维度因上游超时缺失时，自动按其余有效维度重归一化权重。
 */
export function computeMarketSentiment(input: SentimentModelInput): SentimentModelOutput {
  const { breadth, limitStats, mainNetRatio, vsAvg5dTurnoverRatio, coreIndicesAvgPct } = input;

  // 1. 市场广度分：上涨家数占比 15% -> 0分，50% -> 50分，85% -> 100分
  const breadthScore = breadth && breadth.totalCount > 0 ? linearMapScore(breadth.upRatio, 15, 85) : null;

  // 2. 涨跌停与封板率分
  let limitScore: number | null = null;
  if (limitStats) {
    const up = Math.max(0, limitStats.limitUpCount);
    const down = Math.max(0, limitStats.limitDownCount);
    const totalLd = up + down;
    const upDownScore = totalLd > 0 ? linearMapScore((up / totalLd) * 100, 15, 92) : 50;
    const sealScore = !isNil(limitStats.sealRate) ? linearMapScore(limitStats.sealRate, 40, 88) : 50;
    const heightScore = linearMapScore(limitStats.maxConsecutiveBoards, 1, 7);
    const countBoost = linearMapScore(up, 15, 110);
    limitScore = roundNum(clampScore(upDownScore * 0.4 + sealScore * 0.25 + countBoost * 0.2 + heightScore * 0.15), 1);
  }

  // 3. 主力资金态度分：主力净占比 -4% -> 0分，0% -> 50分，+4% -> 100分
  const validMainRatio = toValidNumber(mainNetRatio);
  const flowScore = !isNil(validMainRatio) ? linearMapScore(validMainRatio, -4, 4) : null;

  // 4. 量能活跃度分：相对5日均量 -30% -> 15分，0% -> 55分，+35% -> 100分
  const validVolRatio = toValidNumber(vsAvg5dTurnoverRatio);
  const volumeScore = !isNil(validVolRatio) ? linearMapScore(validVolRatio, -35, 35) : null;

  // 5. 核心宽基强弱分：均值 -2.5% -> 0分，0% -> 50分，+2.5% -> 100分
  const validIndexPct = toValidNumber(coreIndicesAvgPct);
  const indexScore = !isNil(validIndexPct) ? linearMapScore(validIndexPct, -2.5, 2.5) : null;

  const weightedParts: Array<{ score: number | null; weight: number }> = [
    { score: breadthScore, weight: 0.3 },
    { score: limitScore, weight: 0.25 },
    { score: flowScore, weight: 0.2 },
    { score: volumeScore, weight: 0.15 },
    { score: indexScore, weight: 0.1 }
  ];

  let totalWeight = 0;
  let weightedSum = 0;
  for (const part of weightedParts) {
    if (!isNil(part.score)) {
      weightedSum += part.score * part.weight;
      totalWeight += part.weight;
    }
  }

  const score = totalWeight > 0 ? Math.round(clampScore(weightedSum / totalWeight)) : 50;
  const { level, label } = classifySentimentLevel(score);

  const summaryParts: string[] = [];
  if (breadth && breadth.totalCount > 0) {
    if (breadth.upRatio >= 70) {
      summaryParts.push(`全市场普涨（上涨占比 ${roundNum(breadth.upRatio, 1)}%）`);
    } else if (breadth.upRatio <= 30) {
      summaryParts.push(`全市场普跌承压（上涨占比仅 ${roundNum(breadth.upRatio, 1)}%）`);
    } else {
      summaryParts.push(`个股结构分化（涨 ${breadth.upCount} / 跌 ${breadth.downCount}）`);
    }
  }

  if (limitStats) {
    const sealText = !isNil(limitStats.sealRate) ? `，封板率 ${roundNum(limitStats.sealRate, 1)}%` : '';
    summaryParts.push(`涨停 ${limitStats.limitUpCount} 家 / 跌停 ${limitStats.limitDownCount} 家${sealText}`);
  }

  if (!isNil(validMainRatio)) {
    if (validMainRatio >= 1) {
      summaryParts.push('主力资金积极净流入');
    } else if (validMainRatio <= -1) {
      summaryParts.push('主力资金呈净流出态势');
    } else {
      summaryParts.push('主力资金博弈相对均衡');
    }
  }

  const summary = summaryParts.length > 0 ? `${summaryParts.join('，')}。` : '当前处于非交易时段或行情数据加载中。';

  return {
    score,
    level,
    label,
    summary,
    breakdown: {
      breadthScore,
      limitScore,
      flowScore,
      volumeScore,
      indexScore
    }
  };
}

/**
 * 板块综合热度模型（0-100）
 * 结合周期涨跌幅、周期主力净流入占比与金额、板块内上涨广度、以及当日涨停聚集数
 */
export function computeSectorHotScore(
  sector: Pick<
    HotSectorItem,
    | 'changePct1d'
    | 'changePct5d'
    | 'changePct10d'
    | 'mainNetInflow1d'
    | 'mainNetRatio1d'
    | 'mainNetInflow5d'
    | 'mainNetRatio5d'
    | 'mainNetInflow10d'
    | 'mainNetRatio10d'
    | 'upCount'
    | 'downCount'
    | 'limitUpCount'
  >,
  period: SectorPeriod = '1d'
): number {
  const pct = period === '5d' ? sector.changePct5d : period === '10d' ? sector.changePct10d : sector.changePct1d;
  const netRatio =
    period === '5d' ? sector.mainNetRatio5d : period === '10d' ? sector.mainNetRatio10d : sector.mainNetRatio1d;
  const netInflow =
    period === '5d' ? sector.mainNetInflow5d : period === '10d' ? sector.mainNetInflow10d : sector.mainNetInflow1d;

  const pctRange = period === '10d' ? [-10, 18] : period === '5d' ? [-7, 12] : [-4, 7];
  const inflowRangeYi = period === '10d' ? [-80, 120] : period === '5d' ? [-50, 80] : [-20, 45];
  const ratioRange = period === '10d' ? [-3, 5] : period === '5d' ? [-4, 6] : [-6, 9];

  const pctScore = !isNil(pct) ? linearMapScore(pct, pctRange[0], pctRange[1]) : null;

  let flowScore: number | null = null;
  const inflowYi = !isNil(netInflow) ? netInflow / 1e8 : null;
  if (!isNil(netRatio) && !isNil(inflowYi)) {
    const rScore = linearMapScore(netRatio, ratioRange[0], ratioRange[1]);
    const aScore = linearMapScore(inflowYi, inflowRangeYi[0], inflowRangeYi[1]);
    flowScore = roundNum(rScore * 0.55 + aScore * 0.45, 1);
  } else if (!isNil(netRatio)) {
    flowScore = linearMapScore(netRatio, ratioRange[0], ratioRange[1]);
  } else if (!isNil(inflowYi)) {
    flowScore = linearMapScore(inflowYi, inflowRangeYi[0], inflowRangeYi[1]);
  }

  const totalMembers = Math.max(0, sector.upCount) + Math.max(0, sector.downCount);
  const breadthScore = totalMembers > 0 ? linearMapScore((sector.upCount / totalMembers) * 100, 15, 92) : null;

  const limitScore = period === '1d' ? linearMapScore(sector.limitUpCount || 0, 0, 8) : null;

  const parts: Array<{ score: number | null; weight: number }> = [
    { score: pctScore, weight: 0.4 },
    { score: flowScore, weight: 0.35 },
    { score: breadthScore, weight: 0.15 },
    { score: limitScore, weight: 0.1 }
  ];

  let wSum = 0;
  let vSum = 0;
  for (const p of parts) {
    if (!isNil(p.score)) {
      vSum += p.score * p.weight;
      wSum += p.weight;
    }
  }

  return wSum > 0 ? Math.round(clampScore(vSum / wSum)) : 50;
}

/**
 * 生成资金结构一句话定性标签
 */
export function buildCapitalFlowVerdict(
  structure: Pick<CapitalFlowStructure, 'mainNetInflow' | 'mainNetRatio' | 'superLargeNetInflow' | 'smallNetInflow'>
): string {
  const mainYi = structure.mainNetInflow / 1e8;
  const superYi = structure.superLargeNetInflow / 1e8;
  const smallYi = structure.smallNetInflow / 1e8;

  if (mainYi >= 150) {
    return superYi > 0 ? '主力大幅净流入，超大单主导做多' : '主力显著净流入，大单持续吸筹';
  }
  if (mainYi >= 30) {
    return '主力温和净流入，场内承接较稳';
  }
  if (mainYi <= -200) {
    return smallYi > 0 ? '主力大幅净流出，小单逆势接盘' : '主力显著流出，短线兑现压力较大';
  }
  if (mainYi <= -30) {
    return smallYi > 0 ? '主力小幅净流出，散户小单回流' : '主力温和净流出，资金趋于谨慎';
  }
  return '多空资金拉锯，主力流向相对均衡';
}
