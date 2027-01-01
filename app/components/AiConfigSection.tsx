'use client';

import * as React from 'react';
import { useState, useEffect, useCallback, forwardRef, useImperativeHandle } from 'react';
import { isString, isObject, isArray, isBoolean } from 'lodash';
import {
  Sparkles,
  Bot,
  Cpu,
  Globe,
  Layers,
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  RotateCcw,
  Save,
  Check,
  ListFilter
} from 'lucide-react';
import { useStorageStore } from '../stores';
import { getStoredToken } from '../lib/authClient';
import { saveSqliteKey } from '../lib/sqliteClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { toast as sonnerToast } from 'sonner';
import { cn } from '@/lib/utils';

export interface AiConfig {
  enabled: boolean;
  apiKey: string;
  baseURL: string;
  model: string;
}

export interface AiConfigSectionRef {
  save: () => Promise<void>;
  test: () => Promise<void>;
}

export interface AiConfigSectionProps {
  onAiConfigChange?: (cfg: AiConfig) => void;
  onDirtyChange?: (dirty: boolean) => void;
  showImmediateSaveButton?: boolean;
  showTestButton?: boolean;
  onSaved?: () => void;
  className?: string;
}

export interface ProviderPreset {
  id: string;
  name: string;
  tag?: string;
  baseURL: string;
  model: string;
  icon: React.ElementType;
}

const PRESETS: ProviderPreset[] = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    tag: '推荐',
    baseURL: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    icon: Sparkles
  },
  {
    id: 'siliconflow',
    name: '硅基流动',
    baseURL: 'https://api.siliconflow.cn/v1',
    model: 'deepseek-ai/DeepSeek-V3',
    icon: Cpu
  },
  {
    id: 'dashscope',
    name: '通义千问',
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    icon: Globe
  },
  {
    id: 'openai',
    name: 'OpenAI',
    baseURL: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    icon: Bot
  },
  {
    id: 'ollama',
    name: 'Ollama 本地',
    baseURL: 'http://localhost:11434/v1',
    model: 'qwen2.5:7b',
    icon: Layers
  },
  {
    id: 'custom',
    name: '自定义接口',
    baseURL: '',
    model: '',
    icon: KeyRound
  }
];

const AiConfigSection = forwardRef<AiConfigSectionRef, AiConfigSectionProps>(function AiConfigSection(
  { onAiConfigChange, onDirtyChange, showImmediateSaveButton = true, showTestButton = true, onSaved, className },
  ref
) {
  const setCustomSettings = useStorageStore((s) => s.setCustomSettings);

  const [apiKey, setApiKey] = useState('');
  const [baseURL, setBaseURL] = useState('https://api.deepseek.com/v1');
  const [model, setModel] = useState('deepseek-chat');
  const [enabled, setEnabled] = useState(true);
  const [showKey, setShowKey] = useState(false);
  const [savedSnapshot, setSavedSnapshot] = useState<AiConfig>({
    enabled: true,
    apiKey: '',
    baseURL: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat'
  });

  const [modelList, setModelList] = useState<string[]>([]);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [modelFetchMsg, setModelFetchMsg] = useState('');
  const [isManualInput, setIsManualInput] = useState(false);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [serverEnvInfo, setServerEnvInfo] = useState<{
    hasServerKey: boolean;
    serverBaseURL: string;
    serverModel: string;
  }>({ hasServerKey: false, serverBaseURL: '', serverModel: '' });

  // 初始化读取配置
  useEffect(() => {
    const applyLoaded = (cfg: Record<string, any> | undefined) => {
      if (!cfg || !isObject(cfg)) return;
      const nextApiKey = isString(cfg.apiKey) ? cfg.apiKey : '';
      const nextBaseURL = isString(cfg.baseURL) && cfg.baseURL.trim() ? cfg.baseURL : 'https://api.deepseek.com/v1';
      const nextModel = isString(cfg.model) && cfg.model.trim() ? cfg.model : 'deepseek-chat';
      const nextEnabled = isBoolean(cfg.enabled) ? cfg.enabled : true;

      setApiKey(nextApiKey);
      setBaseURL(nextBaseURL);
      setModel(nextModel);
      setEnabled(nextEnabled);
      setSavedSnapshot({
        enabled: nextEnabled,
        apiKey: nextApiKey.trim(),
        baseURL: nextBaseURL.trim() || 'https://api.deepseek.com/v1',
        model: nextModel.trim() || 'deepseek-chat'
      });
    };

    const memoryAi = useStorageStore.getState().customSettings?.aiConfig as Record<string, any> | undefined;
    applyLoaded(memoryAi);

    const fetchLatestFromDb = async () => {
      try {
        const token = getStoredToken();
        const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
        const [syncRes, envRes] = await Promise.all([
          fetch('/api/sync?key=customSettings', { headers }).catch(() => null),
          fetch('/api/ai/parse', { headers }).catch(() => null)
        ]);

        if (syncRes && syncRes.ok) {
          const json = await syncRes.json().catch(() => null);
          const dbCustomSettings = json?.value;
          const dbAi = dbCustomSettings?.aiConfig as Record<string, any> | undefined;
          if (dbAi && isObject(dbAi)) {
            applyLoaded(dbAi);
            // 将 SQLite 最新 aiConfig 同步回全局 storageStore，确保行情页 AI 简评与截图识别即时共用
            const currentStore = useStorageStore.getState().customSettings || {};
            const curAi = currentStore.aiConfig as Record<string, any> | undefined;
            if (
              !curAi ||
              curAi.apiKey !== dbAi.apiKey ||
              curAi.baseURL !== dbAi.baseURL ||
              curAi.model !== dbAi.model ||
              curAi.enabled !== dbAi.enabled
            ) {
              useStorageStore.getState().setCustomSettings({
                ...currentStore,
                aiConfig: dbAi
              });
            }
          }
        }

        if (envRes && envRes.ok) {
          const envJson = await envRes.json().catch(() => null);
          if (envJson?.success) {
            setServerEnvInfo({
              hasServerKey: Boolean(envJson.hasServerKey),
              serverBaseURL: isString(envJson.serverBaseURL) ? envJson.serverBaseURL : '',
              serverModel: isString(envJson.serverModel) ? envJson.serverModel : ''
            });
          }
        }
      } catch {
        // ignore
      }
    };

    fetchLatestFromDb();
  }, []);

  // 用 ref 持有最新回调，避免父组件传入内联函数触发无限重渲染
  const onAiConfigChangeRef = React.useRef(onAiConfigChange);
  useEffect(() => {
    onAiConfigChangeRef.current = onAiConfigChange;
  }, [onAiConfigChange]);

  const onDirtyChangeRef = React.useRef(onDirtyChange);
  useEffect(() => {
    onDirtyChangeRef.current = onDirtyChange;
  }, [onDirtyChange]);

  // 状态变化时通知外部父组件
  useEffect(() => {
    onAiConfigChangeRef.current?.({
      enabled,
      apiKey: apiKey.trim(),
      baseURL: baseURL.trim() || 'https://api.deepseek.com/v1',
      model: model.trim() || 'deepseek-chat'
    });
  }, [enabled, apiKey, baseURL, model]);

  const activePresetId = React.useMemo(() => {
    const matched = PRESETS.find((p) => p.id !== 'custom' && p.baseURL === baseURL && (p.model === model || !baseURL));
    if (matched) return matched.id;
    const matchedUrl = PRESETS.find((p) => p.id !== 'custom' && p.baseURL === baseURL);
    if (matchedUrl) return matchedUrl.id;
    return 'custom';
  }, [baseURL, model]);

  const applyPreset = useCallback((preset: ProviderPreset) => {
    if (preset.id === 'custom') {
      setTestResult(null);
      setModelFetchMsg('');
      return;
    }
    setBaseURL(preset.baseURL);
    setModel(preset.model);
    setTestResult(null);
    setModelFetchMsg('');
    setIsManualInput(false);
  }, []);

  /**
   * 通过 API Key 和 Base URL 拉取可用模型列表
   */
  const handleFetchModels = async () => {
    const trimmedKey = apiKey.trim();
    if (!trimmedKey && !serverEnvInfo.hasServerKey) {
      const msg = '请先填写 API Key';
      setTestResult({ success: false, message: msg });
      sonnerToast.error(msg);
      return;
    }

    setFetchingModels(true);
    setModelFetchMsg('');
    setTestResult(null);

    try {
      const token = getStoredToken();
      const reqBody = trimmedKey
        ? { action: 'models', apiKey: trimmedKey, baseURL: baseURL.trim() }
        : { action: 'models' };
      const res = await fetch('/api/ai/parse', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify(reqBody)
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && isArray(data.models)) {
        if (data.models.length > 0) {
          setModelList(data.models);
          setIsManualInput(false);
          const fetchMsg = `已获取 ${data.models.length} 个模型`;
          setModelFetchMsg(fetchMsg);
          sonnerToast.success(fetchMsg);

          if (!data.models.includes(model)) {
            const preferred =
              data.models.find(
                (m: string) =>
                  m.toLowerCase().includes('deepseek-chat') ||
                  m.toLowerCase().includes('deepseek') ||
                  m.toLowerCase().includes('chat') ||
                  m.toLowerCase().includes('gpt-4o')
              ) || data.models[0];
            setModel(preferred);
          }
        } else {
          setModelFetchMsg('未返回可用模型，可手动输入');
          sonnerToast.info('未返回可用模型，可手动输入');
        }
      } else {
        const errMsg = data.message || '获取模型失败，请检查 Base URL 与 API Key';
        setTestResult({
          success: false,
          message: errMsg
        });
        sonnerToast.error(errMsg);
      }
    } catch (err: any) {
      const errMsg = err.message || '网络连接异常';
      setTestResult({
        success: false,
        message: errMsg
      });
      sonnerToast.error(errMsg);
    } finally {
      setFetchingModels(false);
    }
  };

  /**
   * 连通性测试
   */
  const handleTestConnection = async () => {
    const trimmedKey = apiKey.trim();
    if (!trimmedKey && !serverEnvInfo.hasServerKey) {
      const msg = '请先填写 API Key';
      setTestResult({ success: false, message: msg });
      sonnerToast.error(msg);
      return;
    }

    setTesting(true);
    setTestResult(null);

    try {
      const token = getStoredToken();
      const reqBody = trimmedKey
        ? { test: true, apiKey: trimmedKey, baseURL: baseURL.trim(), model: model.trim() }
        : { test: true };
      const res = await fetch('/api/ai/parse', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify(reqBody)
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        const msg = data.message || `大模型连接成功 (${model.trim()})`;
        setTestResult({
          success: true,
          message: msg
        });
        sonnerToast.success(msg);
      } else {
        const errMsg = data.message || data.error || '连接失败，请检查配置或网络';
        setTestResult({
          success: false,
          message: errMsg
        });
        sonnerToast.error(errMsg);
      }
    } catch (err: any) {
      const errMsg = err.message || '网络连接异常';
      setTestResult({
        success: false,
        message: errMsg
      });
      sonnerToast.error(errMsg);
    } finally {
      setTesting(false);
    }
  };

  const normalizedDraft: AiConfig = {
    enabled,
    apiKey: apiKey.trim(),
    baseURL: baseURL.trim() || 'https://api.deepseek.com/v1',
    model: model.trim() || 'deepseek-chat'
  };

  const isDirty =
    normalizedDraft.enabled !== savedSnapshot.enabled ||
    normalizedDraft.apiKey !== savedSnapshot.apiKey ||
    normalizedDraft.baseURL !== savedSnapshot.baseURL ||
    normalizedDraft.model !== savedSnapshot.model;

  useEffect(() => {
    onDirtyChangeRef.current?.(isDirty);
  }, [isDirty]);

  const handleResetChanges = () => {
    setEnabled(savedSnapshot.enabled);
    setApiKey(savedSnapshot.apiKey);
    setBaseURL(savedSnapshot.baseURL);
    setModel(savedSnapshot.model);
    setTestResult(null);
    setModelFetchMsg('');
  };

  /**
   * 持久化保存 AI 配置
   */
  const handleSaveImmediate = async () => {
    const hasKey = Boolean(apiKey.trim());
    const nextAiConfig: AiConfig = {
      enabled,
      apiKey: apiKey.trim(),
      baseURL: baseURL.trim() || 'https://api.deepseek.com/v1',
      model: model.trim() || 'deepseek-chat'
    };

    const currentSettings = useStorageStore.getState().customSettings || {};
    const nextCustomSettings = {
      ...currentSettings,
      aiConfig: nextAiConfig,
      scanEngineMode: enabled && hasKey ? 'ai' : 'local'
    };

    setCustomSettings(nextCustomSettings);

    try {
      await saveSqliteKey('customSettings', nextCustomSettings);
      setSavedSnapshot(nextAiConfig);
      setSaveSuccess(true);
      sonnerToast.success(enabled && hasKey ? 'AI 大模型配置已保存并启用' : 'AI 配置已保存');
      setTimeout(() => {
        setSaveSuccess(false);
        onSaved?.();
      }, 450);
    } catch (err) {
      console.error('[AiConfigSection] save failed:', err);
      sonnerToast.error('保存失败，请稍后重试');
    }
  };

  useImperativeHandle(ref, () => ({
    save: handleSaveImmediate,
    test: handleTestConnection
  }));

  return (
    <div className={cn('space-y-4 text-left w-full min-w-0 max-w-full', className)}>
      {/* 1. 紧凑状态与总开关条（避免重复大图标和冗长说明） */}
      <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-border/70 bg-secondary/25">
        <div className="flex items-center gap-2 min-w-0">
          <Label
            htmlFor="ai-master-switch"
            className="text-sm font-medium tracking-tight text-foreground cursor-pointer"
          >
            启用 AI 助手
          </Label>
          <Badge
            variant="outline"
            className={cn(
              'text-[11px] px-2 py-0 h-5 font-medium rounded-full border shrink-0',
              enabled
                ? apiKey.trim() || serverEnvInfo.hasServerKey
                  ? 'bg-[var(--down-soft)] text-[var(--success)] border-[var(--down-border)]'
                  : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                : 'bg-muted/30 text-muted-foreground border-border'
            )}
          >
            {enabled
              ? apiKey.trim()
                ? '已就绪'
                : serverEnvInfo.hasServerKey
                  ? '环境变量已就绪'
                  : '待配置 Key'
              : '未启用'}
          </Badge>
        </div>
        <Switch
          id="ai-master-switch"
          checked={enabled}
          onCheckedChange={(checked) => setEnabled(Boolean(checked))}
          aria-label="启用 AI 助手"
          className="shrink-0"
        />
      </div>

      {/* 2. 服务商快捷预设（3列紧凑切换，统一克制品牌色，不挤占下方表单视口） */}
      <div
        className={cn(
          'space-y-2 w-full min-w-0 transition-opacity duration-150',
          !enabled && 'opacity-50 pointer-events-none'
        )}
      >
        <div className="flex items-center justify-between">
          <Label className="text-xs font-medium text-muted-foreground">快捷服务商预设</Label>
          <span className="text-[11px] text-muted-foreground/80">点击自动填充接口与默认模型</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 w-full min-w-0">
          {PRESETS.map((preset) => {
            const isSelected = activePresetId === preset.id;
            const IconComponent = preset.icon;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className={cn(
                  'flex items-center justify-between gap-1.5 h-9 px-3 rounded-lg border text-left text-xs transition-colors cursor-pointer select-none min-w-0',
                  isSelected
                    ? 'bg-[var(--primary-soft)] border-[var(--primary-border)] text-[var(--portfolio-link)] font-semibold'
                    : 'bg-card border-border/70 text-foreground/85 hover:bg-secondary/50 hover:border-border font-medium'
                )}
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <IconComponent
                    className={cn(
                      'size-3.5 shrink-0',
                      isSelected ? 'text-[var(--portfolio-link)]' : 'text-muted-foreground'
                    )}
                  />
                  <span className="truncate">{preset.name}</span>
                </span>
                {preset.tag && (
                  <span
                    className={cn(
                      'text-[10px] px-1.5 py-0.5 rounded shrink-0 leading-none',
                      isSelected
                        ? 'bg-[var(--primary-border)]/40 text-[var(--portfolio-link)]'
                        : 'bg-secondary text-muted-foreground'
                    )}
                  >
                    {preset.tag}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. 核心凭证与模型参数（平铺呈现，无多余嵌套卡片框，首屏即见全部输入框） */}
      <div
        className={cn(
          'space-y-3.5 pt-3.5 border-t border-border/70 w-full min-w-0 transition-opacity duration-150',
          !enabled && 'opacity-50 pointer-events-none'
        )}
      >
        {/* API Key */}
        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="ai-api-key" className="text-xs font-medium text-foreground flex items-center gap-1">
            <span>API Key</span>
            <span className="text-destructive">*</span>
          </Label>
          <div className="relative flex items-center min-w-0">
            <Input
              id="ai-api-key"
              type={showKey ? 'text' : 'password'}
              value={apiKey}
              onChange={(e) => {
                setApiKey(e.target.value);
                setTestResult(null);
              }}
              placeholder="sk-xxxxxxxxxxxxxxxxxxxxxxxx"
              className="w-full h-9 pr-10 text-[16PX] md:text-xs bg-background font-mono border-border/80 focus-visible:ring-1 focus-visible:ring-primary/40 rounded-lg"
            />
            <button
              type="button"
              onClick={() => setShowKey(!showKey)}
              className="absolute right-2 text-muted-foreground hover:text-foreground p-1.5 transition-colors cursor-pointer"
              title={showKey ? '隐藏密钥' : '显示密钥'}
              tabIndex={-1}
            >
              {showKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          {!apiKey.trim() && serverEnvInfo.hasServerKey && (
            <p className="text-[11px] text-muted-foreground">
              已检测到服务端环境变量配置（{serverEnvInfo.serverModel || '默认模型'}），留空即可供持仓识别与行情 AI
              简评共用；填写自定义密钥将覆盖环境变量。
            </p>
          )}
        </div>

        {/* 接口地址 */}
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="ai-base-url" className="text-xs font-medium text-foreground flex items-center gap-1">
              <span>接口地址 (Base URL)</span>
              <span className="text-destructive">*</span>
            </Label>
            {baseURL !== 'https://api.deepseek.com/v1' && (
              <button
                type="button"
                onClick={() => setBaseURL('https://api.deepseek.com/v1')}
                className="text-[11px] font-medium text-[var(--portfolio-link)] hover:underline cursor-pointer"
              >
                恢复默认
              </button>
            )}
          </div>
          <Input
            id="ai-base-url"
            type="text"
            value={baseURL}
            onChange={(e) => {
              setBaseURL(e.target.value);
              setTestResult(null);
            }}
            placeholder="https://api.deepseek.com/v1"
            className="w-full h-9 text-[16PX] md:text-xs bg-background font-mono border-border/80 focus-visible:ring-1 focus-visible:ring-primary/40 rounded-lg"
          />
        </div>

        {/* 模型名称 */}
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="ai-model-input" className="text-xs font-medium text-foreground flex items-center gap-1">
              <span>模型名称 (Model)</span>
              <span className="text-destructive">*</span>
            </Label>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleFetchModels}
              disabled={fetchingModels || (!apiKey.trim() && !serverEnvInfo.hasServerKey)}
              className="h-6 px-2 text-[11px] gap-1 text-muted-foreground hover:text-foreground rounded-md cursor-pointer"
            >
              <RefreshCw className={cn('size-3', fetchingModels && 'animate-spin')} />
              <span>{fetchingModels ? '拉取中…' : '获取模型列表'}</span>
            </Button>
          </div>

          {modelList.length > 0 && !isManualInput ? (
            <div className="flex gap-2 items-center min-w-0">
              <Select
                value={model}
                onValueChange={(val) => {
                  setModel(val);
                  setTestResult(null);
                }}
              >
                <SelectTrigger className="flex-1 h-9 bg-background text-xs font-mono border-border/80 rounded-lg">
                  <SelectValue placeholder="选择模型" />
                </SelectTrigger>
                <SelectContent className="!z-[13020] max-h-56">
                  {modelList.map((m) => (
                    <SelectItem key={m} value={m} className="text-xs font-mono">
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsManualInput(true)}
                className="h-9 px-3 text-xs shrink-0 rounded-lg border-border/80 cursor-pointer"
              >
                手动输入
              </Button>
            </div>
          ) : (
            <div className="flex gap-2 items-center min-w-0">
              <Input
                id="ai-model-input"
                type="text"
                value={model}
                onChange={(e) => {
                  setModel(e.target.value);
                  setTestResult(null);
                }}
                placeholder="deepseek-chat"
                className="flex-1 h-9 text-[16PX] md:text-xs bg-background font-mono border-border/80 focus-visible:ring-1 focus-visible:ring-primary/40 rounded-lg"
              />
              {modelList.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsManualInput(false)}
                  className="h-9 px-3 text-xs gap-1 shrink-0 rounded-lg border-border/80 cursor-pointer"
                >
                  <ListFilter className="size-3.5" />
                  <span>选择模型</span>
                </Button>
              )}
            </div>
          )}

          {modelFetchMsg && (
            <div
              className={cn(
                'text-xs flex items-center gap-1.5',
                modelList.length > 0 ? 'text-[var(--success)]' : 'text-muted-foreground'
              )}
            >
              {modelList.length > 0 && <CheckCircle2 className="size-3.5" />}
              <span>{modelFetchMsg}</span>
            </div>
          )}
        </div>
      </div>

      {/* 4. 测试结果反馈与表单独立操作栏（位于禁用态外部，关闭总开关后仍可保存） */}
      {(showTestButton || showImmediateSaveButton || testResult) && (
        <div className="flex flex-col gap-2.5 pt-1">
          {testResult && (
            <div
              className={cn(
                'flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-xl border animate-in fade-in duration-150 min-w-0',
                testResult.success
                  ? 'bg-[var(--down-soft)] text-[var(--success)] border-[var(--down-border)]'
                  : 'bg-destructive/10 text-destructive border-destructive/25'
              )}
            >
              {testResult.success ? (
                <CheckCircle2 className="size-3.5 shrink-0" />
              ) : (
                <AlertCircle className="size-3.5 shrink-0" />
              )}
              <span className="truncate font-mono">{testResult.message}</span>
            </div>
          )}

          {(showTestButton || showImmediateSaveButton) && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-border/70">
              <div className="flex items-center gap-2 min-w-0">
                {showTestButton && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleTestConnection}
                    disabled={!enabled || testing || (!apiKey.trim() && !serverEnvInfo.hasServerKey)}
                    className={cn(
                      'h-9 px-3.5 text-xs font-medium gap-1.5 rounded-lg border-border hover:border-[var(--primary-border)] transition-colors cursor-pointer',
                      testResult?.success && 'border-[var(--down-border)] text-[var(--success)] bg-[var(--down-soft)]'
                    )}
                  >
                    <RefreshCw className={cn('size-3.5', testing && 'animate-spin')} />
                    <span>{testing ? '测试中…' : testResult?.success ? '测试通过' : '测试连接'}</span>
                  </Button>
                )}
              </div>

              {showImmediateSaveButton && (
                <div className="flex items-center gap-2 shrink-0">
                  {isDirty && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleResetChanges}
                      className="h-9 px-3 text-xs font-medium gap-1.5 text-muted-foreground hover:text-foreground rounded-lg cursor-pointer"
                    >
                      <RotateCcw className="size-3.5" />
                      <span>撤销</span>
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant={isDirty || saveSuccess ? 'default' : 'outline'}
                    size="sm"
                    onClick={handleSaveImmediate}
                    disabled={!isDirty && !saveSuccess}
                    className={cn(
                      'h-9 px-4 text-xs font-medium gap-1.5 rounded-lg transition-colors cursor-pointer',
                      saveSuccess && 'bg-primary text-primary-foreground'
                    )}
                  >
                    {saveSuccess ? <Check className="size-3.5" /> : <Save className="size-3.5" />}
                    <span>{saveSuccess ? '已保存' : isDirty ? '保存配置' : '已保存'}</span>
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
});

export default AiConfigSection;
