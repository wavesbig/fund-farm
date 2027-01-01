import { isObject, isString } from 'lodash';
import { getDataByKey } from './sqliteDb';

export const DEFAULT_AI_BASE_URL = 'https://api.deepseek.com/v1';
export const DEFAULT_AI_MODEL = 'deepseek-chat';

export type AiConfigSource = 'request' | 'sqlite' | 'env' | 'none';

export interface ResolvedAiConfig {
  apiKey: string;
  baseURL: string;
  model: string;
  source: AiConfigSource;
  disabledBySettings: boolean;
}

function readSqliteAiConfig(): Record<string, any> | null {
  try {
    const customSettings = getDataByKey('customSettings');
    if (isObject(customSettings) && isObject((customSettings as Record<string, any>).aiConfig)) {
      return (customSettings as Record<string, any>).aiConfig as Record<string, any>;
    }
  } catch {
    // 忽略测试环境或数据库初始化前的读取异常
  }
  return null;
}

/**
 * 统一解析当前有效的大模型配置（整组耦合解析，避免跨来源混用 Key 与 BaseURL）
 * 优先级：显式请求传入的有效 Key > SQLite 已保存的「偏好与设置 → AI 助手」 > 服务端环境变量 > 空
 */
export function resolveAiConfig(bodyConfig: Record<string, any> = {}): ResolvedAiConfig {
  const isProbeRequest = bodyConfig.test === true || bodyConfig.action === 'models' || bodyConfig.fetchModels === true;

  const reqKey = isString(bodyConfig.apiKey) ? bodyConfig.apiKey.trim() : '';
  const reqBaseURL = isString(bodyConfig.baseURL) ? bodyConfig.baseURL.trim() : '';
  const reqModel = isString(bodyConfig.model) ? bodyConfig.model.trim() : '';

  // 1. 显式传入有效 API Key（如连通性测试、拉取模型列表或前端最新已启用配置）
  if (reqKey) {
    if (!isProbeRequest && bodyConfig.enabled === false) {
      return {
        apiKey: '',
        baseURL: reqBaseURL || DEFAULT_AI_BASE_URL,
        model: reqModel || DEFAULT_AI_MODEL,
        source: 'none',
        disabledBySettings: true
      };
    }
    return {
      apiKey: reqKey,
      baseURL: reqBaseURL || DEFAULT_AI_BASE_URL,
      model: reqModel || DEFAULT_AI_MODEL,
      source: 'request',
      disabledBySettings: false
    };
  }

  // 前端显式声明总开关已关闭（非测试请求）
  if (!isProbeRequest && bodyConfig.enabled === false) {
    return {
      apiKey: '',
      baseURL: DEFAULT_AI_BASE_URL,
      model: DEFAULT_AI_MODEL,
      source: 'none',
      disabledBySettings: true
    };
  }

  // 2. 回退读取 SQLite 中「偏好与设置 → AI 助手」保存的配置（确保多设备/清缓存/未同步前与设置页完全共用）
  const sqliteAi = readSqliteAiConfig();
  if (sqliteAi) {
    if (!isProbeRequest && sqliteAi.enabled === false) {
      return {
        apiKey: '',
        baseURL: (isString(sqliteAi.baseURL) && sqliteAi.baseURL.trim()) || DEFAULT_AI_BASE_URL,
        model: (isString(sqliteAi.model) && sqliteAi.model.trim()) || DEFAULT_AI_MODEL,
        source: 'none',
        disabledBySettings: true
      };
    }
    const dbKey = isString(sqliteAi.apiKey) ? sqliteAi.apiKey.trim() : '';
    if (dbKey) {
      return {
        apiKey: dbKey,
        baseURL: (isString(sqliteAi.baseURL) && sqliteAi.baseURL.trim()) || DEFAULT_AI_BASE_URL,
        model: (isString(sqliteAi.model) && sqliteAi.model.trim()) || DEFAULT_AI_MODEL,
        source: 'sqlite',
        disabledBySettings: false
      };
    }
  }

  // 3. 回退读取服务端环境变量（成套读取，不被前端空 Key 的默认 DeepSeek 地址污染）
  const envKey = (process.env.OPENAI_API_KEY || process.env.AI_API_KEY || '').trim();
  if (envKey) {
    return {
      apiKey: envKey,
      baseURL: (process.env.OPENAI_BASE_URL || process.env.AI_BASE_URL || '').trim() || DEFAULT_AI_BASE_URL,
      model: (process.env.OPENAI_MODEL || process.env.AI_MODEL || '').trim() || DEFAULT_AI_MODEL,
      source: 'env',
      disabledBySettings: false
    };
  }

  return {
    apiKey: '',
    baseURL: DEFAULT_AI_BASE_URL,
    model: DEFAULT_AI_MODEL,
    source: 'none',
    disabledBySettings: false
  };
}
