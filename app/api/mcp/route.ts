import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { authenticateMcpRequest } from '@/app/lib/mcp/auth';
import { SUPPORTED_PROTOCOL_VERSIONS, handleMcpPayload } from '@/app/lib/mcp/protocol';

export const dynamic = 'force-dynamic';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key, Mcp-Session-Id, MCP-Protocol-Version',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id, MCP-Protocol-Version'
};

function unauthorizedResponse() {
  return NextResponse.json(
    {
      jsonrpc: '2.0',
      id: null,
      error: {
        code: -32001,
        message: 'Unauthorized: please provide a valid MCP API Key (Bearer or X-API-Key) or session token'
      }
    },
    {
      status: 401,
      headers: {
        ...CORS_HEADERS,
        'WWW-Authenticate': 'Bearer realm="fund-farm-mcp"'
      }
    }
  );
}

/**
 * 按 MCP Streamable HTTP 2025-06-18+ 规范校验 MCP-Protocol-Version 请求头（若客户端显式传入）
 */
function checkProtocolVersionHeader(request: NextRequest): NextResponse | null {
  const version = request.headers.get('mcp-protocol-version');
  if (!version) return null;
  if (SUPPORTED_PROTOCOL_VERSIONS.has(version.trim())) return null;

  return NextResponse.json(
    {
      jsonrpc: '2.0',
      id: null,
      error: {
        code: -32600,
        message: `Unsupported MCP-Protocol-Version: ${version}. Supported: ${Array.from(SUPPORTED_PROTOCOL_VERSIONS).join(', ')}`
      }
    },
    { status: 400, headers: CORS_HEADERS }
  );
}

/**
 * OPTIONS: CORS 预检
 */
export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: CORS_HEADERS
  });
}

/**
 * GET: MCP Streamable HTTP 规范端点
 * 无状态服务不主动推送 SSE 流，对 text/event-stream 请求返回 405；普通 GET 返回元信息
 */
export async function GET(request: NextRequest) {
  const auth = authenticateMcpRequest(request);
  if (!auth) {
    return unauthorizedResponse();
  }

  const versionErr = checkProtocolVersionHeader(request);
  if (versionErr) return versionErr;

  const accept = request.headers.get('accept') || '';
  if (accept.includes('text/event-stream')) {
    return new NextResponse(null, {
      status: 405,
      headers: {
        ...CORS_HEADERS,
        Allow: 'POST, DELETE, OPTIONS'
      }
    });
  }

  return NextResponse.json(
    {
      ok: true,
      name: 'fund-farm',
      transport: 'streamable-http',
      endpoint: '/api/mcp',
      authSource: auth.source,
      scopes: Array.from(auth.scopes),
      allowedGroups: auth.allowedGroups,
      supportedProtocolVersions: Array.from(SUPPORTED_PROTOCOL_VERSIONS)
    },
    { headers: CORS_HEADERS }
  );
}

/**
 * POST: MCP Streamable HTTP 主入口（JSON-RPC 2.0）
 */
export async function POST(request: NextRequest) {
  const auth = authenticateMcpRequest(request);
  if (!auth) {
    return unauthorizedResponse();
  }

  const versionErr = checkProtocolVersionHeader(request);
  if (versionErr) return versionErr;

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error: invalid JSON body' }
      },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const response = await handleMcpPayload(payload, auth);
  if (response === null) {
    return new NextResponse(null, {
      status: 202,
      headers: CORS_HEADERS
    });
  }

  return NextResponse.json(response, {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      'Cache-Control': 'no-store'
    }
  });
}

/**
 * DELETE: MCP 会话关闭（无状态模式直接返回 204）
 */
export async function DELETE(request: NextRequest) {
  if (!authenticateMcpRequest(request)) {
    return unauthorizedResponse();
  }

  const versionErr = checkProtocolVersionHeader(request);
  if (versionErr) return versionErr;

  return new NextResponse(null, {
    status: 204,
    headers: CORS_HEADERS
  });
}
