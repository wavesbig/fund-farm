'use client';

import * as React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { isArray, isString } from 'lodash';
import {
  Plug,
  KeyRound,
  Plus,
  Copy,
  Check,
  Trash2,
  ShieldCheck,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  Terminal,
  Clock
} from 'lucide-react';
import { toast as sonnerToast } from 'sonner';
import { getStoredToken } from '../lib/authClient';
import { storageStore } from '../stores/storageStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Segmented } from '@/components/ui/segmented';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { cn } from '@/lib/utils';

type McpScopeId = 'portfolio:read' | 'earnings:read' | 'market:read';
type ClientTab = 'muse' | 'cursor' | 'claude' | 'curl';

interface ScopeOption {
  id: McpScopeId;
  label: string;
}

interface GroupOption {
  id: string;
  name: string;
}

interface ApiKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: McpScopeId[];
  allowedGroups: string[] | null;
  enabled: boolean;
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

const DEFAULT_SCOPES: ScopeOption[] = [
  { id: 'portfolio:read', label: '持仓与资产' },
  { id: 'earnings:read', label: '收益与交易' },
  { id: 'market:read', label: '行情与搜索' }
];

const SCOPE_DESC: Record<McpScopeId, string> = {
  'portfolio:read': '日报、总资产、基金列表、分组与定投',
  'earnings:read': '每日收益历史与买卖交易记录',
  'market:read': '大盘指数、基金搜索与公开净值'
};

const SCOPE_BADGE_MAP: Record<McpScopeId, string> = {
  'portfolio:read': '持仓',
  'earnings:read': '收益/交易',
  'market:read': '行情/搜索'
};

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function isExpired(iso: string | null): boolean {
  if (!iso) return false;
  const ms = new Date(iso).getTime();
  return !Number.isNaN(ms) && ms < Date.now();
}

export default function McpConfigSection() {
  const [loading, setLoading] = useState(true);
  const [envKeyConfigured, setEnvKeyConfigured] = useState(false);
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [availableScopes, setAvailableScopes] = useState<ScopeOption[]>(DEFAULT_SCOPES);
  const [availableGroups, setAvailableGroups] = useState<GroupOption[]>([
    { id: 'all', name: '全部（全局持仓）' },
    { id: 'fav', name: '自选' }
  ]);
  const [origin, setOrigin] = useState('http://localhost:3000');
  const [customEndpoint, setCustomEndpoint] = useState('');

  // 新建表单状态
  const [keyName, setKeyName] = useState('Muse 监控');
  const [selectedScopes, setSelectedScopes] = useState<McpScopeId[]>([
    'portfolio:read',
    'earnings:read',
    'market:read'
  ]);
  const [expiresInDays, setExpiresInDays] = useState<string>('never');
  const [selectedGroupMode, setSelectedGroupMode] = useState<string>('all_unrestricted');
  const [creating, setCreating] = useState(false);

  // 刚生成的明文 Key（仅本次展示一次）
  const [justCreatedSecret, setJustCreatedSecret] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string>('');

  // 删除二次确认（内联，避免额外全局弹窗）
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  // 连通测试
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  // 接入指南客户端切换
  const [clientTab, setClientTab] = useState<ClientTab>('muse');

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      setOrigin(window.location.origin);
    }
    try {
      const saved = storageStore.getItem('mcp_custom_endpoint');
      if (isString(saved) && saved) setCustomEndpoint(saved);
    } catch {
      // ignore
    }
  }, []);

  const updateCustomEndpoint = (value: string) => {
    setCustomEndpoint(value);
    try {
      if (value.trim()) {
        storageStore.setItem('mcp_custom_endpoint', value.trim());
      } else {
        storageStore.removeItem('mcp_custom_endpoint');
      }
    } catch {
      // ignore
    }
  };

  const authHeaders = useCallback((): Record<string, string> => {
    const token = getStoredToken();
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    };
  }, []);

  const fetchKeys = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/mcp/keys', {
        method: 'GET',
        headers: authHeaders(),
        cache: 'no-store'
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        if (res.status === 401) {
          sonnerToast.error('请先登录后再管理 MCP API Key');
        }
        return;
      }
      setEnvKeyConfigured(Boolean(json.envKeyConfigured));
      setKeys(isArray(json.keys) ? json.keys : []);
      if (isArray(json.availableScopes) && json.availableScopes.length > 0) {
        setAvailableScopes(json.availableScopes);
      }
      if (isArray(json.availableGroups) && json.availableGroups.length > 0) {
        setAvailableGroups(json.availableGroups);
      }
    } catch {
      sonnerToast.error('读取 MCP 配置失败');
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    fetchKeys();
  }, [fetchKeys]);

  const copyText = async (text: string, id: string, successLabel = '已复制') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      sonnerToast.success(successLabel);
      setTimeout(() => {
        setCopiedId((prev) => (prev === id ? '' : prev));
      }, 1600);
    } catch {
      sonnerToast.error('复制失败，请手动选中复制');
    }
  };

  const toggleScope = (scopeId: McpScopeId) => {
    setSelectedScopes((prev) => (prev.includes(scopeId) ? prev.filter((s) => s !== scopeId) : [...prev, scopeId]));
  };

  const handleCreateKey = async () => {
    if (!keyName.trim()) {
      sonnerToast.error('请填写 API Key 名称');
      return;
    }
    if (selectedScopes.length === 0) {
      sonnerToast.error('请至少勾选一项访问权限');
      return;
    }

    setCreating(true);
    try {
      const allowedGroups = selectedGroupMode === 'all_unrestricted' ? null : [selectedGroupMode];
      const res = await fetch('/api/mcp/keys', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          name: keyName.trim(),
          scopes: selectedScopes,
          expiresInDays: expiresInDays === 'never' ? null : Number(expiresInDays),
          allowedGroups
        })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        sonnerToast.error(json.error || '生成 API Key 失败');
        return;
      }

      if (isString(json.secret)) {
        setJustCreatedSecret(json.secret);
      }
      if (json.key) {
        setKeys((prev) => [json.key, ...prev]);
      }
      sonnerToast.success('已创建密钥，请立即复制保存');
    } catch {
      sonnerToast.error('网络异常，生成失败');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleEnabled = async (item: ApiKeyItem) => {
    try {
      const res = await fetch('/api/mcp/keys', {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({ id: item.id, enabled: !item.enabled })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        sonnerToast.error(json.error || '更新状态失败');
        return;
      }
      setKeys((prev) => prev.map((k) => (k.id === item.id ? json.key : k)));
      sonnerToast.success(item.enabled ? '已停用密钥' : '已启用密钥');
    } catch {
      sonnerToast.error('网络异常，更新失败');
    }
  };

  const handleDeleteKey = async (id: string) => {
    try {
      const res = await fetch('/api/mcp/keys', {
        method: 'DELETE',
        headers: authHeaders(),
        body: JSON.stringify({ id })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        sonnerToast.error(json.error || '删除失败');
        return;
      }
      setKeys((prev) => prev.filter((k) => k.id !== id));
      setPendingDeleteId(null);
      sonnerToast.success('已删除密钥');
    } catch {
      sonnerToast.error('网络异常，删除失败');
    }
  };

  const handleTestEndpoint = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const testToken = justCreatedSecret || getStoredToken();
      const res = await fetch('/api/mcp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          ...(testToken ? { Authorization: `Bearer ${testToken}` } : {})
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && isArray(json?.result?.tools)) {
        const msg = `连通成功（当前可用 ${json.result.tools.length} 个工具）`;
        setTestResult({ success: true, message: msg });
        sonnerToast.success(msg);
      } else {
        const msg = json?.error?.message || `HTTP ${res.status}`;
        setTestResult({ success: false, message: msg });
        sonnerToast.error(msg);
      }
    } catch (err: any) {
      const msg = err?.message || '连接异常';
      setTestResult({ success: false, message: msg });
      sonnerToast.error(msg);
    } finally {
      setTesting(false);
    }
  };

  const defaultEndpointUrl = `${origin}/api/mcp`;
  const endpointUrl = customEndpoint.trim() ? customEndpoint.trim().replace(/\/+$/, '') : defaultEndpointUrl;
  const endpointOrigin = endpointUrl.replace(/\/api\/mcp$/i, '') || origin;
  const snippetKey = justCreatedSecret || '<你的密钥>';
  const activeKeyCount = keys.filter((k) => k.enabled && !isExpired(k.expiresAt)).length;

  const clientMeta = useMemo(() => {
    switch (clientTab) {
      case 'muse':
        return {
          pathHint: '~/.config/muse/settings.json（macOS / Linux）',
          code: JSON.stringify(
            {
              mcpServers: {
                'fund-farm': {
                  type: 'streamable-http',
                  url: endpointUrl,
                  headers: {
                    Authorization: `Bearer ${snippetKey}`
                  }
                }
              }
            },
            null,
            2
          )
        };
      case 'cursor':
        return {
          pathHint: '~/.cursor/mcp.json（macOS / Linux）或 %USERPROFILE%\\.cursor\\mcp.json（Windows）',
          code: JSON.stringify(
            {
              mcpServers: {
                'fund-farm': {
                  url: endpointUrl,
                  headers: {
                    Authorization: `Bearer ${snippetKey}`
                  }
                }
              }
            },
            null,
            2
          )
        };
      case 'claude':
        return {
          pathHint: '~/Library/Application Support/Claude/claude_desktop_config.json（macOS）',
          code: JSON.stringify(
            {
              mcpServers: {
                'fund-farm': {
                  command: 'node',
                  args: ['/你的路径/fund-farm/scripts/mcp-stdio.mjs'],
                  env: {
                    FUND_FARM_URL: endpointOrigin,
                    FUND_FARM_MCP_TOKEN: snippetKey
                  }
                }
              }
            },
            null,
            2
          )
        };
      case 'curl':
        return {
          pathHint: '终端验证（macOS / Linux）',
          code: `curl -X POST "${endpointUrl}" \\\n  -H "Content-Type: application/json" \\\n  -H "Authorization: Bearer ${snippetKey}" \\\n  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`
        };
    }
  }, [clientTab, endpointUrl, endpointOrigin, snippetKey]);

  const groupNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of availableGroups) map.set(g.id, g.name);
    return map;
  }, [availableGroups]);

  return (
    <div className="space-y-4 text-left w-full min-w-0 max-w-full">
      {/* 1. 服务状态与端点总览 */}
      <Card className="p-4 gap-3 bg-card/60 border border-border/70 shadow-xs rounded-2xl min-w-0">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-9 rounded-lg flex items-center justify-center bg-primary/10 text-primary border border-primary/25 shrink-0">
              <Plug className="size-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold tracking-tight text-foreground">MCP 接入</span>
                <Badge
                  variant="outline"
                  className="text-[11px] px-2 py-0 h-5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                >
                  只读
                </Badge>
                <Badge variant="outline" className="text-[11px] px-2 py-0 h-5 rounded-full">
                  {activeKeyCount} 个有效密钥
                </Badge>
                {envKeyConfigured && (
                  <Badge
                    variant="outline"
                    className="text-[11px] px-2 py-0 h-5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30"
                  >
                    环境变量密钥已启用
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                供 Muse、Cursor、Claude 等 AI 客户端查询持仓、估值与收益
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleTestEndpoint}
            disabled={testing}
            className="h-8 px-3 text-xs gap-1.5 rounded-lg shrink-0 cursor-pointer"
          >
            <RefreshCw className={cn('size-3.5', testing && 'animate-spin')} />
            <span>{testing ? '测试中…' : '测试连通'}</span>
          </Button>
        </div>

        <div className="space-y-1.5 pt-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="mcp-endpoint-url" className="text-xs font-medium text-foreground">
              服务地址
            </Label>
            {customEndpoint.trim() && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => updateCustomEndpoint('')}
                className="h-6 px-2 text-[11px] text-primary hover:text-primary cursor-pointer"
              >
                恢复当前地址
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <Input
              id="mcp-endpoint-url"
              value={customEndpoint || defaultEndpointUrl}
              onChange={(e) => updateCustomEndpoint(e.target.value)}
              placeholder="https://fund.example.com/api/mcp"
              className="flex-1 h-8.5 font-mono text-[16PX] md:text-xs bg-background/80 border-border/70 rounded-lg"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => copyText(endpointUrl, 'endpoint', '已复制地址')}
              className="h-8.5 px-3 text-xs gap-1.5 rounded-lg shrink-0 cursor-pointer"
            >
              {copiedId === 'endpoint' ? (
                <Check className="size-3.5 text-emerald-500" />
              ) : (
                <Copy className="size-3.5" />
              )}
              <span>复制</span>
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">云端客户端请使用公网 HTTPS 地址，下方配置会同步更新。</p>
        </div>

        {testResult && (
          <div
            className={cn(
              'flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border',
              testResult.success
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                : 'bg-destructive/10 text-destructive border-destructive/25'
            )}
          >
            {testResult.success ? (
              <CheckCircle2 className="size-3.5 shrink-0" />
            ) : (
              <AlertCircle className="size-3.5 shrink-0" />
            )}
            <span className="truncate">{testResult.message}</span>
          </div>
        )}
      </Card>

      {/* 2. 生成新 API Key 与权限控制 */}
      <Card className="p-4 gap-3.5 bg-card/60 border border-border/70 shadow-xs rounded-2xl min-w-0">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/60">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <KeyRound className="size-3.5 text-primary" />
            <span>创建访问密钥</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
              onClick={() => setSelectedScopes(['portfolio:read'])}
            >
              仅持仓
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
              onClick={() => setSelectedScopes(['portfolio:read', 'earnings:read', 'market:read'])}
            >
              全选
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="space-y-1 sm:col-span-1">
            <Label htmlFor="mcp-key-name" className="text-xs font-medium text-foreground">
              名称备注
            </Label>
            <Input
              id="mcp-key-name"
              value={keyName}
              onChange={(e) => setKeyName(e.target.value)}
              placeholder="例如：Muse 监控"
              maxLength={48}
              className="h-9 text-[16PX] md:text-xs bg-background rounded-lg"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-medium text-foreground">有效期</Label>
            <Select value={expiresInDays} onValueChange={setExpiresInDays}>
              <SelectTrigger className="h-9 text-xs bg-background rounded-lg">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="!z-[13020]">
                <SelectItem value="never" className="text-xs">
                  永久有效
                </SelectItem>
                <SelectItem value="7" className="text-xs">
                  7 天
                </SelectItem>
                <SelectItem value="30" className="text-xs">
                  30 天
                </SelectItem>
                <SelectItem value="90" className="text-xs">
                  90 天
                </SelectItem>
                <SelectItem value="365" className="text-xs">
                  1 年
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-medium text-foreground">可见分组范围</Label>
            <Select value={selectedGroupMode} onValueChange={setSelectedGroupMode}>
              <SelectTrigger className="h-9 text-xs bg-background rounded-lg">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="!z-[13020]">
                <SelectItem value="all_unrestricted" className="text-xs">
                  全部分组（不限制）
                </SelectItem>
                {availableGroups.map((g) => (
                  <SelectItem key={g.id} value={g.id} className="text-xs">
                    仅「{g.name}」
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs font-medium text-foreground flex items-center gap-1.5">
            <ShieldCheck className="size-3.5 text-primary" />
            <span>可访问的数据</span>
          </Label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {availableScopes.map((scope) => {
              const checked = selectedScopes.includes(scope.id);
              return (
                <button
                  key={scope.id}
                  type="button"
                  onClick={() => toggleScope(scope.id)}
                  className={cn(
                    'flex flex-col items-start p-2.5 rounded-xl border text-left transition-colors cursor-pointer select-none',
                    checked
                      ? 'bg-primary/10 border-primary/40 text-foreground'
                      : 'bg-background/60 border-border/70 text-muted-foreground hover:border-border'
                  )}
                >
                  <div className="flex items-center justify-between w-full gap-1">
                    <span className="text-xs font-semibold truncate">{scope.label}</span>
                    {checked && <Check className="size-3.5 text-primary shrink-0" />}
                  </div>
                  <span className="text-[11px] text-muted-foreground mt-0.5 leading-snug">{SCOPE_DESC[scope.id]}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
          <span className="text-[11px] text-muted-foreground">密钥加密保存，不可修改任何数据，也无法管理其他密钥</span>
          <Button
            type="button"
            size="sm"
            onClick={handleCreateKey}
            disabled={creating || selectedScopes.length === 0}
            className="h-8.5 px-4 text-xs font-medium gap-1.5 rounded-lg cursor-pointer"
          >
            <Plus className="size-3.5" />
            <span>{creating ? '创建中…' : '创建密钥'}</span>
          </Button>
        </div>

        {justCreatedSecret && (
          <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
              <AlertTriangle className="size-3.5 shrink-0" />
              <span>请立即复制密钥，关闭此面板后将无法再次查看</span>
            </div>
            <div className="flex items-center gap-2">
              <Input
                readOnly
                value={justCreatedSecret}
                className="flex-1 h-8.5 font-mono text-[16PX] md:text-xs bg-background rounded-lg"
              />
              <Button
                type="button"
                size="sm"
                onClick={() => copyText(justCreatedSecret, 'new-secret', '已复制密钥')}
                className="h-8.5 px-3 text-xs gap-1.5 rounded-lg shrink-0 cursor-pointer"
              >
                {copiedId === 'new-secret' ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                <span>复制</span>
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* 3. 已生成的 API Key 列表 */}
      <Card className="p-4 gap-3 bg-card/60 border border-border/70 shadow-xs rounded-2xl min-w-0">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-foreground">密钥列表</span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={fetchKeys}
            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1 cursor-pointer"
          >
            <RefreshCw className={cn('size-3', loading && 'animate-spin')} />
            <span>刷新</span>
          </Button>
        </div>

        {loading && keys.length === 0 ? (
          <div className="text-xs text-muted-foreground py-4 text-center">加载中…</div>
        ) : keys.length === 0 ? (
          <div className="text-xs text-muted-foreground py-4 text-center border border-dashed border-border/70 rounded-xl">
            还没有访问密钥。创建后即可连接外部 AI 客户端。
          </div>
        ) : (
          <div className="space-y-2">
            {keys.map((item) => {
              const expired = isExpired(item.expiresAt);
              return (
                <div
                  key={item.id}
                  className={cn(
                    'flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl border bg-background/60',
                    !item.enabled || expired ? 'border-border/50 opacity-75' : 'border-border/70'
                  )}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-foreground truncate">{item.name}</span>
                      <code className="text-[11px] font-mono text-muted-foreground bg-secondary/70 px-1.5 py-0.5 rounded">
                        {item.keyPrefix}
                      </code>
                      {expired && (
                        <Badge variant="destructive" className="text-[10px] px-1.5 py-0 h-4.5">
                          已过期
                        </Badge>
                      )}
                      {item.scopes.map((s) => (
                        <Badge key={s} variant="outline" className="text-[10px] px-1.5 py-0 h-4.5">
                          {SCOPE_BADGE_MAP[s] || s}
                        </Badge>
                      ))}
                      {item.allowedGroups && (
                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4.5">
                          限定：{item.allowedGroups.map((gid) => groupNameMap.get(gid) || gid).join('、')}
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-3 flex-wrap text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3" />
                        最近使用：{formatDateTime(item.lastUsedAt)}
                      </span>
                      <span>有效期：{item.expiresAt ? formatDateTime(item.expiresAt) : '永久'}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 justify-end">
                    <Switch
                      checked={item.enabled}
                      onCheckedChange={() => handleToggleEnabled(item)}
                      aria-label={`切换 ${item.name} 启用状态`}
                    />
                    {pendingDeleteId === item.id ? (
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          onClick={() => handleDeleteKey(item.id)}
                          className="h-7 px-2 text-[11px] rounded-md cursor-pointer"
                        >
                          删除密钥
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setPendingDeleteId(null)}
                          className="h-7 px-2 text-[11px] rounded-md cursor-pointer"
                        >
                          取消
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => setPendingDeleteId(item.id)}
                        className="size-7 text-muted-foreground hover:text-destructive rounded-md cursor-pointer"
                        aria-label={`吊销 ${item.name}`}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* 4. 客户端配置 */}
      <Card className="p-4 gap-3 bg-card/60 border border-border/70 shadow-xs rounded-2xl min-w-0">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <Terminal className="size-3.5 text-primary" />
            <span>客户端配置</span>
          </div>
          <span className="text-[11px] text-muted-foreground">已自动填入上方服务地址</span>
        </div>

        <Segmented
          value={clientTab}
          onChange={(val) => setClientTab(val as ClientTab)}
          layoutId="mcp-client-guide-tabs"
          options={[
            { value: 'muse', label: 'Muse' },
            { value: 'cursor', label: 'Cursor' },
            { value: 'claude', label: 'Claude (macOS)' },
            { value: 'curl', label: 'cURL 测试' }
          ]}
        />

        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[11px] text-muted-foreground font-mono truncate">{clientMeta.pathHint}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => copyText(clientMeta.code, `snippet-${clientTab}`, '已复制配置')}
              className="h-7 px-2.5 text-[11px] gap-1 rounded-md shrink-0 cursor-pointer"
            >
              {copiedId === `snippet-${clientTab}` ? (
                <Check className="size-3 text-emerald-500" />
              ) : (
                <Copy className="size-3" />
              )}
              <span>复制配置</span>
            </Button>
          </div>
          <pre className="p-3 rounded-xl bg-background/90 border border-border/70 text-[11px] font-mono text-foreground overflow-x-auto leading-relaxed">
            {clientMeta.code}
          </pre>
        </div>
      </Card>
    </div>
  );
}
