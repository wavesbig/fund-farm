export type SentimentLevel = 'ice' | 'cold' | 'neutral' | 'warm' | 'hot';

export type SectorCategory = 'industry_l1' | 'industry_l2' | 'concept';

export type SectorPeriod = '1d' | '5d' | '10d';

export type SectorSortKey = 'hot' | 'change_pct' | 'net_inflow' | 'net_ratio';

export interface MarketSentimentBreakdown {
  breadthScore: number | null;
  limitScore: number | null;
  flowScore: number | null;
  volumeScore: number | null;
  indexScore: number | null;
}

export interface MarketBreadthStats {
  upCount: number;
  downCount: number;
  flatCount: number;
  totalCount: number;
  upRatio: number;
}

export interface LimitUpSectorBucket {
  name: string;
  count: number;
}

export interface MarketLimitStats {
  limitUpCount: number;
  limitDownCount: number;
  brokenBoardCount: number;
  sealRate: number | null;
  maxConsecutiveBoards: number;
  topLimitUpSectors: LimitUpSectorBucket[];
}

export interface MarketTurnoverStats {
  totalAmount: number;
  shAmount: number;
  szAmount: number;
  bjAmount: number;
  estimatedFullDayAmount: number | null;
  vsAvg5dRatio: number | null;
}

export interface MarketStyleComparison {
  largeCapAvgPct: number | null;
  growthAvgPct: number | null;
  leader: 'large_cap' | 'growth' | 'balanced';
}

export interface MarketSentimentOverview {
  asOf: string;
  tradeDate: string;
  isTradingSession: boolean;
  sessionLabel: string;
  score: number;
  level: SentimentLevel;
  label: string;
  summary: string;
  breakdown: MarketSentimentBreakdown;
  breadth: MarketBreadthStats;
  limitStats: MarketLimitStats | null;
  turnover: MarketTurnoverStats;
  styleComparison: MarketStyleComparison;
  mainNetInflow: number | null;
  mainNetRatio: number | null;
  degradedSources: string[];
}

export interface CapitalFlowStructure {
  mainNetInflow: number;
  mainNetRatio: number;
  superLargeNetInflow: number;
  largeNetInflow: number;
  mediumNetInflow: number;
  smallNetInflow: number;
  verdict: string;
}

export interface IntradayCapitalFlowPoint {
  time: string;
  mainNet: number;
  superLargeNet: number;
  largeNet: number;
  mediumNet: number;
  smallNet: number;
}

export interface DailyCapitalFlowPoint {
  date: string;
  mainNet: number;
  mainRatio: number;
  superLargeNet: number;
  largeNet: number;
  mediumNet: number;
  smallNet: number;
  shClose: number | null;
  shChangePct: number | null;
}

export interface CrossBorderFlowStats {
  southboundNetBuy: number | null;
  southboundShNetBuy: number | null;
  southboundSzNetBuy: number | null;
  southboundTurnover: number | null;
  northboundTurnover: number | null;
  northboundShTurnover: number | null;
  northboundSzTurnover: number | null;
  northboundShareOfMarket: number | null;
  northboundNote: string;
  date: string | null;
}

export interface SectorLeaderStock {
  code: string;
  name: string;
  changePct: number | null;
}

export interface HotSectorItem {
  code: string;
  name: string;
  type: SectorCategory;
  hotScore: number;
  changePct1d: number | null;
  changePct5d: number | null;
  changePct10d: number | null;
  mainNetInflow1d: number | null;
  mainNetRatio1d: number | null;
  mainNetInflow5d: number | null;
  mainNetRatio5d: number | null;
  mainNetInflow10d: number | null;
  mainNetRatio10d: number | null;
  turnover: number | null;
  turnoverRate: number | null;
  upCount: number;
  downCount: number;
  limitUpCount: number;
  leaderStock: SectorLeaderStock | null;
}

export interface MarketCapitalFlows {
  asOf: string;
  tradeDate: string;
  isTradingSession: boolean;
  todayStructure: CapitalFlowStructure | null;
  intradaySeries: IntradayCapitalFlowPoint[];
  dailyHistory: DailyCapitalFlowPoint[];
  consecutiveMainFlowDays: number;
  sum5dMainNet: number;
  sum10dMainNet: number;
  crossBorder: CrossBorderFlowStats | null;
  sectorFlowLeaders: {
    period: SectorPeriod;
    topInflow: HotSectorItem[];
    topOutflow: HotSectorItem[];
  };
  degradedSources: string[];
}

export interface HotSectorsResponse {
  asOf: string;
  tradeDate: string;
  type: SectorCategory;
  period: SectorPeriod;
  sort: SectorSortKey;
  order: 'desc' | 'asc';
  filterNoise: boolean;
  total: number;
  items: HotSectorItem[];
  degradedSources: string[];
}

export interface SectorRelatedFundItem {
  code: string;
  name: string;
  trackingIndex: string | null;
  matchType: 'index' | 'name';
  isEtf: boolean;
  fundChannel: 'etf' | 'otc';
  score: number;
  dwjz?: number | null;
  jzrq?: string | null;
  gsz?: number | null;
  gszzl?: number | null;
  gztime?: string | null;
}

export interface SectorDetailResponse {
  asOf: string;
  tradeDate: string;
  sector: HotSectorItem | null;
  keywords: string[];
  relatedFunds: SectorRelatedFundItem[];
}

export interface MarketAiBriefResponse {
  asOf: string;
  tradeDate: string;
  cached: boolean;
  model: string;
  content: string;
  disclaimer: string;
}
