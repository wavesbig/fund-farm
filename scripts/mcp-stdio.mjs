#!/usr/bin/env node
/**
 * FundFarm MCP stdio 桥接脚本（零依赖）
 * 适用于仅支持 stdio 传输的本地 MCP 客户端，转发 JSON-RPC 请求到运行中的 /api/mcp。
 *
 * 环境变量：
 *   FUND_FARM_URL        必填或默认 http://127.0.0.1:3000
 *   FUND_FARM_MCP_TOKEN  建议设置（与服务端 MCP_API_KEY 或登录 session token 一致）
 */
import readline from 'node:readline';

const baseUrl = (process.env.FUND_FARM_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const endpoint = baseUrl.endsWith('/api/mcp') ? baseUrl : `${baseUrl}/api/mcp`;
const token = (process.env.FUND_FARM_MCP_TOKEN || process.env.MCP_API_KEY || '').trim();
let negotiatedProtocolVersion = '';

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity
});

function writeJson(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    writeJson({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: 'Parse error: invalid JSON on stdin' }
    });
    return;
  }

  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream'
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (negotiatedProtocolVersion) {
    headers['MCP-Protocol-Version'] = negotiatedProtocolVersion;
  }

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(parsed)
    });

    if (res.status === 202 || res.status === 204) {
      return;
    }

    const text = await res.text();
    if (!text) return;

    try {
      const json = JSON.parse(text);
      if (parsed?.method === 'initialize' && typeof json?.result?.protocolVersion === 'string') {
        negotiatedProtocolVersion = json.result.protocolVersion;
      }
      writeJson(json);
    } catch {
      writeJson({
        jsonrpc: '2.0',
        id: parsed?.id ?? null,
        error: {
          code: -32000,
          message: `Unexpected response from ${endpoint} (HTTP ${res.status}): ${text.slice(0, 200)}`
        }
      });
    }
  } catch (err) {
    if (parsed?.method?.startsWith('notifications/')) return;
    writeJson({
      jsonrpc: '2.0',
      id: parsed?.id ?? null,
      error: {
        code: -32000,
        message: `Failed to reach ${endpoint}: ${err?.message || String(err)}`
      }
    });
  }
});
