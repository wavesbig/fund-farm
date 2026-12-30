import crypto from 'node:crypto';
import { isArray, isBoolean, isNil, isNumber, isString } from 'lodash';
import { getSqliteDb } from '@/app/lib/sqliteDb';

export type McpScope = 'portfolio:read' | 'earnings:read' | 'market:read';

export const ALL_MCP_SCOPES: McpScope[] = ['portfolio:read', 'earnings:read', 'market:read'];

export const MCP_SCOPE_LABELS: Record<McpScope, string> = {
  'portfolio:read': '持仓与资产总览',
  'earnings:read': '收益历史与交易流水',
  'market:read': '大盘行情与基金搜索'
};

export interface McpApiKeyRecord {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: McpScope[];
  allowedGroups: string[] | null;
  enabled: boolean;
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface VerifiedMcpKey {
  id: string;
  name: string;
  scopes: McpScope[];
  allowedGroups: string[] | null;
}

export interface CreateMcpApiKeyInput {
  name: string;
  scopes?: unknown;
  allowedGroups?: unknown;
  expiresInDays?: unknown;
}

export function initMcpKeysTable(): void {
  const db = getSqliteDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS mcp_api_keys (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      key_prefix TEXT NOT NULL,
      key_hash TEXT NOT NULL UNIQUE,
      scopes TEXT NOT NULL,
      allowed_groups TEXT,
      enabled INTEGER NOT NULL DEFAULT 1,
      expires_at TEXT,
      last_used_at TEXT,
      created_at TEXT NOT NULL
    );
  `);
}

function hashApiKey(secret: string): string {
  return crypto.createHash('sha256').update(secret, 'utf8').digest('hex');
}

function buildKeyPrefix(secret: string): string {
  if (secret.length <= 16) return `${secret.slice(0, 4)}...`;
  return `${secret.slice(0, 12)}...${secret.slice(-4)}`;
}

export function normalizeScopes(raw: unknown): McpScope[] {
  if (!isArray(raw)) return [...ALL_MCP_SCOPES];
  const valid = new Set<string>(ALL_MCP_SCOPES);
  const dedup = Array.from(new Set(raw.filter((s): s is McpScope => isString(s) && valid.has(s))));
  return dedup;
}

export function normalizeAllowedGroups(raw: unknown): string[] | null {
  if (isNil(raw)) return null;
  if (!isArray(raw)) return null;
  const cleaned = Array.from(
    new Set(raw.filter((g): g is string => isString(g) && g.trim().length > 0).map((g) => g.trim()))
  );
  return cleaned.length > 0 ? cleaned : null;
}

function parseJsonStringArray(raw: string | null | undefined): string[] | null {
  if (!isString(raw) || !raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return isArray(parsed) ? parsed.filter((v): v is string => isString(v)) : null;
  } catch {
    return null;
  }
}

function mapRow(row: any): McpApiKeyRecord {
  const scopesRaw = parseJsonStringArray(row.scopes) || [];
  const validScopes = normalizeScopes(scopesRaw);
  const allowedGroups = normalizeAllowedGroups(parseJsonStringArray(row.allowed_groups));
  return {
    id: String(row.id),
    name: String(row.name),
    keyPrefix: String(row.key_prefix),
    scopes: validScopes,
    allowedGroups,
    enabled: Number(row.enabled) === 1,
    expiresAt: isString(row.expires_at) ? row.expires_at : null,
    lastUsedAt: isString(row.last_used_at) ? row.last_used_at : null,
    createdAt: String(row.created_at)
  };
}

export function listMcpApiKeys(): McpApiKeyRecord[] {
  initMcpKeysTable();
  const db = getSqliteDb();
  const rows = db
    .prepare(
      'SELECT id, name, key_prefix, scopes, allowed_groups, enabled, expires_at, last_used_at, created_at FROM mcp_api_keys ORDER BY created_at DESC'
    )
    .all() as any[];
  return rows.map(mapRow);
}

export function createMcpApiKey(input: CreateMcpApiKeyInput): { record: McpApiKeyRecord; secret: string } {
  const cleanName = isString(input.name) ? input.name.trim() : '';
  if (!cleanName) {
    throw new Error('请填写 API Key 名称');
  }
  if (cleanName.length > 48) {
    throw new Error('名称长度不能超过 48 个字符');
  }

  const scopes = normalizeScopes(input.scopes);
  if (scopes.length === 0) {
    throw new Error('请至少勾选一项访问权限');
  }

  const allowedGroups = normalizeAllowedGroups(input.allowedGroups);
  let expiresAt: string | null = null;
  if (!isNil(input.expiresInDays) && input.expiresInDays !== '' && input.expiresInDays !== 'never') {
    const days = Number(input.expiresInDays);
    if (!Number.isFinite(days) || days <= 0 || days > 3650) {
      throw new Error('有效期天数无效');
    }
    expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
  }

  const id = crypto.randomUUID();
  const secret = `ff_mcp_${crypto.randomBytes(24).toString('base64url')}`;
  const keyHash = hashApiKey(secret);
  const keyPrefix = buildKeyPrefix(secret);
  const now = new Date().toISOString();

  initMcpKeysTable();
  const db = getSqliteDb();
  db.prepare(
    `INSERT INTO mcp_api_keys (id, name, key_prefix, key_hash, scopes, allowed_groups, enabled, expires_at, last_used_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, NULL, ?)`
  ).run(
    id,
    cleanName,
    keyPrefix,
    keyHash,
    JSON.stringify(scopes),
    allowedGroups ? JSON.stringify(allowedGroups) : null,
    expiresAt,
    now
  );

  return {
    secret,
    record: {
      id,
      name: cleanName,
      keyPrefix,
      scopes,
      allowedGroups,
      enabled: true,
      expiresAt,
      lastUsedAt: null,
      createdAt: now
    }
  };
}

export function updateMcpApiKey(
  id: string,
  patch: { name?: unknown; enabled?: unknown; scopes?: unknown; allowedGroups?: unknown }
): McpApiKeyRecord | null {
  if (!isString(id) || !id.trim()) return null;
  initMcpKeysTable();
  const db = getSqliteDb();
  const existing = db
    .prepare(
      'SELECT id, name, key_prefix, scopes, allowed_groups, enabled, expires_at, last_used_at, created_at FROM mcp_api_keys WHERE id = ?'
    )
    .get(id.trim()) as any;
  if (!existing) return null;

  const current = mapRow(existing);
  const nextName = isString(patch.name) && patch.name.trim() ? patch.name.trim().slice(0, 48) : current.name;
  const nextEnabled = isBoolean(patch.enabled) ? patch.enabled : current.enabled;
  const nextScopes = patch.scopes !== undefined ? normalizeScopes(patch.scopes) : current.scopes;
  if (nextScopes.length === 0) {
    throw new Error('请至少保留一项访问权限');
  }
  const nextAllowedGroups =
    patch.allowedGroups !== undefined ? normalizeAllowedGroups(patch.allowedGroups) : current.allowedGroups;

  db.prepare('UPDATE mcp_api_keys SET name = ?, enabled = ?, scopes = ?, allowed_groups = ? WHERE id = ?').run(
    nextName,
    nextEnabled ? 1 : 0,
    JSON.stringify(nextScopes),
    nextAllowedGroups ? JSON.stringify(nextAllowedGroups) : null,
    current.id
  );

  return {
    ...current,
    name: nextName,
    enabled: nextEnabled,
    scopes: nextScopes,
    allowedGroups: nextAllowedGroups
  };
}

export function deleteMcpApiKey(id: string): boolean {
  if (!isString(id) || !id.trim()) return false;
  initMcpKeysTable();
  const db = getSqliteDb();
  const result = db.prepare('DELETE FROM mcp_api_keys WHERE id = ?').run(id.trim());
  return isNumber(result?.changes) ? result.changes > 0 : true;
}

/**
 * 校验明文 API Key（仅匹配 SHA-256 摘要，并检查启用状态与过期时间）
 */
export function verifyMcpDbApiKey(secret: string): VerifiedMcpKey | null {
  if (!isString(secret) || !secret.trim()) return null;
  initMcpKeysTable();
  const db = getSqliteDb();
  const keyHash = hashApiKey(secret.trim());
  const row = db
    .prepare('SELECT id, name, scopes, allowed_groups, enabled, expires_at FROM mcp_api_keys WHERE key_hash = ?')
    .get(keyHash) as any;
  if (!row) return null;
  if (Number(row.enabled) !== 1) return null;

  if (isString(row.expires_at) && row.expires_at) {
    const expMs = new Date(row.expires_at).getTime();
    if (Number.isNaN(expMs) || expMs < Date.now()) {
      return null;
    }
  }

  const scopes = normalizeScopes(parseJsonStringArray(row.scopes) || []);
  if (scopes.length === 0) return null;

  // 更新最近使用时间（异步失败不影响鉴权）
  try {
    db.prepare('UPDATE mcp_api_keys SET last_used_at = ? WHERE id = ?').run(new Date().toISOString(), String(row.id));
  } catch {
    // ignore
  }

  return {
    id: String(row.id),
    name: String(row.name),
    scopes,
    allowedGroups: normalizeAllowedGroups(parseJsonStringArray(row.allowed_groups))
  };
}
