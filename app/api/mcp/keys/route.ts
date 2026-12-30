import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { verifyRequestAuth } from '@/app/lib/auth';
import { getAllData } from '@/app/lib/sqliteDb';
import { isArray, isObject, isString } from 'lodash';
import { getMcpApiKey } from '@/app/lib/mcp/auth';
import {
  ALL_MCP_SCOPES,
  MCP_SCOPE_LABELS,
  createMcpApiKey,
  deleteMcpApiKey,
  listMcpApiKeys,
  updateMcpApiKey
} from '@/app/lib/mcp/keys';

export const dynamic = 'force-dynamic';

function unauthorized() {
  return NextResponse.json({ success: false, error: '未授权，请先登录系统' }, { status: 401 });
}

function getAvailableGroups() {
  try {
    const { data } = getAllData();
    const groups = isArray(data.groups) ? data.groups : [];
    const customGroups = groups
      .filter((g: unknown): g is { id: string; name: string; isPreset?: boolean } => {
        if (!isObject(g)) return false;
        const rec = g as Record<string, unknown>;
        return isString(rec.id) && isString(rec.name) && rec.id !== 'fav' && !rec.isPreset;
      })
      .map((g) => ({ id: g.id, name: g.name }));

    return [{ id: 'all', name: '全部（全局持仓）' }, { id: 'fav', name: '自选' }, ...customGroups];
  } catch {
    return [
      { id: 'all', name: '全部（全局持仓）' },
      { id: 'fav', name: '自选' }
    ];
  }
}

/**
 * GET: 列出所有 MCP API Key 元信息（绝不返回哈希或明文）、可用权限与分组
 * 仅允许已登录系统会话调用（MCP API Key 无法调用此管理接口）
 */
export async function GET(request: NextRequest) {
  if (!verifyRequestAuth(request)) return unauthorized();

  try {
    const keys = listMcpApiKeys();
    return NextResponse.json({
      success: true,
      endpoint: '/api/mcp',
      envKeyConfigured: Boolean(getMcpApiKey()),
      availableScopes: ALL_MCP_SCOPES.map((id) => ({ id, label: MCP_SCOPE_LABELS[id] })),
      availableGroups: getAvailableGroups(),
      keys
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || '读取 API Key 列表失败' }, { status: 500 });
  }
}

/**
 * POST: 生成新的 MCP API Key（明文 secret 仅此次返回）
 */
export async function POST(request: NextRequest) {
  if (!verifyRequestAuth(request)) return unauthorized();

  try {
    const body = await request.json().catch(() => ({}));
    const { record, secret } = createMcpApiKey({
      name: body.name,
      scopes: body.scopes,
      allowedGroups: body.allowedGroups,
      expiresInDays: body.expiresInDays
    });
    return NextResponse.json({
      success: true,
      key: record,
      secret
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || '生成 API Key 失败' }, { status: 400 });
  }
}

/**
 * PATCH: 更新指定 API Key（启用/禁用、改名、调整权限或分组白名单）
 */
export async function PATCH(request: NextRequest) {
  if (!verifyRequestAuth(request)) return unauthorized();

  try {
    const body = await request.json().catch(() => ({}));
    const id = isString(body.id) ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ success: false, error: '缺少 API Key ID' }, { status: 400 });
    }
    const updated = updateMcpApiKey(id, {
      name: body.name,
      enabled: body.enabled,
      scopes: body.scopes,
      allowedGroups: body.allowedGroups
    });
    if (!updated) {
      return NextResponse.json({ success: false, error: '未找到对应的 API Key' }, { status: 404 });
    }
    return NextResponse.json({ success: true, key: updated });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || '更新 API Key 失败' }, { status: 400 });
  }
}

/**
 * DELETE: 吊销/删除指定 API Key
 */
export async function DELETE(request: NextRequest) {
  if (!verifyRequestAuth(request)) return unauthorized();

  try {
    const body = await request.json().catch(() => ({}));
    const id = isString(body.id) ? body.id.trim() : new URL(request.url).searchParams.get('id') || '';
    if (!id.trim()) {
      return NextResponse.json({ success: false, error: '缺少 API Key ID' }, { status: 400 });
    }
    const deleted = deleteMcpApiKey(id.trim());
    if (!deleted) {
      return NextResponse.json({ success: false, error: '未找到对应的 API Key' }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || '删除 API Key 失败' }, { status: 500 });
  }
}
