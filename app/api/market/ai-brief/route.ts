import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import OpenAI from 'openai';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { isArray, isString } from 'lodash';
import { DEFAULT_TZ } from '@/app/constants';
import { verifyRequestAuth } from '@/app/lib/auth';
import { resolveAiConfig } from '@/app/lib/aiConfig';
import { getHotSectors, getMarketFlows, getMarketOverview } from '@/app/lib/market/intelligence';
import { computeHoldingSectorResonance } from '@/app/lib/market/sectorFundMatcher';
import type { MarketAiBriefResponse } from '@/app/lib/market/types';

dayjs.extend(utc);
dayjs.extend(timezone);

export const dynamic = 'force-dynamic';

const BRIEF_CACHE_TTL_MS = 15 * 60 * 1000;
const briefCache = new Map<string, { expiresAt: number; payload: MarketAiBriefResponse }>();

function formatYi(yuan: number | null | undefined): string {
  if (yuan === null || yuan === undefined || !Number.isFinite(yuan)) return '--';
  const yi = yuan / 1e8;
  return `${yi > 0 ? '+' : ''}${yi.toFixed(1)}亿`;
}

export async function POST(request: NextRequest) {
  try {
    if (!verifyRequestAuth(request)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const { apiKey, baseURL, model, disabledBySettings } = resolveAiConfig(body);

    if (disabledBySettings) {
      return NextResponse.json(
        {
          success: false,
          error: 'AI_DISABLED',
          message: '「AI 助手」总开关已关闭，请在「偏好与设置 → AI 助手」中开启后使用'
        },
        { status: 400 }
      );
    }

    if (!apiKey) {
      return NextResponse.json(
        {
          success: false,
          error: 'NO_API_KEY',
          message: '未配置大模型 API Key，请在「偏好与设置 → AI 助手」中配置后使用'
        },
        { status: 400 }
      );
    }

    const holdingCodes: string[] = isArray(body.holdingCodes)
      ? body.holdingCodes
          .filter((c: unknown): c is string => isString(c) && /^\d{6}$/.test(c.trim()))
          .map((c: string) => c.trim())
          .slice(0, 100)
      : [];
    const force = Boolean(body.force);

    const [overview, flows, sectors1d, sectors5d, concepts1d] = await Promise.all([
      getMarketOverview(),
      getMarketFlows({ days: 5, sectorPeriod: '1d' }),
      getHotSectors({ type: 'industry_l1', period: '1d', sort: 'hot', limit: 31 }),
      getHotSectors({ type: 'industry_l1', period: '5d', sort: 'hot', limit: 8 }),
      getHotSectors({ type: 'concept', period: '1d', sort: 'hot', filterNoise: true, limit: 8 })
    ]);

    const resonance = holdingCodes.length > 0 ? computeHoldingSectorResonance(holdingCodes, sectors1d.items) : {};
    const matchedSectorSummary = sectors1d.items
      .filter((s) => (resonance[s.code]?.length || 0) > 0)
      .slice(0, 8)
      .map(
        (s) =>
          `${s.name}(持有${resonance[s.code].length}只，今日${s.changePct1d != null ? `${s.changePct1d > 0 ? '+' : ''}${s.changePct1d}%` : '--'}，5日${s.changePct5d != null ? `${s.changePct5d > 0 ? '+' : ''}${s.changePct5d}%` : '--'})`
      );

    const cacheSig = crypto
      .createHash('sha256')
      .update(`${overview.tradeDate}|${overview.score}|${baseURL}|${model}|${holdingCodes.sort().join(',')}`)
      .digest('hex');

    const cachedEntry = briefCache.get(cacheSig);
    if (!force && cachedEntry && Date.now() < cachedEntry.expiresAt) {
      return NextResponse.json({
        success: true,
        data: { ...cachedEntry.payload, cached: true }
      });
    }

    const factPayload = {
      tradeDate: overview.tradeDate,
      sessionLabel: overview.sessionLabel,
      sentiment: {
        score: overview.score,
        label: overview.label,
        upCount: overview.breadth.upCount,
        downCount: overview.breadth.downCount,
        upRatioPct: overview.breadth.upRatio,
        limitUp: overview.limitStats?.limitUpCount ?? null,
        limitDown: overview.limitStats?.limitDownCount ?? null,
        sealRatePct: overview.limitStats?.sealRate ?? null,
        maxConsecutiveBoards: overview.limitStats?.maxConsecutiveBoards ?? null,
        turnoverWanYi: Number((overview.turnover.totalAmount / 1e12).toFixed(2)),
        vsAvg5dPct: overview.turnover.vsAvg5dRatio,
        styleLeader: overview.styleComparison.leader
      },
      flows: {
        mainNetToday: formatYi(flows.todayStructure?.mainNetInflow),
        mainRatioPct: flows.todayStructure?.mainNetRatio ?? null,
        superLargeToday: formatYi(flows.todayStructure?.superLargeNetInflow),
        smallOrderToday: formatYi(flows.todayStructure?.smallNetInflow),
        consecutiveMainFlowDays: flows.consecutiveMainFlowDays,
        sum5dMainNet: formatYi(flows.sum5dMainNet),
        southboundNetBuy: formatYi(flows.crossBorder?.southboundNetBuy),
        northboundTurnover: formatYi(flows.crossBorder?.northboundTurnover)
      },
      hotIndustryTodayTop5: sectors1d.items.slice(0, 5).map((s) => ({
        name: s.name,
        pct1d: s.changePct1d,
        mainNet1d: formatYi(s.mainNetInflow1d),
        limitUp: s.limitUpCount
      })),
      hotIndustry5dTop5: sectors5d.items.slice(0, 5).map((s) => ({
        name: s.name,
        pct5d: s.changePct5d,
        mainNet5d: formatYi(s.mainNetInflow5d)
      })),
      hotConceptTodayTop5: concepts1d.items.slice(0, 5).map((s) => ({
        name: s.name,
        pct1d: s.changePct1d,
        mainNet1d: formatYi(s.mainNetInflow1d)
      })),
      topOutflowIndustryToday: flows.sectorFlowLeaders.topOutflow.slice(0, 3).map((s) => ({
        name: s.name,
        pct1d: s.changePct1d,
        mainNet1d: formatYi(s.mainNetInflow1d)
      })),
      userHoldingSectorCoverage:
        holdingCodes.length > 0
          ? matchedSectorSummary.length > 0
            ? matchedSectorSummary
            : ['当前持仓基金暂未命中上述热门一级行业']
          : ['未提供持仓代码']
    };

    const client = new OpenAI({
      apiKey,
      baseURL,
      timeout: 35000,
      maxRetries: 1
    });

    const completion = await client.chat.completions.create({
      model,
      temperature: 0.35,
      max_tokens: 550,
      messages: [
        {
          role: 'system',
          content:
            '你是养基场（FundFarm）的客观行情复盘助手。基于给定的真实A股盘面数据，输出简洁、克制、结构化的中文复盘（总字数控制在 260~380 字），严格分三段：\n' +
            '1. **市场温度**：一句话定性情绪、量能与风格强弱。\n' +
            '2. **资金与主线**：概括主力/小单博弈、近5日资金流向、今日与近期领涨主线及资金流出方向。\n' +
            '3. **持仓结构观察**：结合用户的板块覆盖情况给出客观的共振/偏离观察（若未提供持仓则给出一句通用的仓位节奏观察）。\n' +
            '严禁编造数据、严禁给出买卖推荐或具体个股/基金代码推荐，语气冷静专业。'
        },
        {
          role: 'user',
          content: `请基于以下真实快照生成今日盘面简评：\n${JSON.stringify(factPayload, null, 2)}`
        }
      ]
    });

    const content = completion.choices?.[0]?.message?.content?.trim() || '';
    if (!content) {
      throw new Error('模型未返回有效解读内容');
    }

    const payload: MarketAiBriefResponse = {
      asOf: dayjs().tz(DEFAULT_TZ).format('YYYY-MM-DD HH:mm:ss'),
      tradeDate: overview.tradeDate,
      cached: false,
      model,
      content,
      disclaimer: '以上内容由大模型基于公开行情快照自动生成，仅供参考，不构成任何投资建议。'
    };

    briefCache.set(cacheSig, {
      expiresAt: Date.now() + BRIEF_CACHE_TTL_MS,
      payload
    });

    return NextResponse.json({ success: true, data: payload });
  } catch (err: any) {
    console.error('[api/market/ai-brief] error:', err);
    return NextResponse.json({ success: false, error: err?.message || 'AI 盘面解读生成失败' }, { status: 500 });
  }
}
