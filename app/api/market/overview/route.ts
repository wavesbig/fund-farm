import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { verifyRequestAuth } from '@/app/lib/auth';
import { getMarketOverview } from '@/app/lib/market/intelligence';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    if (!verifyRequestAuth(request)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const forceRefresh = request.nextUrl.searchParams.get('force') === '1';
    const data = await getMarketOverview({ forceRefresh });

    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    console.error('[api/market/overview] error:', err);
    return NextResponse.json({ success: false, error: err?.message || '获取市场情绪数据失败' }, { status: 500 });
  }
}
