'use client';

import React, { useState } from 'react';
import { HelpCircle } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export interface HelpTipProps {
  title?: string;
  content: string;
  tip?: string;
  className?: string;
  side?: 'top' | 'bottom' | 'left' | 'right';
}

/**
 * 克制的“人话解释”轻提示组件：
 * - 桌面端支持鼠标悬停即看，也支持点击固定查看
 * - 移动端支持点击弹出，零版面拥挤
 */
export default function HelpTip({ title, content, tip, className, side = 'top' }: HelpTipProps) {
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={title ? `了解「${title}」` : '查看指标说明'}
          onMouseEnter={() => setOpen(true)}
          onMouseLeave={() => setOpen(false)}
          onClick={(e) => {
            e.stopPropagation();
            setOpen((prev) => !prev);
          }}
          className={cn(
            'inline-flex items-center justify-center rounded-full text-muted-foreground/60 hover:text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            className
          )}
        >
          <HelpCircle className="size-3.5" strokeWidth={1.8} />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side={side}
        sideOffset={6}
        align="start"
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="w-72 p-3 text-xs leading-relaxed bg-popover text-popover-foreground border border-border shadow-lg space-y-1.5 z-[120]"
      >
        {title && <div className="font-semibold text-foreground">{title}</div>}
        <p className="text-muted-foreground m-0">{content}</p>
        {tip && <p className="text-[11px] text-[var(--portfolio-link)] pt-1.5 border-t border-border/60 m-0">{tip}</p>}
      </PopoverContent>
    </Popover>
  );
}
