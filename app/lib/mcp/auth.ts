import crypto from 'node:crypto';
import { isString } from 'lodash';
import { verifyRequestAuth } from '@/app/lib/auth';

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

/**
 * 校验 MCP 请求鉴权：
 * 1. 若配置了 MCP_API_KEY，接受 Authorization: Bearer <MCP_API_KEY> 或 x-api-key: <MCP_API_KEY>
 * 2. 否则或未命中时，回退到现有系统登录会话校验（Bearer session token 或 fund_auth_token cookie）
 * 3. 默认 fail-closed：未初始化且未配置 MCP_API_KEY 时拒绝访问
 */
export function verifyMcpAuth(request: Request): boolean {
  const mcpKey = getMcpApiKey();

  if (mcpKey) {
    const authHeader = request.headers.get('authorization');
    if (isString(authHeader) && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      if (token && safeSecretEqual(token, mcpKey)) {
        return true;
      }
    }

    const apiKeyHeader = request.headers.get('x-api-key');
    if (isString(apiKeyHeader)) {
      const token = apiKeyHeader.trim();
      if (token && safeSecretEqual(token, mcpKey)) {
        return true;
      }
    }
  }

  return verifyRequestAuth(request);
}
