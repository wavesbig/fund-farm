import { isArray, isNil, isNumber, isPlainObject, isString } from 'lodash';
import { createFullMcpAuthContext, type McpAuthContext } from './auth';
import {
  callMcpTool,
  getAuthorizedPrompts,
  getAuthorizedResources,
  getAuthorizedTools,
  getMcpPrompt,
  readMcpResource
} from './tools';

export const SUPPORTED_PROTOCOL_VERSIONS = new Set(['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']);
export const DEFAULT_PROTOCOL_VERSION = '2025-03-26';
const SERVER_NAME = 'fund-farm';
const SERVER_VERSION = process.env.npm_package_version || '1.0.0';

interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

function makeError(id: string | number | null, code: number, message: string, data?: unknown): JsonRpcResponse {
  return {
    jsonrpc: '2.0',
    id,
    error: data !== undefined ? { code, message, data } : { code, message }
  };
}

function makeResult(id: string | number | null, result: unknown): JsonRpcResponse {
  return {
    jsonrpc: '2.0',
    id,
    result
  };
}

function isValidId(value: unknown): value is string | number | null {
  return isNil(value) || isString(value) || isNumber(value);
}

async function handleSingleMessage(raw: unknown, auth: McpAuthContext): Promise<JsonRpcResponse | null> {
  if (!isPlainObject(raw)) {
    return makeError(null, -32600, 'Invalid Request: expected JSON object');
  }

  const msg = raw as Partial<JsonRpcRequest>;
  const hasId = Object.prototype.hasOwnProperty.call(msg, 'id');
  if (msg.jsonrpc !== '2.0' || !isString(msg.method)) {
    return makeError(isValidId(msg.id) ? msg.id : null, -32600, 'Invalid Request: missing jsonrpc 2.0 or method');
  }

  const isNotification = !hasId || msg.method.startsWith('notifications/');
  const id: string | number | null = isValidId(msg.id) ? msg.id : null;
  const params = isPlainObject(msg.params) ? (msg.params as Record<string, unknown>) : {};

  // JSON-RPC 2.0：任何无 id 的消息或 notifications/* 均视为通知，不返回响应体
  if (isNotification) {
    return null;
  }

  try {
    switch (msg.method) {
      case 'initialize': {
        const clientVersion = isString(params.protocolVersion) ? params.protocolVersion : '';
        const negotiatedVersion = SUPPORTED_PROTOCOL_VERSIONS.has(clientVersion)
          ? clientVersion
          : DEFAULT_PROTOCOL_VERSION;
        return makeResult(id, {
          protocolVersion: negotiatedVersion,
          capabilities: {
            tools: { listChanged: false },
            resources: { listChanged: false },
            prompts: { listChanged: false }
          },
          serverInfo: {
            name: SERVER_NAME,
            title: '养基场 FundFarm',
            version: SERVER_VERSION
          },
          instructions:
            '养基场（FundFarm）只读监控 MCP 服务。当前凭据仅能访问已授权的工具、资源与分组。日常巡检优先调用 get_daily_brief。'
        });
      }

      case 'ping':
        return makeResult(id, {});

      case 'tools/list':
        return makeResult(id, { tools: getAuthorizedTools(auth) });

      case 'tools/call': {
        const toolName = params.name;
        if (!isString(toolName) || !toolName.trim()) {
          return makeError(id, -32602, 'Invalid params: tool name is required');
        }
        const toolResult = await callMcpTool(toolName.trim(), params.arguments, auth);
        return makeResult(id, toolResult);
      }

      case 'resources/list':
        return makeResult(id, { resources: getAuthorizedResources(auth) });

      case 'resources/read': {
        const uri = params.uri;
        if (!isString(uri) || !uri.trim()) {
          return makeError(id, -32602, 'Invalid params: resource uri is required');
        }
        try {
          const content = await readMcpResource(uri.trim(), auth);
          return makeResult(id, { contents: [content] });
        } catch (err: any) {
          const msgText = err?.message || 'Resource not found';
          const code = msgText.includes('权限不足') ? -32001 : -32002;
          return makeError(id, code, msgText);
        }
      }

      case 'prompts/list':
        return makeResult(id, { prompts: getAuthorizedPrompts(auth) });

      case 'prompts/get': {
        const promptName = params.name;
        if (!isString(promptName) || !promptName.trim()) {
          return makeError(id, -32602, 'Invalid params: prompt name is required');
        }
        const prompt = getMcpPrompt(promptName.trim(), params.arguments, auth);
        if (!prompt) {
          return makeError(id, -32602, `Invalid params: unknown or unauthorized prompt ${promptName}`);
        }
        return makeResult(id, prompt);
      }

      default:
        return makeError(id, -32601, `Method not found: ${msg.method}`);
    }
  } catch (err: any) {
    return makeError(id, -32603, err?.message || 'Internal error');
  }
}

/**
 * 处理单条或批量 MCP JSON-RPC 2.0 请求。
 * 返回 null 表示仅包含通知消息（HTTP 层应返回 202 Accepted）。
 */
export async function handleMcpPayload(
  payload: unknown,
  auth: McpAuthContext = createFullMcpAuthContext()
): Promise<JsonRpcResponse | JsonRpcResponse[] | null> {
  if (isArray(payload)) {
    if (payload.length === 0) {
      return makeError(null, -32600, 'Invalid Request: empty batch');
    }
    const responses = (await Promise.all(payload.map((item) => handleSingleMessage(item, auth)))).filter(
      (res): res is JsonRpcResponse => res !== null
    );
    return responses.length > 0 ? responses : null;
  }

  return handleSingleMessage(payload, auth);
}
