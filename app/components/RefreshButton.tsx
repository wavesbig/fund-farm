'use client';

import { RotateCw } from 'lucide-react';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';

export interface RefreshButtonProps {
  refreshMs: number;
  manualRefresh: () => void;
  refreshing: boolean;
  fundsLength: number;
}

export default function RefreshButton({ refreshMs, manualRefresh, refreshing, fundsLength }: RefreshButtonProps) {
  const tooltipText =
    fundsLength === 0
      ? '暂无基金自选，添加后即可刷新'
      : refreshing
        ? '正在刷新最新估值...'
        : `立即刷新（每 ${Math.round(refreshMs / 1000)} 秒自动更新）`;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex">
          <button
            type="button"
            className="inline-flex size-[34px] cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground disabled:cursor-default"
            aria-label={refreshing ? '正在刷新估值' : '立即刷新'}
            onClick={manualRefresh}
            disabled={refreshing || fundsLength === 0}
            aria-busy={refreshing}
          >
            <RotateCw className="size-4" strokeWidth={1.8} aria-hidden="true" />
          </button>
        </span>
      </TooltipTrigger>
      <TooltipContent>
        <p>{tooltipText}</p>
      </TooltipContent>
    </Tooltip>
  );
}
