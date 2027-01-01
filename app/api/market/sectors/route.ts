import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { verifyRequestAuth } from '@/app/lib/auth';
import { getHotSectors } from '@/app/lib/market/intelligence';
import { computeHoldingSectorResonance } from '@/app/lib/market/sectorFundMatcher';
import type { SectorCategory, SectorPeriod, SectorSortKey } from '@/app/lib/market/types';

export const dynamic = 'force-dynamic';

const VALID_TYPES = new Set<SectorCategory>(['industry_l1', 'industry_l2', 'concept']);
const VALID_PERIODS = new Set<SectorPeriod>(['1d', '5d', '10d']);
const VALID_SORTS = new Set<SectorSortKey>(['hot', 'change_pct', 'net_inflow', 'net_ratio']);

export async function GET(request: NextRequest) {
  try {
    if (!verifyRequestAuth(request)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const sp = request.nextUrl.searchParams;
    const rawType = sp.get('type') as SectorCategory | null;
    const type: SectorCategory = rawType && VALID_TYPES.has(rawType) ? rawType : 'industry_l1';

    const rawPeriod = sp.get('period') as SectorPeriod | null;
    const period: SectorPeriod = rawPeriod && VALID_PERIODS.has(rawPeriod) ? rawPeriod : '1d';

    const rawSort = sp.get('sort') as SectorSortKey | null;
    const sort: SectorSortKey = rawSort && VALID_SORTS.has(rawSort) ? rawSort : 'hot';

    const order: 'desc' | 'asc' = sp.get('order') === 'asc' ? 'asc' : 'desc';
    const filterNoise = sp.get('filterNoise') !== '0';
    const forceRefresh = sp.get('force') === '1';

    const rawLimit = Number(sp.get('limit') || '30');
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(600, Math.floor(rawLimit))) : 30;

    const data = await getHotSectors({
      type,
      period,
      sort,
      order,
      filterNoise,
      limit,
      forceRefresh
    });

    const codesParam = sp.get('holdingCodes') || '';
    const holdingCodes = codesParam
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^\d{6}$/.test(s))
      .slice(0, 200);

    const holdingResonance = holdingCodes.length > 0 ? computeHoldingSectorResonance(holdingCodes, data.items) : {};

    return NextResponse.json({
      success: true,
      data: {
        ...data,
        holdingResonance
      }
    });
  } catch (err: any) {
    console.error('[api/market/sectors] error:', err);
    return NextResponse.json({ success: false, error: err?.message || '获取热点板块数据失败' }, { status: 500 });
  }
}
