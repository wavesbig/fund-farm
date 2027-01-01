import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { isArray, isBoolean, isNil, isNumber, isObject, isPlainObject, isString } from 'lodash';
import { DAILY_EARNINGS_SCOPE_ALL, DCA_SCOPE_GLOBAL, DEFAULT_TZ } from '@/app/constants';
import { getAllData } from '@/app/lib/sqliteDb';
import {
  aggregatePortfolioDailyEarnings,
  calculateYtdReturnRate,
  normalizeDailyEarning
} from '@/app/lib/dailyEarnings';
import {
  CORE_MONITOR_INDEX_CODES,
  fetchBatchTrendMetrics,
  fetchFundTrendMetrics,
  fetchLiveValuations,
  fetchServerMarketIndices,
  searchServerFunds,
  type FundTrendMetrics,
  type LiveFundValuation
} from './marketData';
import { createFullMcpAuthContext, type McpAuthContext } from './auth';
import { MCP_SCOPE_LABELS, type McpScope } from './keys';
import { getHotSectors, getMarketFlows, getMarketOverview } from '@/app/lib/market/intelligence';
import { computeHoldingSectorResonance } from '@/app/lib/market/sectorFundMatcher';
import type { SectorCategory, SectorPeriod, SectorSortKey } from '@/app/lib/market/types';

dayjs.extend(utc);
dayjs.extend(timezone);

export interface McpToolAnnotations {
  title?: string;
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

export interface McpToolDefinition {
  name: string;
  title: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
  annotations: McpToolAnnotations;
}

export interface McpResourceDefinition {
  uri: string;
  name: string;
  title: string;
  description: string;
  mimeType: string;
}

export interface McpPromptDefinition {
  name: string;
  title: string;
  description: string;
  arguments?: Array<{
    name: string;
    description: string;
    required?: boolean;
  }>;
}

export interface McpToolResult {
  content: Array<{ type: 'text'; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

interface StoredFund {
  code: string;
  name?: string;
  dwjz?: string | number | null;
  lastNav?: string | number | null;
  gsz?: string | number | null;
  gszzl?: string | number | null;
  jzrq?: string | null;
  gztime?: string | null;
  zzl?: string | number | null;
  yesterdayZzl?: number | null;
  noValuation?: boolean;
  valuationSource?: string | null;
  dataSource?: number;
  addedAt?: number | null;
  addBaseNav?: number | null;
  addBaseDate?: string | null;
  confirmDays?: number | null;
}

interface StoredHolding {
  share: number;
  cost: number;
  firstPurchaseDate?: string | null;
  confirmDays?: number | null;
}

interface StoredGroup {
  id: string;
  name: string;
  isPreset?: boolean;
  codes?: string[];
}

interface StoredTag {
  id?: string;
  name: string;
  theme?: string;
  fundCodes?: string[];
}

type NavStatus = 'updated' | 'estimating' | 'pending_qdii';

interface NormalizedHoldingMetrics {
  share: number;
  cost: number;
  firstPurchaseDate: string | null;
  costAmount: number;
  holdingAmount: number;
  priceVsCostPercent: number | null;
  profitTotal: number;
  profitRatio: number;
  profitToday: number | null;
  profitTodayRate: number | null;
  profitTodayDate: string | null;
  profitTodaySource: 'official_nav' | 'live_estimate' | 'last_official_nav' | 'unavailable';
  holdingRatio: number;
}

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'get_daily_brief',
    title: '养基日报（一键巡检）',
    description:
      '专为日常监控设计的一键快照：同时返回当前 A 股市场时段状态、核心大盘指数、组合资产与今日盈亏（区分已出净值与盘中估值）、净值更新进度、领涨领跌基金、异动提醒标签及待处理交易数。',
    inputSchema: {
      type: 'object',
      properties: {
        scope: {
          type: 'string',
          description: '统计作用域：all（默认全局）、fav（自选）或自定义分组 ID / 分组名称'
        }
      }
    },
    annotations: {
      title: '养基日报（一键巡检）',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true
    }
  },
  {
    name: 'get_portfolio_summary',
    title: '资产与收益总览',
    description:
      '获取养基场（FundFarm）资产总览与收益汇总：持仓总市值、总成本、累计收益与收益率、今日盈亏（拆分已确认净值收益与估值收益）、净值更新进度、领涨领跌、前3仓位集中度、Top5 持仓与 YTD 收益率。',
    inputSchema: {
      type: 'object',
      properties: {
        scope: {
          type: 'string',
          description: '统计作用域：all（默认全局）、fav（自选）或自定义分组 ID / 分组名称'
        },
        includeLiveValuation: {
          type: 'boolean',
          description: '是否实时拉取最新估值与权威净值（默认 true；false 时仅使用 SQLite 缓存）'
        }
      }
    },
    annotations: {
      title: '资产与收益总览',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true
    }
  },
  {
    name: 'list_funds',
    title: '基金列表与持仓明细',
    description:
      '查询基金列表及实时估值、正式净值状态、有效涨跌幅、估值误差、连涨跌天数、距1年高点回撤、持仓金额、成本偏离、今日盈亏与收益率、仓位占比。支持分组筛选、关键词搜索与多维度排序。',
    inputSchema: {
      type: 'object',
      properties: {
        scope: {
          type: 'string',
          description: '筛选作用域：all（默认全局）、fav（自选）或自定义分组 ID / 分组名称'
        },
        keyword: {
          type: 'string',
          description: '按基金代码、名称或标签关键词过滤'
        },
        onlyHoldings: {
          type: 'boolean',
          description: '是否仅返回当前有持仓份额的基金（默认 false）'
        },
        sortBy: {
          type: 'string',
          enum: [
            'default',
            'change',
            'gszzl',
            'zzl',
            'holdingAmount',
            'profitTotal',
            'profitRatio',
            'profitToday',
            'holdingRatio',
            'drawdownFrom1YHigh',
            'name'
          ],
          description: '排序字段（默认 default；change 为当前最权威日涨跌幅）'
        },
        sortOrder: {
          type: 'string',
          enum: ['asc', 'desc'],
          description: '排序方向（默认 desc，default/name 默认 asc）'
        },
        includeLiveValuation: {
          type: 'boolean',
          description: '是否实时拉取最新估值与权威净值（默认 true）'
        }
      }
    },
    annotations: {
      title: '基金列表与持仓明细',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true
    }
  },
  {
    name: 'get_fund_detail',
    title: '单只基金详情',
    description:
      '获取单只基金的完整监控详情：实时估值与正式净值状态、估值误差、连涨跌天数、距1年高点回撤、阶段涨跌幅（近1周/1月/3月/6月/1年）、近期历史净值走势、持仓与盈亏、所属分组/标签、定投计划及近期交易记录。',
    inputSchema: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description: '6 位基金代码，例如 110022'
        },
        scope: {
          type: 'string',
          description: '持仓与收益作用域：all（默认全局）或自定义分组 ID / 分组名称'
        },
        includeHistory: {
          type: 'boolean',
          description: '是否拉取东方财富历史净值与阶段涨跌幅（默认 true）'
        },
        historyDays: {
          type: 'number',
          description: '返回的历史净值天数（默认 30，最大 365）'
        }
      },
      required: ['code']
    },
    annotations: {
      title: '单只基金详情',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true
    }
  },
  {
    name: 'get_market_indices',
    title: '全球大盘指数行情',
    description:
      '获取全球主要大盘指数实时行情（A股上证/深证/创业板/科创50/沪深300、港股恒生/恒生科技、美股纳斯达克/标普500/道琼斯、欧洲与日韩指数等）。',
    inputSchema: {
      type: 'object',
      properties: {
        codes: {
          type: 'array',
          items: { type: 'string' },
          description: '可选指数代码数组，如 ["sh000001","sz399006","usNDX","hkHSTECH"]'
        },
        onlySelected: {
          type: 'boolean',
          description: '为 true 时仅返回用户在系统中勾选的大盘指数（默认 false 返回全部指数）'
        }
      }
    },
    annotations: {
      title: '全球大盘指数行情',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true
    }
  },
  {
    name: 'get_market_sentiment',
    title: 'A股市场情绪分析',
    description:
      '获取当前 A 股市场情绪温度计（0-100 综合评分与 5 档语义分级）、全市场涨跌家数分布、涨停/跌停/炸板与封板率、最高连板高度、两市及北证成交额（含盘中预估与5日均量对比）及大盘蓝筹/双创成长风格强弱。',
    inputSchema: {
      type: 'object',
      properties: {
        forceRefresh: {
          type: 'boolean',
          description: '是否尝试绕过缓存强刷（默认 false，受服务端 10 秒冷却保护）'
        }
      }
    },
    annotations: {
      title: 'A股市场情绪分析',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true
    }
  },
  {
    name: 'get_capital_flows',
    title: '市场资金走向分析',
    description:
      '获取 A 股资金流向全景：当日主力/超大单/大单/中单/小单五档净流入结构与定性结论、近 N 日主力资金历史与连流入/流出天数、南向资金实时净买入与北向成交总额、以及一级行业主力净流入/流出 Top5。',
    inputSchema: {
      type: 'object',
      properties: {
        days: {
          type: 'number',
          description: '返回的历史资金流交易日数（默认 10，范围 5-20）'
        },
        sectorPeriod: {
          type: 'string',
          enum: ['1d', '5d', '10d'],
          description: '行业资金流入/流出 Top5 统计周期（默认 1d）'
        }
      }
    },
    annotations: {
      title: '市场资金走向分析',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true
    }
  },
  {
    name: 'get_hot_sectors',
    title: '近期热点板块分析',
    description:
      '查询 A 股近期热点板块排行（支持一级行业/细分行业/概念板块，支持今日/近5日/近10日多周期，按综合热度/涨跌幅/主力净流入/净占比排序，自动过滤噪音伪概念；若同时具备持仓权限会自动标注用户持仓共振情况）。',
    inputSchema: {
      type: 'object',
      properties: {
        type: {
          type: 'string',
          enum: ['industry_l1', 'industry_l2', 'concept'],
          description: '板块类别：industry_l1（31个一级行业，默认）、industry_l2（128个细分行业）、concept（热门概念）'
        },
        period: {
          type: 'string',
          enum: ['1d', '5d', '10d'],
          description: '统计周期：1d（今日，默认）、5d（近5日）、10d（近10日）'
        },
        sortBy: {
          type: 'string',
          enum: ['hot', 'change_pct', 'net_inflow', 'net_ratio'],
          description:
            '排序依据：hot（综合热度，默认）、change_pct（涨跌幅）、net_inflow（主力净流入）、net_ratio（主力净占比）'
        },
        order: {
          type: 'string',
          enum: ['desc', 'asc'],
          description: '排序方向（默认 desc）'
        },
        filterNoise: {
          type: 'boolean',
          description: '概念板块是否自动过滤融资融券/深股通/昨日涨停等非产业噪音标签（默认 true）'
        },
        limit: {
          type: 'number',
          description: '返回条数（默认 15，最大 60）'
        }
      }
    },
    annotations: {
      title: '近期热点板块分析',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true
    }
  },
  {
    name: 'get_earnings_history',
    title: '每日收益历史与统计',
    description:
      '获取每日收益历史记录与区间统计（总收益、盈利/亏损天数、胜率、最大单日盈利与亏损），用于趋势监控和复盘。',
    inputSchema: {
      type: 'object',
      properties: {
        scope: {
          type: 'string',
          description: '作用域：all（默认全局）或自定义分组 ID / 分组名称'
        },
        code: {
          type: 'string',
          description: '可选：仅查询指定 6 位基金代码的每日收益'
        },
        startDate: {
          type: 'string',
          description: '可选起始日期（YYYY-MM-DD）'
        },
        endDate: {
          type: 'string',
          description: '可选结束日期（YYYY-MM-DD）'
        },
        days: {
          type: 'number',
          description: '未指定 startDate 时查询最近 N 天（默认 30，最大 365）'
        }
      }
    },
    annotations: {
      title: '每日收益历史与统计',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    }
  },
  {
    name: 'get_groups_and_dca',
    title: '分组、自选与定投计划',
    description:
      '获取所有基金分组（含组内基金数与持仓汇总）、自选列表、待处理交易（pendingTrades）和定投计划（dcaPlans）。',
    inputSchema: {
      type: 'object',
      properties: {}
    },
    annotations: {
      title: '分组、自选与定投计划',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    }
  },
  {
    name: 'search_funds',
    title: '搜索公募基金',
    description: '按基金名称、拼音缩写或 6 位代码搜索公募基金。',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: '搜索关键词（基金代码、名称或拼音）'
        },
        limit: {
          type: 'number',
          description: '最大返回条数（默认 10，最大 30）'
        }
      },
      required: ['query']
    },
    annotations: {
      title: '搜索公募基金',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true
    }
  },
  {
    name: 'get_transactions',
    title: '查询交易流水',
    description: '查询用户记录的基金买入/卖出交易流水，支持按基金代码、分组和买卖方向筛选。',
    inputSchema: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description: '可选：按 6 位基金代码筛选'
        },
        scope: {
          type: 'string',
          description: '可选：all（全局账本）或自定义分组 ID / 分组名称；省略时返回全部账本'
        },
        type: {
          type: 'string',
          enum: ['buy', 'sell'],
          description: '可选：仅返回 buy 或 sell 记录'
        },
        limit: {
          type: 'number',
          description: '最大返回条数（默认 50，最大 200）'
        }
      }
    },
    annotations: {
      title: '查询交易流水',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    }
  }
];

export const MCP_RESOURCES: McpResourceDefinition[] = [
  {
    uri: 'fundfarm://portfolio/summary',
    name: 'portfolio_summary',
    title: '养基场资产总览',
    description: '养基场当前全局持仓总览、净值更新状态与今日盈亏（JSON）',
    mimeType: 'application/json'
  },
  {
    uri: 'fundfarm://funds/list',
    name: 'funds_list',
    title: '养基场基金列表',
    description: '养基场当前自选与持仓基金列表及实时指标（JSON）',
    mimeType: 'application/json'
  },
  {
    uri: 'fundfarm://daily/brief',
    name: 'daily_brief',
    title: '养基日报快照',
    description: '含市场状态、核心大盘指数、组合汇总、领涨领跌与异动提醒的一键巡检快照（JSON）',
    mimeType: 'application/json'
  }
];

export const MCP_PROMPTS: McpPromptDefinition[] = [
  {
    name: 'daily_fund_report',
    title: '今日养基日报',
    description: '调用 get_daily_brief 生成结构化中文基金日报（市场情绪、总收益、已出净值与估值进度、异动提醒）。',
    arguments: [
      {
        name: 'scope',
        description: '可选：all（默认全局）、fav（自选）或分组名/ID',
        required: false
      }
    ]
  },
  {
    name: 'fund_position_review',
    title: '持仓结构与回撤复盘',
    description: '结合 list_funds 与 get_earnings_history，分析仓位集中度、连涨跌趋势、距高点回撤和近期收益胜率。',
    arguments: [
      {
        name: 'days',
        description: '可选：复盘收益天数，默认 30',
        required: false
      }
    ]
  }
];

function toFiniteNumber(value: unknown): number | null {
  if (isNil(value) || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function roundMoney(value: number): number {
  return Number(value.toFixed(2));
}

function roundRate(value: number): number {
  return Number(value.toFixed(2));
}

function getArray(value: unknown): any[] {
  return isArray(value) ? value : [];
}

function getRecord(value: unknown): Record<string, any> {
  return isPlainObject(value) ? (value as Record<string, any>) : {};
}

function parseHolding(raw: unknown): StoredHolding | null {
  if (!isObject(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const share = toFiniteNumber(rec.share);
  const cost = toFiniteNumber(rec.cost) ?? 0;
  if (isNil(share) || share <= 0) return null;
  return {
    share,
    cost,
    firstPurchaseDate: isString(rec.firstPurchaseDate) ? rec.firstPurchaseDate : null,
    confirmDays: toFiniteNumber(rec.confirmDays)
  };
}

/**
 * 识别当前北京时间 A 股交易与净值更新时段（方便 Muse 解释“为什么有的是估值、有的是净值”）
 */
function getMarketSessionInfo() {
  const now = dayjs().tz(DEFAULT_TZ);
  const day = now.day();
  const minutes = now.hour() * 60 + now.minute();
  const todayStr = now.format('YYYY-MM-DD');

  if (day === 0 || day === 6) {
    return { code: 'weekend_closed', label: '周末休市', today: todayStr, time: now.format('HH:mm:ss') };
  }
  if (minutes < 9 * 60 + 30) {
    return { code: 'pre_market', label: '盘前', today: todayStr, time: now.format('HH:mm:ss') };
  }
  if (minutes < 11 * 60 + 30) {
    return { code: 'trading_morning', label: '上午盘中', today: todayStr, time: now.format('HH:mm:ss') };
  }
  if (minutes < 13 * 60) {
    return { code: 'lunch_break', label: '午间休市', today: todayStr, time: now.format('HH:mm:ss') };
  }
  if (minutes < 15 * 60) {
    return { code: 'trading_afternoon', label: '下午盘中', today: todayStr, time: now.format('HH:mm:ss') };
  }
  if (minutes < 18 * 60) {
    return {
      code: 'after_close_waiting_nav',
      label: '已收盘（待晚间净值公布）',
      today: todayStr,
      time: now.format('HH:mm:ss')
    };
  }
  if (minutes < 23 * 60 + 30) {
    return { code: 'nav_updating', label: '晚间净值陆续公布中', today: todayStr, time: now.format('HH:mm:ss') };
  }
  return { code: 'after_hours', label: '盘后', today: todayStr, time: now.format('HH:mm:ss') };
}

interface ResolvedScope {
  id: string;
  name: string;
  holdingsKey: string;
  filterCodes: Set<string> | null;
  holdingsMap: Record<string, unknown>;
  earningsScope: string;
}

function resolveScope(data: Record<string, any>, rawScope: unknown): ResolvedScope {
  const scopeStr = isString(rawScope) && rawScope.trim() ? rawScope.trim() : DAILY_EARNINGS_SCOPE_ALL;
  const groups = getArray(data.groups) as StoredGroup[];
  const favorites = getArray(data.favorites)
    .map((c) => String(c).trim())
    .filter(Boolean);
  const globalHoldings = getRecord(data.holdings);
  const groupHoldings = getRecord(data.groupHoldings);

  if (scopeStr === 'all' || scopeStr === DAILY_EARNINGS_SCOPE_ALL || scopeStr === '全部') {
    return {
      id: 'all',
      name: '全部',
      holdingsKey: 'global',
      filterCodes: null,
      holdingsMap: globalHoldings,
      earningsScope: DAILY_EARNINGS_SCOPE_ALL
    };
  }

  if (scopeStr === 'fav' || scopeStr === '自选') {
    return {
      id: 'fav',
      name: '自选',
      holdingsKey: 'global',
      filterCodes: new Set(favorites),
      holdingsMap: globalHoldings,
      earningsScope: DAILY_EARNINGS_SCOPE_ALL
    };
  }

  const matchedGroup = groups.find((g) => g?.id === scopeStr || g?.name === scopeStr);
  if (!matchedGroup) {
    throw new Error(`未找到分组: ${scopeStr}（可选 all、fav 或已有分组 ID/名称）`);
  }

  if (matchedGroup.id === 'fav' || matchedGroup.isPreset) {
    return {
      id: matchedGroup.id,
      name: matchedGroup.name,
      holdingsKey: 'global',
      filterCodes: new Set(favorites),
      holdingsMap: globalHoldings,
      earningsScope: DAILY_EARNINGS_SCOPE_ALL
    };
  }

  return {
    id: matchedGroup.id,
    name: matchedGroup.name,
    holdingsKey: matchedGroup.id,
    filterCodes: new Set(
      getArray(matchedGroup.codes)
        .map((c) => String(c).trim())
        .filter(Boolean)
    ),
    holdingsMap: getRecord(groupHoldings[matchedGroup.id]),
    earningsScope: matchedGroup.id
  };
}

function getScopedDailyEarningsMap(data: Record<string, any>, earningsScope: string): Record<string, any[]> {
  const raw = getRecord(data.fundDailyEarnings);
  const hasScopeBucket = Object.values(raw).some((v) => isPlainObject(v));
  if (!hasScopeBucket) {
    return earningsScope === DAILY_EARNINGS_SCOPE_ALL ? raw : {};
  }
  return getRecord(raw[earningsScope]);
}

/**
 * 合并 SQLite 缓存、FundValuationLast 实时估值与 pingzhongdata 权威净值指标。
 * 严格避免“旧日期 lastNav/zzl/gsz 污染新日期 dwjz”的错配 bug。
 */
function mergeFundWithMarketData(fund: StoredFund, live?: LiveFundValuation, trend?: FundTrendMetrics) {
  const storedJzrq = isString(fund.jzrq) ? fund.jzrq : null;
  const storedGzDate = isString(fund.gztime) ? fund.gztime.slice(0, 10) : null;

  // 1. 决定权威正式净值与日期（trend / live 中日期更新者胜出，同日优先 trend 因为同时带 zzl & lastNav）
  let dwjz: number | null = toFiniteNumber(fund.dwjz);
  let jzrq: string | null = storedJzrq;
  let lastNav: number | null = toFiniteNumber(fund.lastNav);
  let zzl: number | null = toFiniteNumber(fund.zzl);
  let yesterdayZzl: number | null = toFiniteNumber(fund.yesterdayZzl);

  if (live && !isNil(live.dwjz) && live.jzrq && (!jzrq || live.jzrq > jzrq)) {
    dwjz = live.dwjz;
    jzrq = live.jzrq;
    // 日期前移时清空 SQLite 中的旧涨跌幅与旧前净值，防止跨月错配
    lastNav = null;
    zzl = null;
    yesterdayZzl = null;
  }

  let consecutiveDays: number | null = trend ? trend.consecutiveDays : null;

  if (trend && !isNil(trend.dwjz) && trend.jzrq) {
    if (!jzrq || trend.jzrq >= jzrq) {
      dwjz = trend.dwjz;
      jzrq = trend.jzrq;
      lastNav = trend.lastNav;
      zzl = trend.zzl;
      yesterdayZzl = trend.yesterdayZzl;
    } else if (jzrq > trend.jzrq && !isNil(dwjz) && trend.dwjz > 0) {
      // 晚间净值公布窗口期：FundValuationLast 已发布今日新净值，但 pingzhongdata 仍停留在上一交易日。
      // 此时将 trend 最新净值直接作为昨日基准 lastNav，精确反算今日真实涨跌幅与最新连涨跌天数。
      lastNav = trend.dwjz;
      yesterdayZzl = trend.zzl;
      zzl = roundRate(((dwjz - trend.dwjz) / trend.dwjz) * 100);
      if (!isNil(zzl)) {
        if (zzl === 0) {
          consecutiveDays = 0;
        } else {
          const sign = zzl > 0 ? 1 : -1;
          const prevStreak = trend.consecutiveDays || 0;
          consecutiveDays = (prevStreak > 0 && sign > 0) || (prevStreak < 0 && sign < 0) ? prevStreak + sign : sign;
        }
      }
    }
  }

  // 2. 决定盘中估值（仅当估值日期 >= 当前净值日期时有效；禁止拿旧缓存估值覆盖新净值）
  let gsz: number | null = null;
  let gszzl: number | null = null;
  let gztime: string | null = null;
  let valuationSource = 'nav_only';

  if (live) {
    if (!isNil(live.gsz) || !isNil(live.gszzl)) {
      gsz = live.gsz ?? null;
      gszzl = live.gszzl ?? null;
      gztime = live.gztime ?? null;
      valuationSource = 'live_fundgz';
    }
  } else if (storedGzDate && (!jzrq || storedGzDate >= jzrq)) {
    gsz = toFiniteNumber(fund.gsz);
    gszzl = toFiniteNumber(fund.gszzl);
    gztime = isString(fund.gztime) ? fund.gztime : null;
    if (!isNil(gsz) || !isNil(gszzl)) {
      valuationSource = fund.valuationSource || 'cached';
    }
  }

  const estimateDate = gztime ? gztime.slice(0, 10) : null;
  const isQdiiHint =
    /QDII|纳斯达克|标普|恒生|港股|美股|日经|德国|法国|全球|海外|亚太/i.test(fund.name || live?.name || '') &&
    isNil(gsz) &&
    isNil(gszzl);
  const estimateIsNewer = !isNil(estimateDate) && (!jzrq || estimateDate > jzrq);
  const todayStr = dayjs().tz(DEFAULT_TZ).format('YYYY-MM-DD');

  // 3. 确定净值状态与权威当日涨跌
  let navStatus: NavStatus;
  let effectiveChangePercent: number | null = null;
  let effectiveChangeDate: string | null = null;
  let effectiveChangeSource: 'official_nav' | 'live_estimate' | 'last_official_nav' | 'unavailable' = 'unavailable';

  if (!fund.noValuation && estimateIsNewer && (!isNil(gszzl) || !isNil(gsz))) {
    navStatus = 'estimating';
    effectiveChangePercent = gszzl;
    effectiveChangeDate = estimateDate;
    effectiveChangeSource = 'live_estimate';
  } else if (
    jzrq === todayStr ||
    (!isQdiiHint && !isNil(zzl) && !isNil(jzrq) && (!estimateDate || jzrq >= estimateDate))
  ) {
    navStatus = 'updated';
    effectiveChangePercent = zzl;
    effectiveChangeDate = jzrq;
    effectiveChangeSource = 'official_nav';
  } else {
    navStatus = isQdiiHint ? 'pending_qdii' : 'updated';
    effectiveChangePercent = zzl;
    effectiveChangeDate = jzrq;
    effectiveChangeSource = !isNil(zzl) ? 'last_official_nav' : 'unavailable';
  }

  // 当正式净值已更新且同时存在同日收盘估值时，计算估值误差（实际涨跌 - 估算涨跌）
  const estimateError =
    !isNil(estimateDate) && jzrq === estimateDate && !isNil(zzl) && !isNil(gszzl) ? roundRate(zzl - gszzl) : null;

  // 自添加以来涨跌幅
  const addBaseNav = toFiniteNumber(fund.addBaseNav);
  const currentUnitForSinceAdded = navStatus === 'estimating' && !isNil(gsz) && gsz > 0 ? gsz : dwjz;
  const sinceAddedChangePercent =
    !isNil(addBaseNav) && addBaseNav > 0 && !isNil(currentUnitForSinceAdded) && currentUnitForSinceAdded > 0
      ? roundRate(((currentUnitForSinceAdded - addBaseNav) / addBaseNav) * 100)
      : null;

  return {
    code: String(fund.code),
    name: live?.name || trend?.name || fund.name || String(fund.code),
    navStatus,
    dwjz,
    jzrq,
    lastNav,
    zzl: !isNil(zzl) ? roundRate(zzl) : null,
    yesterdayZzl: !isNil(yesterdayZzl) ? roundRate(yesterdayZzl) : null,
    gsz,
    gszzl: !isNil(gszzl) ? roundRate(gszzl) : null,
    gztime,
    estimateError,
    effectiveChangePercent: !isNil(effectiveChangePercent) ? roundRate(effectiveChangePercent) : null,
    effectiveChangeDate,
    effectiveChangeSource,
    consecutiveDays,
    drawdownFrom1YHigh: trend ? trend.drawdownFrom1YHigh : null,
    sinceAddedChangePercent,
    addBaseDate: isString(fund.addBaseDate) ? fund.addBaseDate : null,
    valuationSource,
    noValuation: Boolean(fund.noValuation),
    dataSource: toFiniteNumber(fund.dataSource) ?? 1
  };
}

function computeHoldingMetrics(
  merged: ReturnType<typeof mergeFundWithMarketData>,
  holding: StoredHolding
): NormalizedHoldingMetrics {
  // 净值已公布时必须以正式 dwjz 计算总市值；仅在估值中且净值未更新时用 gsz
  const currentUnitValue =
    merged.navStatus === 'estimating' && !merged.noValuation && !isNil(merged.gsz) && merged.gsz > 0
      ? merged.gsz
      : !isNil(merged.dwjz) && merged.dwjz > 0
        ? merged.dwjz
        : 0;

  const costAmount = holding.share * holding.cost;
  const holdingAmount = currentUnitValue > 0 ? holding.share * currentUnitValue : costAmount;
  const profitTotal = holdingAmount - costAmount;
  const profitRatio = costAmount > 0 ? (profitTotal / costAmount) * 100 : 0;
  const priceVsCostPercent =
    holding.cost > 0 && currentUnitValue > 0
      ? roundRate(((currentUnitValue - holding.cost) / holding.cost) * 100)
      : null;

  let profitToday: number | null = null;
  let profitTodayRate: number | null = null;
  let profitTodayDate: string | null = null;
  let profitTodaySource: NormalizedHoldingMetrics['profitTodaySource'] = 'unavailable';

  if (merged.navStatus === 'estimating' && !merged.noValuation) {
    if (!isNil(merged.gsz) && !isNil(merged.dwjz) && merged.dwjz > 0) {
      const prevAmount = holding.share * merged.dwjz;
      profitToday = (merged.gsz - merged.dwjz) * holding.share;
      profitTodayRate = prevAmount > 0 ? (profitToday / prevAmount) * 100 : null;
      profitTodayDate = merged.effectiveChangeDate;
      profitTodaySource = 'live_estimate';
    } else if (!isNil(merged.gszzl) && !isNil(merged.dwjz) && merged.dwjz > 0) {
      profitToday = holding.share * merged.dwjz * (merged.gszzl / 100);
      profitTodayRate = merged.gszzl;
      profitTodayDate = merged.effectiveChangeDate;
      profitTodaySource = 'live_estimate';
    }
  } else if (!isNil(merged.dwjz) && !isNil(merged.lastNav) && merged.lastNav > 0) {
    const prevAmount = holding.share * merged.lastNav;
    profitToday = (merged.dwjz - merged.lastNav) * holding.share;
    profitTodayRate = prevAmount > 0 ? (profitToday / prevAmount) * 100 : null;
    profitTodayDate = merged.jzrq;
    profitTodaySource = merged.navStatus === 'pending_qdii' ? 'last_official_nav' : 'official_nav';
  } else if (!isNil(merged.zzl) && !isNil(merged.dwjz) && merged.dwjz > 0 && merged.zzl > -100) {
    const prevNav = merged.dwjz / (1 + merged.zzl / 100);
    profitToday = (merged.dwjz - prevNav) * holding.share;
    profitTodayRate = merged.zzl;
    profitTodayDate = merged.jzrq;
    profitTodaySource = merged.navStatus === 'pending_qdii' ? 'last_official_nav' : 'official_nav';
  }

  return {
    share: Number(holding.share.toFixed(4)),
    cost: Number(holding.cost.toFixed(4)),
    firstPurchaseDate: holding.firstPurchaseDate || null,
    costAmount: roundMoney(costAmount),
    holdingAmount: roundMoney(holdingAmount),
    priceVsCostPercent,
    profitTotal: roundMoney(profitTotal),
    profitRatio: roundRate(profitRatio),
    profitToday: isNil(profitToday) ? null : roundMoney(profitToday),
    profitTodayRate: isNil(profitTodayRate) ? null : roundRate(profitTodayRate),
    profitTodayDate,
    profitTodaySource,
    holdingRatio: 0
  };
}

function buildFundRows(
  data: Record<string, any>,
  scope: ResolvedScope,
  liveMap: Record<string, LiveFundValuation>,
  trendMap: Record<string, FundTrendMetrics>
) {
  const funds = getArray(data.funds) as StoredFund[];
  const favorites = new Set(getArray(data.favorites).map((c) => String(c).trim()));
  const groups = getArray(data.groups) as StoredGroup[];
  const tags = getArray(data.tags) as StoredTag[];

  const rows = funds
    .filter((f) => f && isString(f.code) && (!scope.filterCodes || scope.filterCodes.has(f.code)))
    .map((f) => {
      const merged = mergeFundWithMarketData(f, liveMap[f.code], trendMap[f.code]);
      const parsedHolding = parseHolding(scope.holdingsMap[f.code]);
      const holding = parsedHolding ? computeHoldingMetrics(merged, parsedHolding) : null;

      const belongGroups = groups
        .filter((g) => g && !g.isPreset && getArray(g.codes).includes(f.code))
        .map((g) => ({ id: g.id, name: g.name }));
      const belongTags = tags
        .filter((t) => t && isString(t.name) && getArray(t.fundCodes).includes(f.code))
        .map((t) => t.name);

      return {
        ...merged,
        isFavorite: favorites.has(f.code),
        groups: belongGroups,
        tags: belongTags,
        holding
      };
    });

  const totalHoldingAmount = rows.reduce((sum, r) => sum + (r.holding?.holdingAmount || 0), 0);
  if (totalHoldingAmount > 0) {
    for (const r of rows) {
      if (r.holding) {
        r.holding.holdingRatio = roundRate((r.holding.holdingAmount / totalHoldingAmount) * 100);
      }
    }
  }

  return rows;
}

function buildSummaryFromRows(
  rows: ReturnType<typeof buildFundRows>,
  data: Record<string, any>,
  scope: ResolvedScope,
  updatedAt: string | null,
  includeLive: boolean,
  liveFetchedCount: number
) {
  let totalAmount = 0;
  let totalCost = 0;
  let totalProfit = 0;
  let dayProfit = 0;
  let confirmedDayProfit = 0;
  let estimatedDayProfit = 0;
  let dayProfitBaseAmount = 0;
  let holdingFundCount = 0;
  let updatedFundCount = 0;
  let estimatingFundCount = 0;
  let pendingQdiiCount = 0;
  let latestGzTime: string | null = null;
  let latestJzrq: string | null = null;
  let risingCount = 0;
  let fallingCount = 0;

  for (const row of rows) {
    if (row.navStatus === 'estimating') estimatingFundCount++;
    else if (row.navStatus === 'pending_qdii') pendingQdiiCount++;
    else updatedFundCount++;

    if (!isNil(row.effectiveChangePercent)) {
      if (row.effectiveChangePercent > 0) risingCount++;
      else if (row.effectiveChangePercent < 0) fallingCount++;
    }

    if (row.gztime && (!latestGzTime || row.gztime > latestGzTime)) {
      latestGzTime = row.gztime;
    }
    if (row.jzrq && (!latestJzrq || row.jzrq > latestJzrq)) {
      latestJzrq = row.jzrq;
    }

    if (row.holding) {
      holdingFundCount++;
      totalAmount += row.holding.holdingAmount;
      totalCost += row.holding.costAmount;
      totalProfit += row.holding.profitTotal;

      if (!isNil(row.holding.profitToday)) {
        dayProfit += row.holding.profitToday;
        if (row.holding.profitTodaySource === 'live_estimate') {
          estimatedDayProfit += row.holding.profitToday;
        } else {
          confirmedDayProfit += row.holding.profitToday;
        }
        const base = row.holding.holdingAmount - row.holding.profitToday;
        if (base > 0) dayProfitBaseAmount += base;
      }
    }
  }

  const scopedDaily = getScopedDailyEarningsMap(data, scope.earningsScope);
  const ytdComputed = calculateYtdReturnRate(
    scopedDaily,
    scope.holdingsMap as Record<string, { share?: number; cost?: number }>
  );
  const storedYtd = scope.id === 'all' ? toFiniteNumber(data.ytdReturnRate) : null;
  const pendingTrades = getArray(data.pendingTrades);
  const scopedPendingCount =
    scope.id === 'all'
      ? pendingTrades.length
      : pendingTrades.filter((t: any) => (t?.groupId || 'all') === scope.id).length;

  const sortedByAmount = rows
    .filter((r) => r.holding)
    .sort((a, b) => (b.holding?.holdingAmount || 0) - (a.holding?.holdingAmount || 0));

  const top3Concentration = roundRate(
    sortedByAmount.slice(0, 3).reduce((sum, r) => sum + (r.holding?.holdingRatio || 0), 0)
  );

  const topHoldings = sortedByAmount.slice(0, 5).map((r) => ({
    code: r.code,
    name: r.name,
    navStatus: r.navStatus,
    holdingAmount: r.holding!.holdingAmount,
    holdingRatio: r.holding!.holdingRatio,
    effectiveChangePercent: r.effectiveChangePercent,
    effectiveChangeDate: r.effectiveChangeDate,
    profitToday: r.holding!.profitToday,
    profitTotal: r.holding!.profitTotal,
    profitRatio: r.holding!.profitRatio
  }));

  const sortedByChange = rows
    .filter((r) => !isNil(r.effectiveChangePercent))
    .sort((a, b) => (b.effectiveChangePercent ?? 0) - (a.effectiveChangePercent ?? 0));

  const bestToday = sortedByChange[0]
    ? {
        code: sortedByChange[0].code,
        name: sortedByChange[0].name,
        changePercent: sortedByChange[0].effectiveChangePercent,
        date: sortedByChange[0].effectiveChangeDate,
        navStatus: sortedByChange[0].navStatus,
        profitToday: sortedByChange[0].holding?.profitToday ?? null
      }
    : null;

  const worstItem = sortedByChange[sortedByChange.length - 1];
  const worstToday =
    worstItem && worstItem !== sortedByChange[0]
      ? {
          code: worstItem.code,
          name: worstItem.name,
          changePercent: worstItem.effectiveChangePercent,
          date: worstItem.effectiveChangeDate,
          navStatus: worstItem.navStatus,
          profitToday: worstItem.holding?.profitToday ?? null
        }
      : null;

  const dayProfitType =
    estimatingFundCount > 0 && updatedFundCount > 0
      ? 'mixed'
      : estimatingFundCount > 0
        ? 'live_estimate'
        : 'official_nav';

  return {
    scope: { id: scope.id, name: scope.name },
    asOf: dayjs().tz(DEFAULT_TZ).format('YYYY-MM-DD HH:mm:ss'),
    marketSession: getMarketSessionInfo(),
    syncedAt: updatedAt,
    liveValuationEnabled: includeLive,
    liveFetchedCount,
    latestEstimateTime: latestGzTime,
    latestNavDate: latestJzrq,
    navProgress: {
      total: rows.length,
      updated: updatedFundCount,
      estimating: estimatingFundCount,
      pendingQdii: pendingQdiiCount,
      allUpdated: rows.length > 0 && estimatingFundCount === 0 && pendingQdiiCount === 0
    },
    summary: {
      totalHoldingAmount: roundMoney(totalAmount),
      totalCostAmount: roundMoney(totalCost),
      totalProfit: roundMoney(totalProfit),
      totalProfitRatio: totalCost > 0 ? roundRate((totalProfit / totalCost) * 100) : 0,
      dayProfit: roundMoney(dayProfit),
      dayProfitRatio: dayProfitBaseAmount > 0 ? roundRate((dayProfit / dayProfitBaseAmount) * 100) : null,
      dayProfitType,
      confirmedDayProfit: roundMoney(confirmedDayProfit),
      estimatedDayProfit: roundMoney(estimatedDayProfit),
      ytdReturnRate: ytdComputed ?? storedYtd,
      fundCount: rows.length,
      holdingFundCount,
      risingCount,
      fallingCount,
      top3Concentration,
      pendingTradeCount: scopedPendingCount
    },
    bestToday,
    worstToday,
    topHoldings
  };
}

function buildAlerts(rows: ReturnType<typeof buildFundRows>) {
  const alerts: Array<{ level: 'info' | 'warning'; type: string; code: string; name: string; message: string }> = [];

  for (const r of rows) {
    if (!isNil(r.effectiveChangePercent) && Math.abs(r.effectiveChangePercent) >= 2) {
      alerts.push({
        level: r.effectiveChangePercent <= -2 ? 'warning' : 'info',
        type: 'large_daily_move',
        code: r.code,
        name: r.name,
        message: `${r.effectiveChangeDate || '最新'} ${r.navStatus === 'estimating' ? '估算' : '净值'}涨跌 ${
          r.effectiveChangePercent > 0 ? '+' : ''
        }${r.effectiveChangePercent}%`
      });
    }
    if (!isNil(r.consecutiveDays) && r.consecutiveDays <= -3) {
      alerts.push({
        level: 'warning',
        type: 'losing_streak',
        code: r.code,
        name: r.name,
        message: `已连续下跌 ${Math.abs(r.consecutiveDays)} 个交易日`
      });
    } else if (!isNil(r.consecutiveDays) && r.consecutiveDays >= 4) {
      alerts.push({
        level: 'info',
        type: 'winning_streak',
        code: r.code,
        name: r.name,
        message: `已连续上涨 ${r.consecutiveDays} 个交易日`
      });
    }
    if (r.holding && r.holding.profitRatio <= -10) {
      alerts.push({
        level: 'warning',
        type: 'deep_loss',
        code: r.code,
        name: r.name,
        message: `持有收益率 ${r.holding.profitRatio}%（浮亏 ${r.holding.profitTotal} 元）`
      });
    }
    if (!isNil(r.estimateError) && Math.abs(r.estimateError) >= 0.5) {
      alerts.push({
        level: 'info',
        type: 'estimate_divergence',
        code: r.code,
        name: r.name,
        message: `正式净值与盘中估值偏差 ${r.estimateError > 0 ? '+' : ''}${r.estimateError}%`
      });
    }
  }

  return alerts;
}

async function fetchScopeRows(rawScope: unknown, includeLive: boolean, auth: McpAuthContext) {
  const { data, updatedAt } = getAllData();
  const scope = resolveScope(data, resolveDefaultScopeArg(rawScope, auth));
  assertGroupAccess(auth, scope.id, scope.name);
  const funds = getArray(data.funds) as StoredFund[];
  const targetCodes = funds
    .filter((f) => f && isString(f.code) && (!scope.filterCodes || scope.filterCodes.has(f.code)))
    .map((f) => f.code);

  const [liveMap, trendMap] = includeLive
    ? await Promise.all([fetchLiveValuations(targetCodes), fetchBatchTrendMetrics(targetCodes)])
    : [{}, {}];

  const rows = buildFundRows(data, scope, liveMap, trendMap);
  return { data, updatedAt, scope, liveMap, rows };
}

const TOOL_REQUIRED_SCOPES: Record<string, McpScope[]> = {
  get_daily_brief: ['portfolio:read'],
  get_portfolio_summary: ['portfolio:read'],
  list_funds: ['portfolio:read'],
  get_fund_detail: ['portfolio:read', 'market:read'], // 满足其一即可；仅 market:read 时自动脱敏个人持仓与流水
  get_market_indices: ['market:read'],
  get_market_sentiment: ['market:read'],
  get_capital_flows: ['market:read'],
  get_hot_sectors: ['market:read'],
  get_earnings_history: ['earnings:read'],
  get_groups_and_dca: ['portfolio:read'],
  search_funds: ['market:read'],
  get_transactions: ['earnings:read']
};

const RESOURCE_REQUIRED_SCOPES: Record<string, McpScope[]> = {
  'fundfarm://portfolio/summary': ['portfolio:read'],
  'fundfarm://funds/list': ['portfolio:read'],
  'fundfarm://daily/brief': ['portfolio:read']
};

const PROMPT_REQUIRED_SCOPES: Record<string, McpScope[]> = {
  daily_fund_report: ['portfolio:read'],
  fund_position_review: ['portfolio:read', 'earnings:read']
};

function hasAnyScope(auth: McpAuthContext, required: McpScope[]): boolean {
  return required.some((s) => auth.scopes.has(s));
}

function hasAllScopes(auth: McpAuthContext, required: McpScope[]): boolean {
  return required.every((s) => auth.scopes.has(s));
}

function assertToolPermission(name: string, auth: McpAuthContext): void {
  const req = TOOL_REQUIRED_SCOPES[name];
  if (!req) return;
  if (name === 'get_fund_detail') {
    if (!hasAnyScope(auth, req)) {
      throw new Error(
        `权限不足：调用 ${name} 需要 ${req.map((s) => `${s}（${MCP_SCOPE_LABELS[s]}）`).join(' 或 ')} 权限`
      );
    }
    return;
  }
  if (!hasAllScopes(auth, req)) {
    const missing = req.filter((s) => !auth.scopes.has(s));
    throw new Error(
      `权限不足：调用 ${name} 缺少 ${missing.map((s) => `${s}（${MCP_SCOPE_LABELS[s]}）`).join('、')} 权限`
    );
  }
}

function assertGroupAccess(auth: McpAuthContext, scopeId: string, scopeName?: string): void {
  if (!auth.allowedGroups) return;
  if (auth.allowedGroups.includes(scopeId) || (scopeName && auth.allowedGroups.includes(scopeName))) {
    return;
  }
  throw new Error(`权限不足：当前 API Key 无权访问分组「${scopeName || scopeId}」`);
}

export function getAuthorizedTools(auth: McpAuthContext): McpToolDefinition[] {
  return MCP_TOOLS.filter((tool) => {
    const req = TOOL_REQUIRED_SCOPES[tool.name];
    if (!req) return true;
    return tool.name === 'get_fund_detail' ? hasAnyScope(auth, req) : hasAllScopes(auth, req);
  });
}

export function getAuthorizedResources(auth: McpAuthContext): McpResourceDefinition[] {
  return MCP_RESOURCES.filter((res) => {
    const req = RESOURCE_REQUIRED_SCOPES[res.uri];
    if (!req) return true;
    return hasAllScopes(auth, req);
  });
}

export function getAuthorizedPrompts(auth: McpAuthContext): McpPromptDefinition[] {
  return MCP_PROMPTS.filter((prompt) => {
    const req = PROMPT_REQUIRED_SCOPES[prompt.name];
    if (!req) return true;
    return hasAllScopes(auth, req);
  });
}

function resolveDefaultScopeArg(rawScope: unknown, auth: McpAuthContext): unknown {
  if (isString(rawScope) && rawScope.trim()) return rawScope.trim();
  if (auth.allowedGroups && auth.allowedGroups.length > 0 && !auth.allowedGroups.includes('all')) {
    return auth.allowedGroups[0];
  }
  return rawScope;
}

async function handleGetDailyBrief(args: Record<string, unknown>, auth: McpAuthContext) {
  const scopeArg = resolveDefaultScopeArg(args.scope, auth);
  const canReadMarket = auth.scopes.has('market:read');
  const [{ data, updatedAt, scope, liveMap, rows }, indices, sentimentOverview, hotSectorsRes] = await Promise.all([
    fetchScopeRows(scopeArg, true, auth),
    canReadMarket ? fetchServerMarketIndices(CORE_MONITOR_INDEX_CODES) : Promise.resolve([]),
    canReadMarket ? getMarketOverview().catch(() => null) : Promise.resolve(null),
    canReadMarket
      ? getHotSectors({ type: 'industry_l1', period: '1d', sort: 'hot', limit: 5 }).catch(() => null)
      : Promise.resolve(null)
  ]);

  const overview = buildSummaryFromRows(rows, data, scope, updatedAt, true, Object.keys(liveMap).length);
  const alerts = buildAlerts(rows);

  return {
    ...overview,
    coreIndices: indices,
    marketSentiment: sentimentOverview
      ? {
          tradeDate: sentimentOverview.tradeDate,
          sessionLabel: sentimentOverview.sessionLabel,
          score: sentimentOverview.score,
          level: sentimentOverview.level,
          label: sentimentOverview.label,
          summary: sentimentOverview.summary,
          upCount: sentimentOverview.breadth.upCount,
          downCount: sentimentOverview.breadth.downCount,
          upRatio: sentimentOverview.breadth.upRatio,
          limitUpCount: sentimentOverview.limitStats?.limitUpCount ?? null,
          limitDownCount: sentimentOverview.limitStats?.limitDownCount ?? null,
          sealRate: sentimentOverview.limitStats?.sealRate ?? null,
          turnoverAmount: sentimentOverview.turnover.totalAmount,
          mainNetInflow: sentimentOverview.mainNetInflow,
          styleLeader: sentimentOverview.styleComparison.leader
        }
      : null,
    hotSectorsTop5: hotSectorsRes
      ? hotSectorsRes.items.map((s) => ({
          code: s.code,
          name: s.name,
          hotScore: s.hotScore,
          changePct1d: s.changePct1d,
          changePct5d: s.changePct5d,
          mainNetInflow1d: s.mainNetInflow1d,
          limitUpCount: s.limitUpCount
        }))
      : [],
    alerts,
    funds: rows.map((r) => ({
      code: r.code,
      name: r.name,
      navStatus: r.navStatus,
      dwjz: r.dwjz,
      jzrq: r.jzrq,
      effectiveChangePercent: r.effectiveChangePercent,
      effectiveChangeDate: r.effectiveChangeDate,
      yesterdayZzl: r.yesterdayZzl,
      consecutiveDays: r.consecutiveDays,
      drawdownFrom1YHigh: r.drawdownFrom1YHigh,
      estimateError: r.estimateError,
      holdingAmount: r.holding?.holdingAmount ?? null,
      holdingRatio: r.holding?.holdingRatio ?? null,
      profitToday: r.holding?.profitToday ?? null,
      profitTotal: r.holding?.profitTotal ?? null,
      profitRatio: r.holding?.profitRatio ?? null
    }))
  };
}

async function handleGetPortfolioSummary(args: Record<string, unknown>, auth: McpAuthContext) {
  const includeLive = isBoolean(args.includeLiveValuation) ? args.includeLiveValuation : true;
  const { data, updatedAt, scope, liveMap, rows } = await fetchScopeRows(args.scope, includeLive, auth);
  return buildSummaryFromRows(rows, data, scope, updatedAt, includeLive, Object.keys(liveMap).length);
}

async function handleListFunds(args: Record<string, unknown>, auth: McpAuthContext) {
  const includeLive = isBoolean(args.includeLiveValuation) ? args.includeLiveValuation : true;
  const { updatedAt, scope, rows: rawRows } = await fetchScopeRows(args.scope, includeLive, auth);
  const keyword = isString(args.keyword) ? args.keyword.trim().toLowerCase() : '';
  const onlyHoldings = Boolean(args.onlyHoldings);
  const sortBy = isString(args.sortBy) ? args.sortBy : 'default';
  const defaultOrder = sortBy === 'default' || sortBy === 'name' ? 'asc' : 'desc';
  const sortOrder = args.sortOrder === 'asc' || args.sortOrder === 'desc' ? args.sortOrder : defaultOrder;

  let rows = rawRows;

  if (onlyHoldings) {
    rows = rows.filter((r) => Boolean(r.holding));
  }

  if (keyword) {
    rows = rows.filter(
      (r) =>
        r.code.toLowerCase().includes(keyword) ||
        r.name.toLowerCase().includes(keyword) ||
        r.tags.some((t) => t.toLowerCase().includes(keyword))
    );
  }

  const getSortValue = (r: (typeof rows)[number]): number | string | null => {
    switch (sortBy) {
      case 'change':
        return r.effectiveChangePercent ?? null;
      case 'gszzl':
        return r.gszzl ?? r.effectiveChangePercent ?? null;
      case 'zzl':
        return r.zzl ?? null;
      case 'holdingAmount':
        return r.holding?.holdingAmount ?? null;
      case 'profitTotal':
        return r.holding?.profitTotal ?? null;
      case 'profitRatio':
        return r.holding?.profitRatio ?? null;
      case 'profitToday':
        return r.holding?.profitToday ?? null;
      case 'holdingRatio':
        return r.holding?.holdingRatio ?? null;
      case 'drawdownFrom1YHigh':
        return r.drawdownFrom1YHigh ?? null;
      case 'name':
        return r.name;
      default:
        return null;
    }
  };

  if (sortBy !== 'default') {
    const dir = sortOrder === 'asc' ? 1 : -1;
    rows = [...rows].sort((a, b) => {
      const va = getSortValue(a);
      const vb = getSortValue(b);
      if (isNil(va) && isNil(vb)) return 0;
      if (isNil(va)) return 1;
      if (isNil(vb)) return -1;
      if (isString(va) && isString(vb)) return va.localeCompare(vb, 'zh-CN') * dir;
      return (Number(va) - Number(vb)) * dir;
    });
  }

  return {
    scope: { id: scope.id, name: scope.name },
    marketSession: getMarketSessionInfo(),
    syncedAt: updatedAt,
    count: rows.length,
    funds: rows
  };
}

async function handleGetFundDetail(args: Record<string, unknown>, auth: McpAuthContext) {
  const code = isString(args.code) ? args.code.trim() : '';
  if (!/^\d{6}$/.test(code)) {
    throw new Error('请提供有效的 6 位基金代码，例如 110022');
  }

  const canReadPortfolio = auth.scopes.has('portfolio:read');
  const canReadEarnings = auth.scopes.has('earnings:read');

  const { data } = getAllData();
  const scope = resolveScope(data, resolveDefaultScopeArg(args.scope, auth));
  if (canReadPortfolio) {
    assertGroupAccess(auth, scope.id, scope.name);
  }
  const includeHistory = isBoolean(args.includeHistory) ? args.includeHistory : true;
  const historyDays = isNumber(args.historyDays) ? args.historyDays : 30;

  const [liveMap, trendMetrics] = await Promise.all([
    fetchLiveValuations([code]),
    includeHistory ? fetchFundTrendMetrics(code, historyDays).catch(() => null) : Promise.resolve(null)
  ]);

  const storedFunds = getArray(data.funds) as StoredFund[];
  const stored = canReadPortfolio ? storedFunds.find((f) => f?.code === code) : undefined;
  const baseFund: StoredFund = stored || { code, name: liveMap[code]?.name || trendMetrics?.name || code };
  const merged = mergeFundWithMarketData(baseFund, liveMap[code], trendMetrics || undefined);

  const parsedHolding = canReadPortfolio ? parseHolding(scope.holdingsMap[code]) : null;
  const holding = parsedHolding ? computeHoldingMetrics(merged, parsedHolding) : null;

  const favorites = canReadPortfolio
    ? new Set(getArray(data.favorites).map((c) => String(c).trim()))
    : new Set<string>();
  const groups = canReadPortfolio
    ? (getArray(data.groups) as StoredGroup[])
        .filter((g) => g && !g.isPreset && getArray(g.codes).includes(code))
        .map((g) => ({ id: g.id, name: g.name }))
    : [];
  const tags = canReadPortfolio
    ? (getArray(data.tags) as StoredTag[])
        .filter((t) => t && isString(t.name) && getArray(t.fundCodes).includes(code))
        .map((t) => t.name)
    : [];

  const scopedDaily = canReadEarnings ? getScopedDailyEarningsMap(data, scope.earningsScope) : {};
  const dailyList = canReadEarnings
    ? getArray(scopedDaily[code])
        .map(normalizeDailyEarning)
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
        .slice(-30)
    : [];

  const dcaRaw = canReadPortfolio ? getRecord(data.dcaPlans) : {};
  const dcaScopeKey = scope.id === 'all' || scope.id === 'fav' ? DCA_SCOPE_GLOBAL : scope.id;
  const scopedDcaMap = isPlainObject(dcaRaw[dcaScopeKey])
    ? getRecord(dcaRaw[dcaScopeKey])
    : dcaScopeKey === DCA_SCOPE_GLOBAL
      ? dcaRaw
      : {};
  const dcaPlan = canReadPortfolio && isPlainObject(scopedDcaMap[code]) ? scopedDcaMap[code] : null;

  const txAll = canReadEarnings ? getRecord(data.transactions) : {};
  const txList = canReadEarnings
    ? getArray(txAll[code])
        .filter((tx: any) => (scope.id === 'all' || scope.id === 'fav' ? !tx?.groupId : tx?.groupId === scope.id))
        .sort((a: any, b: any) => (b?.timestamp || 0) - (a?.timestamp || 0))
        .slice(0, 20)
    : [];

  return {
    scope: { id: scope.id, name: scope.name },
    marketSession: getMarketSessionInfo(),
    inWatchlist: canReadPortfolio ? Boolean(stored) : null,
    isFavorite: canReadPortfolio ? favorites.has(code) : null,
    fund: merged,
    groups,
    tags,
    holding,
    periodReturns: trendMetrics?.periodReturns || null,
    navHistory: trendMetrics?.history || [],
    dailyEarnings: dailyList,
    dcaPlan,
    recentTransactions: txList
  };
}

async function handleGetMarketIndices(args: Record<string, unknown>) {
  const onlySelected = Boolean(args.onlySelected);
  let codes: string[] | undefined;

  if (isArray(args.codes) && args.codes.length > 0) {
    codes = args.codes.filter((c): c is string => isString(c) && c.trim().length > 0).map((c) => c.trim());
  } else if (onlySelected) {
    const { data } = getAllData();
    const settings = getRecord(data.customSettings);
    const selected = getArray(settings.marketIndexSelected).filter(
      (c): c is string => isString(c) && c.trim().length > 0
    );
    if (selected.length > 0) {
      codes = selected;
    }
  }

  const indices = await fetchServerMarketIndices(codes);
  return {
    asOf: dayjs().tz(DEFAULT_TZ).format('YYYY-MM-DD HH:mm:ss'),
    marketSession: getMarketSessionInfo(),
    count: indices.length,
    indices
  };
}

async function handleGetMarketSentiment(args: Record<string, unknown>) {
  const forceRefresh = Boolean(args.forceRefresh);
  const overview = await getMarketOverview({ forceRefresh });
  return overview as unknown as Record<string, unknown>;
}

async function handleGetCapitalFlows(args: Record<string, unknown>) {
  const rawDays = isNumber(args.days) ? args.days : Number(args.days);
  const days = Number.isFinite(rawDays) ? Math.max(5, Math.min(20, Math.floor(rawDays))) : 10;
  const rawPeriod = isString(args.sectorPeriod) ? args.sectorPeriod : '1d';
  const sectorPeriod: SectorPeriod = rawPeriod === '5d' || rawPeriod === '10d' ? rawPeriod : '1d';

  const flows = await getMarketFlows({ days, sectorPeriod });
  // 精简分时点位以控制 MCP 返回上下文体积（每10分钟抽样 + 保留首尾）
  const sampledIntraday = flows.intradaySeries.filter(
    (_pt, idx, arr) => idx === 0 || idx === arr.length - 1 || idx % 10 === 0
  );
  return {
    ...flows,
    intradaySeries: sampledIntraday
  } as unknown as Record<string, unknown>;
}

async function handleGetHotSectors(args: Record<string, unknown>, auth: McpAuthContext) {
  const rawType = isString(args.type) ? args.type : 'industry_l1';
  const type: SectorCategory = rawType === 'industry_l2' || rawType === 'concept' ? rawType : 'industry_l1';

  const rawPeriod = isString(args.period) ? args.period : '1d';
  const period: SectorPeriod = rawPeriod === '5d' || rawPeriod === '10d' ? rawPeriod : '1d';

  const rawSort = isString(args.sortBy) ? args.sortBy : 'hot';
  const sort: SectorSortKey =
    rawSort === 'change_pct' || rawSort === 'net_inflow' || rawSort === 'net_ratio' ? rawSort : 'hot';

  const order: 'desc' | 'asc' = args.order === 'asc' ? 'asc' : 'desc';
  const filterNoise = args.filterNoise !== false;
  const rawLimit = isNumber(args.limit) ? args.limit : Number(args.limit);
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(60, Math.floor(rawLimit))) : 15;

  const res = await getHotSectors({ type, period, sort, order, filterNoise, limit });

  // 若具备持仓读权限，按 allowedGroups 严格隔离后附带持仓共振基金统计
  let holdingResonance: Record<string, string[]> = {};
  if (auth.scopes.has('portfolio:read')) {
    try {
      const { data } = getAllData();
      const holdingCodeSet = new Set<string>();
      const allowAll = !auth.allowedGroups || auth.allowedGroups.includes('all');

      if (allowAll) {
        const rawHoldings = getRecord(data.holdings);
        for (const [code, h] of Object.entries(rawHoldings)) {
          if (parseHolding(h).share > 0) holdingCodeSet.add(code);
        }
      } else {
        const rawGroupHoldings = getRecord(data.groupHoldings);
        const rawHoldings = getRecord(data.holdings);
        const groups = getArray(data.groups);
        for (const allowed of auth.allowedGroups!) {
          if (allowed === 'fav') {
            const favCodes = getArray(data.favorites).filter((c): c is string => isString(c));
            for (const code of favCodes) {
              if (parseHolding(rawHoldings[code]).share > 0) holdingCodeSet.add(code);
            }
          } else {
            const matchedGroup = groups.find(
              (g: any) => isPlainObject(g) && (String(g.id) === allowed || String(g.name) === allowed)
            ) as Record<string, unknown> | undefined;
            const gid = matchedGroup ? String(matchedGroup.id) : allowed;
            const bucket = getRecord(rawGroupHoldings[gid]);
            for (const [code, h] of Object.entries(bucket)) {
              if (parseHolding(h).share > 0) holdingCodeSet.add(code);
            }
          }
        }
      }

      const holdingCodes = Array.from(holdingCodeSet);
      if (holdingCodes.length > 0) {
        holdingResonance = computeHoldingSectorResonance(holdingCodes, res.items);
      }
    } catch {
      // ignore resonance errors
    }
  }

  return {
    ...res,
    holdingResonance
  } as unknown as Record<string, unknown>;
}

async function handleGetEarningsHistory(args: Record<string, unknown>, auth: McpAuthContext) {
  const { data } = getAllData();
  const scope = resolveScope(data, resolveDefaultScopeArg(args.scope, auth));
  assertGroupAccess(auth, scope.id, scope.name);
  const code = isString(args.code) && args.code.trim() ? args.code.trim() : null;
  const startDateArg = isString(args.startDate) && /^\d{4}-\d{2}-\d{2}$/.test(args.startDate) ? args.startDate : null;
  const endDateArg = isString(args.endDate) && /^\d{4}-\d{2}-\d{2}$/.test(args.endDate) ? args.endDate : null;
  const days = isNumber(args.days) ? Math.min(Math.max(Math.floor(args.days), 1), 365) : 30;

  const endDate = endDateArg || dayjs().tz(DEFAULT_TZ).format('YYYY-MM-DD');
  const startDate =
    startDateArg ||
    dayjs
      .tz(endDate, DEFAULT_TZ)
      .subtract(days - 1, 'day')
      .format('YYYY-MM-DD');

  const scopedDaily = getScopedDailyEarningsMap(data, scope.earningsScope);
  const rawSeries = code
    ? getArray(scopedDaily[code])
        .map(normalizeDailyEarning)
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
        .sort((a, b) => a.date.localeCompare(b.date))
    : aggregatePortfolioDailyEarnings(scopedDaily);

  const items = rawSeries.filter((item) => item.date >= startDate && item.date <= endDate);

  let totalEarnings = 0;
  let winDays = 0;
  let lossDays = 0;
  let flatDays = 0;
  let bestDay: { date: string; earnings: number } | null = null;
  let worstDay: { date: string; earnings: number } | null = null;

  for (const item of items) {
    totalEarnings += item.earnings;
    if (item.earnings > 0) winDays++;
    else if (item.earnings < 0) lossDays++;
    else flatDays++;

    if (!bestDay || item.earnings > bestDay.earnings) {
      bestDay = { date: item.date, earnings: roundMoney(item.earnings) };
    }
    if (!worstDay || item.earnings < worstDay.earnings) {
      worstDay = { date: item.date, earnings: roundMoney(item.earnings) };
    }
  }

  const decidedDays = winDays + lossDays;

  return {
    scope: { id: scope.id, name: scope.name },
    code,
    range: { startDate, endDate },
    stats: {
      daysCount: items.length,
      totalEarnings: roundMoney(totalEarnings),
      winDays,
      lossDays,
      flatDays,
      winRate: decidedDays > 0 ? roundRate((winDays / decidedDays) * 100) : null,
      bestDay,
      worstDay
    },
    items: items.map((item) => ({
      date: item.date,
      earnings: roundMoney(item.earnings),
      rate: !isNil(item.rate)
        ? roundRate(item.rate)
        : !isNil(item.baseCostAmount) && item.baseCostAmount > 0
          ? roundRate((item.earnings / item.baseCostAmount) * 100)
          : null
    }))
  };
}

async function handleGetGroupsAndDca(auth: McpAuthContext) {
  const { data, updatedAt } = getAllData();
  const groups = getArray(data.groups) as StoredGroup[];
  const allowedSet = auth.allowedGroups ? new Set(auth.allowedGroups) : null;
  const allowAllGlobal = !allowedSet || allowedSet.has('all');
  const favorites =
    allowAllGlobal || allowedSet?.has('fav')
      ? getArray(data.favorites)
          .map((c) => String(c).trim())
          .filter(Boolean)
      : [];
  const funds = getArray(data.funds) as StoredFund[];
  const fundsMap = new Map(funds.map((f) => [f.code, f]));
  const groupHoldings = getRecord(data.groupHoldings);
  const globalHoldings = getRecord(data.holdings);

  const summarizeGroupHoldings = (holdingsMap: Record<string, unknown>, codes: string[]) => {
    let totalAmount = 0;
    let holdingCount = 0;
    for (const code of codes) {
      const h = parseHolding(holdingsMap[code]);
      if (!h) continue;
      holdingCount++;
      const f = fundsMap.get(code);
      const unitVal = toFiniteNumber(f?.dwjz) ?? toFiniteNumber(f?.gsz) ?? h.cost;
      totalAmount += h.share * unitVal;
    }
    return { holdingCount, estimatedAmount: roundMoney(totalAmount) };
  };

  const formattedGroups = groups
    .filter(
      (g) => !allowedSet || allowedSet.has(g.id) || allowedSet.has(g.name) || (g.isPreset && allowedSet.has('fav'))
    )
    .map((g) => {
      const isFav = g.id === 'fav' || g.isPreset;
      const codes = isFav
        ? favorites
        : getArray(g.codes)
            .map((c) => String(c).trim())
            .filter(Boolean);
      const holdingsMap = isFav ? globalHoldings : getRecord(groupHoldings[g.id]);
      const stats = summarizeGroupHoldings(holdingsMap, codes);
      return {
        id: g.id,
        name: g.name,
        isPreset: Boolean(g.isPreset),
        fundCount: codes.length,
        holdingCount: stats.holdingCount,
        estimatedAmount: stats.estimatedAmount,
        codes
      };
    });

  const pendingTrades = getArray(data.pendingTrades).filter((t: any) => {
    if (!allowedSet) return true;
    const txScope = t?.groupId || 'all';
    return allowedSet.has(txScope);
  });
  const rawDcaPlans = getRecord(data.dcaPlans);
  const dcaPlans: Record<string, any> = {};
  for (const [k, v] of Object.entries(rawDcaPlans)) {
    const scopeKey = k === DCA_SCOPE_GLOBAL ? 'all' : k;
    if (!allowedSet || allowedSet.has(scopeKey)) {
      dcaPlans[k] = v;
    }
  }

  return {
    syncedAt: updatedAt,
    groups: formattedGroups,
    favorites,
    pendingTrades,
    dcaPlans
  };
}

async function handleSearchFunds(args: Record<string, unknown>) {
  const query = isString(args.query) ? args.query.trim() : '';
  if (!query) {
    throw new Error('请提供搜索关键词 query');
  }
  const limit = isNumber(args.limit) ? args.limit : 10;
  const results = await searchServerFunds(query, limit);
  return {
    query,
    count: results.length,
    results
  };
}

async function handleGetTransactions(args: Record<string, unknown>, auth: McpAuthContext) {
  const { data } = getAllData();
  const codeFilter = isString(args.code) && args.code.trim() ? args.code.trim() : null;
  const typeFilter = args.type === 'buy' || args.type === 'sell' ? args.type : null;
  const limit = isNumber(args.limit) ? Math.min(Math.max(Math.floor(args.limit), 1), 200) : 50;

  let scopeId: string | null = null;
  if (isString(args.scope) && args.scope.trim()) {
    const resolved = resolveScope(data, args.scope);
    assertGroupAccess(auth, resolved.id, resolved.name);
    scopeId = resolved.id === 'fav' ? 'all' : resolved.id;
  }

  const allowedSet = auth.allowedGroups ? new Set(auth.allowedGroups) : null;
  const fundsMap = new Map((getArray(data.funds) as StoredFund[]).map((f) => [f.code, f.name || f.code]));
  const txRecord = getRecord(data.transactions);
  const flattened: any[] = [];

  for (const [fundCode, list] of Object.entries(txRecord)) {
    if (codeFilter && fundCode !== codeFilter) continue;
    for (const tx of getArray(list)) {
      if (!isObject(tx)) continue;
      const rec = tx as Record<string, any>;
      if (typeFilter && rec.type !== typeFilter) continue;
      const txScope = rec.groupId || 'all';
      if (scopeId && txScope !== scopeId) continue;
      if (allowedSet && !allowedSet.has(txScope)) continue;

      flattened.push({
        ...rec,
        fundCode: rec.fundCode || fundCode,
        fundName: rec.fundName || fundsMap.get(fundCode) || fundCode
      });
    }
  }

  flattened.sort((a, b) => {
    const dateDiff = String(b.date || '').localeCompare(String(a.date || ''));
    if (dateDiff !== 0) return dateDiff;
    return (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0);
  });

  return {
    count: Math.min(flattened.length, limit),
    totalMatched: flattened.length,
    transactions: flattened.slice(0, limit)
  };
}

function toToolResult(payload: Record<string, unknown>): McpToolResult {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(payload, null, 2)
      }
    ],
    structuredContent: payload
  };
}

export async function callMcpTool(
  name: string,
  rawArgs: unknown,
  auth: McpAuthContext = createFullMcpAuthContext()
): Promise<McpToolResult> {
  const args = isPlainObject(rawArgs) ? (rawArgs as Record<string, unknown>) : {};
  try {
    assertToolPermission(name, auth);
    switch (name) {
      case 'get_daily_brief':
        return toToolResult(await handleGetDailyBrief(args, auth));
      case 'get_portfolio_summary':
        return toToolResult(await handleGetPortfolioSummary(args, auth));
      case 'list_funds':
        return toToolResult(await handleListFunds(args, auth));
      case 'get_fund_detail':
        return toToolResult(await handleGetFundDetail(args, auth));
      case 'get_market_indices':
        return toToolResult(await handleGetMarketIndices(args));
      case 'get_market_sentiment':
        return toToolResult(await handleGetMarketSentiment(args));
      case 'get_capital_flows':
        return toToolResult(await handleGetCapitalFlows(args));
      case 'get_hot_sectors':
        return toToolResult(await handleGetHotSectors(args, auth));
      case 'get_earnings_history':
        return toToolResult(await handleGetEarningsHistory(args, auth));
      case 'get_groups_and_dca':
        return toToolResult(await handleGetGroupsAndDca(auth));
      case 'search_funds':
        return toToolResult(await handleSearchFunds(args));
      case 'get_transactions':
        return toToolResult(await handleGetTransactions(args, auth));
      default:
        return {
          isError: true,
          content: [{ type: 'text', text: `未知工具: ${name}` }]
        };
    }
  } catch (err: any) {
    return {
      isError: true,
      content: [{ type: 'text', text: err?.message || '工具执行失败' }]
    };
  }
}

export async function readMcpResource(
  uri: string,
  auth: McpAuthContext = createFullMcpAuthContext()
): Promise<{ uri: string; mimeType: string; text: string }> {
  const req = RESOURCE_REQUIRED_SCOPES[uri];
  if (req && !hasAllScopes(auth, req)) {
    const missing = req.filter((s) => !auth.scopes.has(s));
    throw new Error(`权限不足：读取资源 ${uri} 缺少 ${missing.map((s) => MCP_SCOPE_LABELS[s]).join('、')} 权限`);
  }

  switch (uri) {
    case 'fundfarm://portfolio/summary': {
      const payload = await handleGetPortfolioSummary({}, auth);
      return {
        uri,
        mimeType: 'application/json',
        text: JSON.stringify(payload, null, 2)
      };
    }
    case 'fundfarm://funds/list': {
      const payload = await handleListFunds({}, auth);
      return {
        uri,
        mimeType: 'application/json',
        text: JSON.stringify(payload, null, 2)
      };
    }
    case 'fundfarm://daily/brief': {
      const payload = await handleGetDailyBrief({}, auth);
      return {
        uri,
        mimeType: 'application/json',
        text: JSON.stringify(payload, null, 2)
      };
    }
    default:
      throw new Error(`未知资源: ${uri}`);
  }
}

export function getMcpPrompt(name: string, rawArgs: unknown, auth: McpAuthContext = createFullMcpAuthContext()) {
  const req = PROMPT_REQUIRED_SCOPES[name];
  if (req && !hasAllScopes(auth, req)) {
    return null;
  }
  const args = isPlainObject(rawArgs) ? (rawArgs as Record<string, unknown>) : {};
  switch (name) {
    case 'daily_fund_report': {
      const scope = isString(args.scope) && args.scope.trim() ? args.scope.trim() : 'all';
      return {
        description: '今日养基日报',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `请调用 get_daily_brief(scope="${scope}")，用简洁直观的中文整理一份今日养基日报：1) 当前市场时段与核心大盘指数表现；2) 组合总市值、今日盈亏（明确区分已确认净值收益与估值收益）和累计盈亏；3) 净值更新进度（哪些已出正式净值、哪些估值中、哪些QDII待更新）；4) 领涨/领跌基金与持仓明细表；5) alerts 中的异动提醒与待处理交易。不要给出买卖建议。`
            }
          }
        ]
      };
    }
    case 'fund_position_review': {
      const days = isNumber(args.days) || isString(args.days) ? Number(args.days) || 30 : 30;
      return {
        description: '持仓结构与回撤复盘',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `请同时调用 list_funds(onlyHoldings=true, sortBy="holdingAmount") 与 get_earnings_history(days=${days})，从客观数据角度做一次持仓复盘：1) 仓位占比与前3大集中度；2) 各基金距近1年高点回撤与连涨跌天数；3) 成本偏离度与累计盈亏分布；4) 近 ${days} 天收益胜率与最大单日盈利/亏损。`
            }
          }
        ]
      };
    }
    default:
      return null;
  }
}
