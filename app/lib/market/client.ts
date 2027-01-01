'use client';

import { getStoredToken } from '@/app/lib/authClient';
import type {
  HotSectorsResponse,
  MarketAiBriefResponse,
  MarketCapitalFlows,
  MarketSentimentOverview,
  SectorCategory,
  SectorDetailResponse,
  SectorPeriod,
  SectorSortKey
} from './types';

function buildAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const token = getStoredToken();
  const headers: Record<string, string> = { ...(extra || {}) };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function fetchMarketApi<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: buildAuthHeaders(init?.headers as Record<string, string> | undefined),
    cache: 'no-store'
  });

  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    const error = new Error(json?.message || json?.error || `请求失败 (${res.status})`) as Error & {
      code?: string;
      status?: number;
    };
    error.code = json?.error;
    error.status = res.status;
    throw error;
  }
  return json.data as T;
}

export function fetchMarketOverviewClient(force = false): Promise<MarketSentimentOverview> {
  const qs = force ? '?force=1' : '';
  return fetchMarketApi<MarketSentimentOverview>(`/api/market/overview${qs}`);
}

export function fetchMarketFlowsClient(
  params: {
    days?: number;
    sectorPeriod?: SectorPeriod;
    force?: boolean;
  } = {}
): Promise<MarketCapitalFlows> {
  const sp = new URLSearchParams();
  if (params.days) sp.set('days', String(params.days));
  if (params.sectorPeriod) sp.set('sectorPeriod', params.sectorPeriod);
  if (params.force) sp.set('force', '1');
  const qs = sp.toString();
  return fetchMarketApi<MarketCapitalFlows>(`/api/market/flows${qs ? `?${qs}` : ''}`);
}

export interface HotSectorsWithResonanceResponse extends HotSectorsResponse {
  holdingResonance?: Record<string, string[]>;
}

export function fetchHotSectorsClient(
  params: {
    type?: SectorCategory;
    period?: SectorPeriod;
    sort?: SectorSortKey;
    order?: 'desc' | 'asc';
    filterNoise?: boolean;
    limit?: number;
    holdingCodes?: string[];
    force?: boolean;
  } = {}
): Promise<HotSectorsWithResonanceResponse> {
  const sp = new URLSearchParams();
  if (params.type) sp.set('type', params.type);
  if (params.period) sp.set('period', params.period);
  if (params.sort) sp.set('sort', params.sort);
  if (params.order) sp.set('order', params.order);
  if (params.filterNoise === false) sp.set('filterNoise', '0');
  if (params.limit) sp.set('limit', String(params.limit));
  if (params.holdingCodes && params.holdingCodes.length > 0) {
    sp.set('holdingCodes', params.holdingCodes.slice(0, 120).join(','));
  }
  if (params.force) sp.set('force', '1');
  const qs = sp.toString();
  return fetchMarketApi<HotSectorsWithResonanceResponse>(`/api/market/sectors${qs ? `?${qs}` : ''}`);
}

export function fetchSectorDetailClient(params: {
  code?: string;
  name?: string;
  type?: SectorCategory;
  limit?: number;
}): Promise<SectorDetailResponse> {
  const sp = new URLSearchParams();
  if (params.code) sp.set('code', params.code);
  if (params.name) sp.set('name', params.name);
  if (params.type) sp.set('type', params.type);
  if (params.limit) sp.set('limit', String(params.limit));
  return fetchMarketApi<SectorDetailResponse>(`/api/market/sectors/detail?${sp.toString()}`);
}

export function fetchMarketAiBriefClient(params: {
  enabled?: boolean;
  apiKey?: string;
  baseURL?: string;
  model?: string;
  holdingCodes?: string[];
  force?: boolean;
}): Promise<MarketAiBriefResponse> {
  return fetchMarketApi<MarketAiBriefResponse>('/api/market/ai-brief', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params)
  });
}
