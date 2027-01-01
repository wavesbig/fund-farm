import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { verifyRequestAuth } from '@/app/lib/auth';
import { getMarketFlows } from '@/app/lib/market/intelligence';
import type { SectorPeriod } from '@/app/lib/market/types';

export const dynamic = 'force-dynamic';

const VALID_PERIODS = new Set<SectorPeriod>(['1d', '5d', '10d']);

export async function GET(request: NextRequest) {
  try {
    if (!verifyRequestAuth(request)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const sp = request.nextUrl.searchParams;
    const rawDays = Number(sp.get('days') || '10');
    const days = Number.isFinite(rawDays) ? Math.max(5, Math.min(20, Math.floor(rawDays))) : 10;

    const rawPeriod = sp.get('sectorPeriod') as SectorPeriod | null;
    const sectorPeriod: SectorPeriod = rawPeriod && VALID_PERIODS.has(rawPeriod) ? rawPeriod : '1d';
    const forceRefresh = sp.get('force') === '1';

    const data = await getMarketFlows({ days, sectorPeriod, forceRefresh });
    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    console.error('[api/market/flows] error:', err);
    return NextResponse.json({ success: false, error: err?.message || '获取资金流向数据失败' }, { status: 500 });
  }
}
