import crypto from 'node:crypto';
import { isString } from 'lodash';
import { verifyRequestAuth } from '@/app/lib/auth';
import { ALL_MCP_SCOPES, type McpScope, verifyMcpDbApiKey } from './keys';

export interface McpAuthContext {
  source: 'env_key' | 'db_key' | 'session';
  keyId?: string;
  keyName?: string;
  scopes: Set<McpScope>;
  /** null 表示可访问全部分组与全局账本；数组表示仅允许访问指定分组 ID（可含 'all' / 'fav'） */
  allowedGroups: string[] | null;
}

/**
 * 使用 SHA-256 摘要 + timingSafeEqual 常量时间比较两个密钥，避免长度与时序泄漏
 */
function safeSecretEqual(input: string, expected: string): boolean {
  const hashA = crypto.createHash('sha256').update(input, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * 从环境变量读取 MCP 专用 API Key（支持 MCP_API_KEY）
 */
export function getMcpApiKey(): string | undefined {
  const raw = process.env.MCP_API_KEY;
  if (!isString(raw)) return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function extractApiToken(request: Request): string | null {
  const authHeader = request.headers.get('authorization');
  if (isString(authHeader) && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  const apiKeyHeader = request.headers.get('x-api-key');
  if (isString(apiKeyHeader)) {
    const token = apiKeyHeader.trim();
    if (token) return token;
  }

  return null;
}

/**
 * 校验 MCP 请求鉴权并返回权限上下文：
 * 1. 若命中环境变量 MCP_API_KEY → 全只读权限
 * 2. 若命中 SQLite mcp_api_keys 表中的启用且未过期密钥 → 按该 Key 配置的 scopes / allowedGroups 控制权限
 * 3. 否则回退到现有系统登录会话校验（Bearer session token 或 fund_auth_token cookie）→ 全只读权限
 * 4. 默认 fail-closed：未命中任何有效凭据返回 null
 */
export function authenticateMcpRequest(request: Request): McpAuthContext | null {
  const token = extractApiToken(request);
  const envKey = getMcpApiKey();

  if (token && envKey && safeSecretEqual(token, envKey)) {
    return {
      source: 'env_key',
      keyName: '环境变量 MCP_API_KEY',
      scopes: new Set(ALL_MCP_SCOPES),
      allowedGroups: null
    };
  }

  if (token) {
    const dbKey = verifyMcpDbApiKey(token);
    if (dbKey) {
      return {
        source: 'db_key',
        keyId: dbKey.id,
        keyName: dbKey.name,
        scopes: new Set(dbKey.scopes),
        allowedGroups: dbKey.allowedGroups
      };
    }
  }

  if (verifyRequestAuth(request)) {
    return {
      source: 'session',
      keyName: '当前登录会话',
      scopes: new Set(ALL_MCP_SCOPES),
      allowedGroups: null
    };
  }

  return null;
}

/**
 * 兼容布尔鉴权判断
 */
export function verifyMcpAuth(request: Request): boolean {
  return authenticateMcpRequest(request) !== null;
}

/**
 * 全权限兜底上下文（仅用于内部测试或非 HTTP 场景）
 */
export function createFullMcpAuthContext(): McpAuthContext {
  return {
    source: 'session',
    keyName: 'internal',
    scopes: new Set(ALL_MCP_SCOPES),
    allowedGroups: null
  };
}
