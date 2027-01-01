'use client';

import * as React from 'react';
import { useRef, useState } from 'react';
import { Sparkles, Save, RefreshCw, X } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import AiConfigSection, { type AiConfigSectionRef } from './AiConfigSection';

export interface AiConfigModalProps {
  onClose: () => void;
}

export default function AiConfigModal({ onClose }: AiConfigModalProps) {
  const sectionRef = useRef<AiConfigSectionRef>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);

  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      await sectionRef.current?.save();
    } finally {
      setIsSaving(false);
    }
  };

  const handleTest = async () => {
    if (isTesting) return;
    setIsTesting(true);
    try {
      await sectionRef.current?.test();
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        overlayClassName="z-[200]"
        className="sm:max-w-lg max-h-[86vh] p-0 gap-0 overflow-hidden rounded-2xl border border-border bg-card shadow-2xl z-[200] flex flex-col text-left"
        showCloseButton={false}
      >
        {/* 统一系统顶栏：与偏好设置、板块详情弹框对齐 */}
        <header className="px-6 py-4 border-b border-border/70 shrink-0 flex items-center justify-between gap-4 bg-card">
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-8 rounded-lg flex items-center justify-center bg-[var(--primary-soft)] text-[var(--portfolio-link)] border border-[var(--primary-border)] shrink-0">
              <Sparkles className="size-4" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-[15px] font-semibold tracking-tight text-foreground">
                AI 大模型配置
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5 truncate">
                用于持仓截图识别与行情 AI 盘面简评（OpenAI 兼容接口）
              </DialogDescription>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="关闭 AI 配置"
            className="size-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary/60 shrink-0 cursor-pointer"
          >
            <X className="size-4" />
          </Button>
        </header>

        {/* 中间内容区：首屏完整展示开关、预设与参数输入 */}
        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5 scrollbar-y-styled">
          <AiConfigSection ref={sectionRef} showImmediateSaveButton={false} showTestButton={false} onSaved={onClose} />
        </div>

        {/* 底部操作栏：与顶栏同宽通边对齐，无外边距错位 */}
        <footer className="px-6 py-3.5 border-t border-border/70 bg-card shrink-0 flex items-center justify-between gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleTest}
            disabled={isTesting || isSaving}
            className="h-9 px-3.5 text-xs font-medium gap-1.5 rounded-lg border-border hover:border-[var(--primary-border)] transition-colors cursor-pointer"
          >
            <RefreshCw className={isTesting ? 'size-3.5 animate-spin' : 'size-3.5'} />
            <span>{isTesting ? '测试中…' : '测试连接'}</span>
          </Button>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={isSaving}
              className="h-9 px-4 text-xs font-medium bg-secondary/40 border-border hover:bg-secondary/80 text-foreground rounded-lg cursor-pointer"
            >
              取消
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={handleSave}
              disabled={isSaving}
              className="h-9 px-4 text-xs font-medium gap-1.5 rounded-lg cursor-pointer"
            >
              <Save className="size-3.5" />
              <span>{isSaving ? '保存中…' : '保存配置'}</span>
            </Button>
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
