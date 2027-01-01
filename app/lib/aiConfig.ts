import { isString } from 'lodash';

export interface ResolvedAiConfig {
  apiKey: string;
  baseURL: string;
  model: string;
}

/**
 * 统一解析当前有效的大模型配置
 * 优先级：前端传递的配置 > 环境变量配置 > 默认预设
 */
export function resolveAiConfig(bodyConfig: Record<string, any> = {}): ResolvedAiConfig {
  const apiKey =
    (isString(bodyConfig.apiKey) && bodyConfig.apiKey.trim()) ||
    process.env.OPENAI_API_KEY ||
    process.env.AI_API_KEY ||
    '';

  const baseURL =
    (isString(bodyConfig.baseURL) && bodyConfig.baseURL.trim()) ||
    process.env.OPENAI_BASE_URL ||
    process.env.AI_BASE_URL ||
    'https://api.deepseek.com/v1';

  const model =
    (isString(bodyConfig.model) && bodyConfig.model.trim()) ||
    process.env.OPENAI_MODEL ||
    process.env.AI_MODEL ||
    'deepseek-chat';

  return { apiKey, baseURL, model };
}
