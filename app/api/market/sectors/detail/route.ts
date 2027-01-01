import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { verifyRequestAuth } from '@/app/lib/auth';
import { getSectorDetail } from '@/app/lib/market/intelligence';
import type { SectorCategory } from '@/app/lib/market/types';

export const dynamic = 'force-dynamic';

const VALID_TYPES = new Set<SectorCategory>(['industry_l1', 'industry_l2', 'concept']);

export async function GET(request: NextRequest) {
  try {
    if (!verifyRequestAuth(request)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const sp = request.nextUrl.searchParams;
    const code = sp.get('code')?.trim() || undefined;
    const name = sp.get('name')?.trim() || undefined;
    const rawType = sp.get('type') as SectorCategory | null;
    const type = rawType && VALID_TYPES.has(rawType) ? rawType : undefined;
    const rawLimit = Number(sp.get('limit') || '20');
    const limit = Number.isFinite(rawLimit) ? Math.max(5, Math.min(40, Math.floor(rawLimit))) : 20;

    if (!code && !name) {
      return NextResponse.json({ success: false, error: '缺少板块 code 或 name 参数' }, { status: 400 });
    }

    const data = await getSectorDetail({ code, name, type, limit });
    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    console.error('[api/market/sectors/detail] error:', err);
    return NextResponse.json({ success: false, error: err?.message || '获取板块关联基金失败' }, { status: 500 });
  }
}
