'use client';

import * as React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Settings,
  RotateCcw,
  Sliders,
  Sparkles,
  Plug,
  Database,
  Clock,
  Maximize2,
  Type,
  LineChart,
  Search,
  LayoutGrid,
  Download,
  Upload,
  Check,
  X
} from 'lucide-react';
import { toast as sonnerToast } from 'sonner';
import { useIsMobile } from '@/app/hooks/useIsMobile';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
  DrawerClose
} from '@/components/ui/drawer';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { Segmented } from '@/components/ui/segmented';
import AiConfigSection from './AiConfigSection';
import McpConfigSection from './McpConfigSection';
import { cn } from '@/lib/utils';
import { useSettingsStore, type FontSizeLevel } from '@/app/stores/settingsStore';
import packageJson from '@/package.json';

export interface SettingsModalProps {
  onClose: () => void;
  tempSeconds: number;
  setTempSeconds?: (sec: number) => void;
  saveSettings: (
    e: React.MouseEvent | React.FormEvent | undefined,
    seconds: number,
    showMarketIndex: boolean,
    showGroupFundSearch: boolean,
    isMobile: boolean,
    dynamicStyle: boolean,
    containerWidth: number,
    showGroupDropdown: boolean,
    aiConfig?: any,
    options?: { closeModal?: boolean }
  ) => void;
  exportLocalData: () => void;
  importFileRef: React.RefObject<HTMLInputElement | null>;
  handleImportFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  importMsg?: string;
  containerWidth?: number;
  setContainerWidth?: (width: number) => void;
  onResetContainerWidth?: () => void;
  showMarketIndexPc?: boolean;
  showMarketIndexMobile?: boolean;
  showGroupFundSearchPc?: boolean;
  showGroupFundSearchMobile?: boolean;
  dynamicStylePc?: boolean;
  dynamicStyleMobile?: boolean;
  showGroupDropdownPc?: boolean;
  showGroupDropdownMobile?: boolean;
}

interface SettingSwitchRowProps {
  id: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  ariaLabel: string;
}

function SettingSwitchRow({
  id,
  icon: Icon,
  title,
  description,
  checked,
  onCheckedChange,
  ariaLabel
}: SettingSwitchRowProps) {
  return (
    <div
      onClick={() => onCheckedChange(!checked)}
      className="w-full flex flex-row items-center justify-between px-4 py-3.5 gap-3 hover:bg-secondary/35 transition-colors duration-150 min-w-0 cursor-pointer select-none"
    >
      <div className="flex items-center gap-3 flex-1 min-w-0 pr-2">
        <div className="size-8 rounded-lg flex items-center justify-center bg-[var(--primary-soft)] text-[var(--portfolio-link)] border border-[var(--primary-border)] shrink-0">
          <Icon className="size-4" />
        </div>
        <div className="flex-1 min-w-0">
          <Label
            htmlFor={id}
            onClick={(e) => e.stopPropagation()}
            className="text-sm font-medium text-foreground cursor-pointer truncate block tracking-tight"
          >
            {title}
          </Label>
          {description && <p className="text-[12px] text-muted-foreground leading-relaxed mt-0.5">{description}</p>}
        </div>
      </div>
      <div onClick={(e) => e.stopPropagation()}>
        <Switch
          id={id}
          checked={checked}
          onCheckedChange={onCheckedChange}
          aria-label={ariaLabel}
          className="shrink-0 ml-2"
        />
      </div>
    </div>
  );
}

type NavItemId = 'general' | 'ai' | 'mcp' | 'data';

interface NavItem {
  id: NavItemId;
  title: string;
  description: string;
  icon: React.ElementType;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'general',
    title: '常规',
    description: '刷新频率、字号缩放、页面宽度与首页视图偏好',
    icon: Sliders
  },
  {
    id: 'ai',
    title: 'AI 助手',
    description: '配置兼容 OpenAI 接口的大模型，用于持仓识别与行情简评',
    icon: Sparkles
  },
  {
    id: 'mcp',
    title: 'MCP 接入',
    description: '管理只读访问密钥，供外部 AI 客户端查询持仓与行情',
    icon: Plug
  },
  {
    id: 'data',
    title: '数据备份',
    description: '导出或从本地 JSON 快照恢复基金、持仓与偏好设置',
    icon: Database
  }
];

interface GeneralDraft {
  seconds: number;
  showMarketIndexPc: boolean;
  showMarketIndexMobile: boolean;
  showGroupFundSearchPc: boolean;
  showGroupFundSearchMobile: boolean;
  dynamicStylePc: boolean;
  dynamicStyleMobile: boolean;
  showGroupDropdownPc: boolean;
  showGroupDropdownMobile: boolean;
  containerWidth: number;
}

export default function SettingsModal({
  onClose,
  tempSeconds,
  saveSettings,
  exportLocalData,
  importFileRef,
  handleImportFileChange,
  importMsg,
  containerWidth = 1200,
  setContainerWidth,
  onResetContainerWidth,
  showMarketIndexPc = true,
  showMarketIndexMobile = true,
  showGroupFundSearchPc = true,
  showGroupFundSearchMobile = true,
  dynamicStylePc = true,
  dynamicStyleMobile = true,
  showGroupDropdownPc = false,
  showGroupDropdownMobile = false
}: SettingsModalProps) {
  const isMobile = useIsMobile();
  const fontSizeLevel = useSettingsStore((s) => s.fontSizeLevel);
  const setFontSizeLevel = useSettingsStore((s) => s.setFontSizeLevel);

  const [activeTab, setActiveTab] = useState<NavItemId>('general');
  const [aiMounted, setAiMounted] = useState(false);
  const [aiDirty, setAiDirty] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const customSecondsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [sliderDragging, setSliderDragging] = useState(false);
  const sliderDraggingRef = useRef(false);

  // 常规项本地受控副本（配合 generalRef 实现即时落盘且无连点竞态）
  const [localSeconds, setLocalSeconds] = useState(tempSeconds);
  const [localShowMarketIndexPc, setLocalShowMarketIndexPc] = useState(showMarketIndexPc);
  const [localShowMarketIndexMobile, setLocalShowMarketIndexMobile] = useState(showMarketIndexMobile);
  const [localShowGroupFundSearchPc, setLocalShowGroupFundSearchPc] = useState(showGroupFundSearchPc);
  const [localShowGroupFundSearchMobile, setLocalShowGroupFundSearchMobile] = useState(showGroupFundSearchMobile);
  const [localShowGroupDropdownPc, setLocalShowGroupDropdownPc] = useState(showGroupDropdownPc);
  const [localShowGroupDropdownMobile, setLocalShowGroupDropdownMobile] = useState(showGroupDropdownMobile);
  const [localContainerWidth, setLocalContainerWidth] = useState(containerWidth);

  const generalRef = useRef<GeneralDraft>({
    seconds: tempSeconds,
    showMarketIndexPc,
    showMarketIndexMobile,
    showGroupFundSearchPc,
    showGroupFundSearchMobile,
    dynamicStylePc,
    dynamicStyleMobile,
    showGroupDropdownPc,
    showGroupDropdownMobile,
    containerWidth
  });

  const pageWidthTrackRef = useRef<HTMLDivElement>(null);
  const [viewWidth, setViewWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 1200);
  const maxWidth = Math.max(viewWidth, 2000);

  useEffect(() => {
    const update = () => setViewWidth(window.innerWidth);
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
      if (customSecondsTimerRef.current) clearTimeout(customSecondsTimerRef.current);
    };
  }, []);

  // 同步外部 props 到本地副本
  useEffect(() => {
    setLocalSeconds(tempSeconds);
    generalRef.current.seconds = tempSeconds;
  }, [tempSeconds]);

  useEffect(() => {
    setLocalShowMarketIndexPc(showMarketIndexPc);
    generalRef.current.showMarketIndexPc = showMarketIndexPc;
  }, [showMarketIndexPc]);

  useEffect(() => {
    setLocalShowMarketIndexMobile(showMarketIndexMobile);
    generalRef.current.showMarketIndexMobile = showMarketIndexMobile;
  }, [showMarketIndexMobile]);

  useEffect(() => {
    setLocalShowGroupFundSearchPc(showGroupFundSearchPc);
    generalRef.current.showGroupFundSearchPc = showGroupFundSearchPc;
  }, [showGroupFundSearchPc]);

  useEffect(() => {
    setLocalShowGroupFundSearchMobile(showGroupFundSearchMobile);
    generalRef.current.showGroupFundSearchMobile = showGroupFundSearchMobile;
  }, [showGroupFundSearchMobile]);

  useEffect(() => {
    generalRef.current.dynamicStylePc = dynamicStylePc;
  }, [dynamicStylePc]);

  useEffect(() => {
    generalRef.current.dynamicStyleMobile = dynamicStyleMobile;
  }, [dynamicStyleMobile]);

  useEffect(() => {
    setLocalShowGroupDropdownPc(showGroupDropdownPc);
    generalRef.current.showGroupDropdownPc = showGroupDropdownPc;
  }, [showGroupDropdownPc]);

  useEffect(() => {
    setLocalShowGroupDropdownMobile(showGroupDropdownMobile);
    generalRef.current.showGroupDropdownMobile = showGroupDropdownMobile;
  }, [showGroupDropdownMobile]);

  useEffect(() => {
    setLocalContainerWidth(containerWidth);
    generalRef.current.containerWidth = containerWidth;
  }, [containerWidth]);

  const markAutoSaved = useCallback(() => {
    setJustSaved(true);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => {
      setJustSaved(false);
    }, 1800);
  }, []);

  const persistGeneral = useCallback(
    (patch: Partial<GeneralDraft>) => {
      const next = { ...generalRef.current, ...patch };
      generalRef.current = next;

      const parsedSeconds = Number(next.seconds);
      const safeSeconds =
        Number.isFinite(parsedSeconds) && parsedSeconds >= 30
          ? Math.round(parsedSeconds)
          : Math.max(30, Number(tempSeconds) || 30);

      saveSettings(
        undefined,
        safeSeconds,
        isMobile ? next.showMarketIndexMobile : next.showMarketIndexPc,
        isMobile ? next.showGroupFundSearchMobile : next.showGroupFundSearchPc,
        isMobile,
        isMobile ? next.dynamicStyleMobile : next.dynamicStylePc,
        next.containerWidth,
        isMobile ? next.showGroupDropdownMobile : next.showGroupDropdownPc,
        undefined,
        { closeModal: false }
      );
      markAutoSaved();
    },
    [isMobile, saveSettings, tempSeconds, markAutoSaved]
  );

  const clampedWidth = Math.min(maxWidth, Math.max(600, Number(localContainerWidth) || 1200));
  const widthRange = Math.max(1, maxWidth - 600);
  const pageWidthPercent = ((clampedWidth - 600) / widthRange) * 100;

  const updateWidthByClientX = (clientX: number) => {
    if (!pageWidthTrackRef.current || !setContainerWidth) return;
    const rect = pageWidthTrackRef.current.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = (clientX - rect.left) / rect.width;
    const clampedRatio = Math.min(1, Math.max(0, ratio));
    const rawWidth = 600 + clampedRatio * Math.max(0, maxWidth - 600);
    const snapped = Math.round(rawWidth / 10) * 10;
    setLocalContainerWidth(snapped);
    generalRef.current.containerWidth = snapped;
    setContainerWidth(snapped);
  };

  useEffect(() => {
    if (!sliderDragging) return;
    const onPointerUp = () => {
      sliderDraggingRef.current = false;
      setSliderDragging(false);
      persistGeneral({ containerWidth: generalRef.current.containerWidth });
    };
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerUp);
    return () => {
      document.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('pointercancel', onPointerUp);
    };
  }, [sliderDragging, persistGeneral]);

  const handleSelectRefreshSeconds = (val: number) => {
    if (customSecondsTimerRef.current) clearTimeout(customSecondsTimerRef.current);
    setLocalSeconds(val);
    persistGeneral({ seconds: val });
  };

  const handleCustomSecondsChange = (raw: string) => {
    const num = Number(raw);
    setLocalSeconds(num);
    if (customSecondsTimerRef.current) clearTimeout(customSecondsTimerRef.current);
    if (Number.isFinite(num) && num >= 30) {
      customSecondsTimerRef.current = setTimeout(() => {
        persistGeneral({ seconds: Math.round(num) });
      }, 450);
    }
  };

  const handleCustomSecondsCommit = () => {
    if (customSecondsTimerRef.current) clearTimeout(customSecondsTimerRef.current);
    if (Number.isFinite(localSeconds) && localSeconds >= 30) {
      const rounded = Math.round(localSeconds);
      setLocalSeconds(rounded);
      persistGeneral({ seconds: rounded });
    }
  };

  const handleResetWidthImmediate = () => {
    if (!onResetContainerWidth) return;
    onResetContainerWidth();
    setLocalContainerWidth(1200);
    generalRef.current.containerWidth = 1200;
    markAutoSaved();
    sonnerToast.success('已恢复默认宽度 1200px');
  };

  const handleTabChange = useCallback((tab: NavItemId) => {
    setActiveTab(tab);
    if (tab === 'ai') setAiMounted(true);
  }, []);

  const activeNavMeta = NAV_ITEMS.find((item) => item.id === activeTab) || NAV_ITEMS[0];

  // 渲染状态徽标（仅在对应页签有意义时显示）
  const renderStatusPill = () => {
    if (activeTab === 'general') {
      return (
        <span
          className={cn(
            'inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full border transition-colors select-none shrink-0',
            justSaved
              ? 'bg-[var(--down-soft)] text-[var(--success)] border-[var(--down-border)]'
              : 'bg-secondary/50 text-muted-foreground border-border/60'
          )}
        >
          {justSaved && <Check className="size-3 shrink-0" />}
          <span>{justSaved ? '已自动保存' : '修改即时生效'}</span>
        </span>
      );
    }
    if (activeTab === 'ai' && aiDirty) {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full border bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 select-none shrink-0">
          <span className="size-1.5 rounded-full bg-amber-500" />
          <span>有未保存修改</span>
        </span>
      );
    }
    return null;
  };

  // 分类 1：常规（所有选项均修改即自动保存生效）
  const renderGeneralSection = () => (
    <div className="space-y-5 w-full min-w-0">
      <div className="space-y-3 min-w-0">
        <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider px-0.5">
          数据与外观
        </div>

        {/* 自动刷新频率 */}
        <Card className="p-4 gap-3 bg-card/60 border border-border/70 hover:border-border transition-colors shadow-xs rounded-2xl min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="size-8 rounded-lg flex items-center justify-center bg-[var(--primary-soft)] text-[var(--portfolio-link)] border border-[var(--primary-border)] shrink-0">
                <Clock className="size-4" />
              </div>
              <div className="min-w-0">
                <Label className="text-sm font-semibold text-foreground tracking-tight">自动刷新频率</Label>
                <p className="text-[12px] text-muted-foreground mt-0.5">控制基金估值行情的后台静默轮询间隔</p>
              </div>
            </div>
            <Badge
              variant="outline"
              className="font-mono text-xs tabular-nums bg-secondary/60 border-border/70 px-2.5 py-0.5 h-6 shrink-0"
            >
              {localSeconds || 30} 秒
            </Badge>
          </div>
          <Segmented
            value={localSeconds}
            onChange={(val) => handleSelectRefreshSeconds(Number(val))}
            layoutId="settings-refresh-seconds"
            options={[
              { value: 30, label: '30 秒' },
              { value: 60, label: '60 秒' },
              { value: 120, label: '120 秒' },
              { value: 300, label: '300 秒' }
            ]}
          />
          <div className="flex items-center justify-between pt-0.5">
            <span className="text-xs text-muted-foreground">自定义刷新间隔（最低 30 秒）</span>
            <div className="relative w-28">
              <Input
                type="number"
                inputMode="numeric"
                min="30"
                step="5"
                value={localSeconds || ''}
                onChange={(e) => handleCustomSecondsChange(e.target.value)}
                onBlur={handleCustomSecondsCommit}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCustomSecondsCommit();
                }}
                placeholder="30"
                className="h-8 pr-7 text-right font-mono text-[16PX] md:text-xs bg-background/80 border-border/70 focus-visible:ring-1 focus-visible:ring-primary/40 rounded-lg"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground pointer-events-none select-none">
                秒
              </span>
            </div>
          </div>
          {localSeconds < 30 && <p className="text-destructive text-xs font-medium">请输入不少于 30 秒的间隔</p>}
        </Card>

        {/* 系统界面字号大小 */}
        <Card className="p-4 gap-3 bg-card/60 border border-border/70 hover:border-border transition-colors shadow-xs rounded-2xl min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="size-8 rounded-lg flex items-center justify-center bg-[var(--primary-soft)] text-[var(--portfolio-link)] border border-[var(--primary-border)] shrink-0">
                <Type className="size-4" />
              </div>
              <div className="min-w-0">
                <Label className="text-sm font-semibold text-foreground tracking-tight">系统界面字号大小</Label>
                <p className="text-[12px] text-muted-foreground mt-0.5">调节全局文字与数字大小，提升阅读舒适度</p>
              </div>
            </div>
            <Badge
              variant="outline"
              className="text-xs bg-secondary/60 border-border/70 px-2.5 py-0.5 h-6 font-medium shrink-0"
            >
              {fontSizeLevel === 'standard' && '标准 (16px)'}
              {fontSizeLevel === 'comfortable' && '适中 (17.5px)'}
              {fontSizeLevel === 'large' && '偏大 (18.5px)'}
              {fontSizeLevel === 'extra-large' && '特大 (20px)'}
            </Badge>
          </div>
          <Segmented
            value={fontSizeLevel}
            onChange={(val) => {
              setFontSizeLevel(val as FontSizeLevel);
              markAutoSaved();
            }}
            layoutId="settings-font-size"
            options={[
              { value: 'standard', label: '标准' },
              { value: 'comfortable', label: '适中 (推荐)' },
              { value: 'large', label: '偏大' },
              { value: 'extra-large', label: '特大' }
            ]}
          />
        </Card>

        {/* 页面最大宽度（PC 专属） */}
        {!isMobile && setContainerWidth && (
          <Card className="p-4 gap-3 bg-card/60 border border-border/70 hover:border-border transition-colors shadow-xs rounded-2xl min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div className="size-8 rounded-lg flex items-center justify-center bg-[var(--primary-soft)] text-[var(--portfolio-link)] border border-[var(--primary-border)] shrink-0">
                  <Maximize2 className="size-4" />
                </div>
                <div className="min-w-0">
                  <Label className="text-sm font-semibold text-foreground tracking-tight">页面最大宽度</Label>
                  <p className="text-[12px] text-muted-foreground mt-0.5">拖动时实时预览背景宽度，松手自动保存</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Badge
                  variant="outline"
                  className="font-mono text-xs tabular-nums bg-secondary/60 border-border/70 px-2.5 py-0.5 h-6"
                >
                  {clampedWidth}px
                </Badge>
                {onResetContainerWidth && clampedWidth !== 1200 && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 text-muted-foreground hover:text-foreground rounded-md transition-colors cursor-pointer"
                        onClick={handleResetWidthImmediate}
                        aria-label="重置页面宽度"
                      >
                        <RotateCcw className="size-3.5" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>恢复默认宽度 1200px</p>
                    </TooltipContent>
                  </Tooltip>
                )}
              </div>
            </div>
            <div className="pt-1 w-full min-w-0">
              <div
                ref={pageWidthTrackRef}
                className="group relative h-5 cursor-grab active:cursor-grabbing flex items-center w-full select-none"
                onPointerDown={(e) => {
                  sliderDraggingRef.current = true;
                  setSliderDragging(true);
                  updateWidthByClientX(e.clientX);
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (!sliderDraggingRef.current) return;
                  updateWidthByClientX(e.clientX);
                }}
              >
                <Progress
                  value={pageWidthPercent}
                  className="h-2 w-full rounded-full"
                  indicatorClassName="!bg-none bg-primary !transition-none"
                />
                <div
                  className="pointer-events-none absolute top-1/2 -translate-y-1/2 transition-transform group-hover:scale-110"
                  style={{ left: `${pageWidthPercent}%`, transform: 'translate(-50%, -50%)' }}
                >
                  <div className="size-4.5 rounded-full bg-primary shadow-sm shadow-primary/30 border-2 border-background" />
                </div>
              </div>
            </div>
            <div className="flex justify-between text-xs text-muted-foreground font-medium tabular-nums">
              <span>紧凑 (600px)</span>
              <span>标准 (1200px)</span>
              <span>自适应宽屏</span>
            </div>
          </Card>
        )}
      </div>

      {/* 视图偏好：单容器分组列表 */}
      <div className="space-y-2 min-w-0">
        <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider px-0.5">视图偏好</div>
        <div className="rounded-2xl border border-border/70 bg-card/60 divide-y divide-border/60 overflow-hidden shadow-xs">
          <SettingSwitchRow
            id="setting-market-index"
            icon={LineChart}
            title="显示大盘指数行情"
            description="在首页顶部展示上证、深证、创业板等大盘行情走势"
            checked={isMobile ? localShowMarketIndexMobile : localShowMarketIndexPc}
            onCheckedChange={(checked) => {
              const nextValue = Boolean(checked);
              if (isMobile) {
                setLocalShowMarketIndexMobile(nextValue);
                persistGeneral({ showMarketIndexMobile: nextValue });
              } else {
                setLocalShowMarketIndexPc(nextValue);
                persistGeneral({ showMarketIndexPc: nextValue });
              }
            }}
            ariaLabel="显示大盘指数"
          />

          <SettingSwitchRow
            id="setting-group-search"
            icon={Search}
            title="分组内基金即时搜索"
            description="在分组标签下方提供即时的自选基金代码与名称过滤搜索"
            checked={isMobile ? localShowGroupFundSearchMobile : localShowGroupFundSearchPc}
            onCheckedChange={(checked) => {
              const nextValue = Boolean(checked);
              if (isMobile) {
                setLocalShowGroupFundSearchMobile(nextValue);
                persistGeneral({ showGroupFundSearchMobile: nextValue });
              } else {
                setLocalShowGroupFundSearchPc(nextValue);
                persistGeneral({ showGroupFundSearchPc: nextValue });
              }
            }}
            ariaLabel="显示分组内基金搜索"
          />

          <SettingSwitchRow
            id="setting-group-dropdown"
            icon={LayoutGrid}
            title="下拉形式展示分组"
            description="以紧凑下拉菜单展示分组列表，节省横向空间"
            checked={isMobile ? localShowGroupDropdownMobile : localShowGroupDropdownPc}
            onCheckedChange={(checked) => {
              const nextValue = Boolean(checked);
              if (isMobile) {
                setLocalShowGroupDropdownMobile(nextValue);
                persistGeneral({ showGroupDropdownMobile: nextValue });
              } else {
                setLocalShowGroupDropdownPc(nextValue);
                persistGeneral({ showGroupDropdownPc: nextValue });
              }
            }}
            ariaLabel="下拉形式展示分组"
          />
        </div>
      </div>
    </div>
  );

  // 分类 2：AI 助手（表单内独立维护「测试连接」「撤销」「保存配置」）
  const renderAiSection = () => (
    <div className="w-full min-w-0">
      <AiConfigSection
        showImmediateSaveButton={true}
        showTestButton={true}
        onDirtyChange={setAiDirty}
        className="border-0 bg-transparent p-0 mb-0 shadow-none w-full min-w-0"
      />
    </div>
  );

  // 分类 4：数据备份与恢复
  const renderDataSection = () => (
    <div className="space-y-4 w-full min-w-0">
      <div className="rounded-2xl border border-border/70 bg-card/60 divide-y divide-border/60 overflow-hidden shadow-xs">
        <div className="flex flex-row items-center justify-between px-4 py-4 gap-3 hover:bg-secondary/35 transition-colors min-w-0">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="size-8 rounded-lg flex items-center justify-center bg-[var(--primary-soft)] text-[var(--portfolio-link)] border border-[var(--primary-border)] shrink-0">
              <Download className="size-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-medium tracking-tight text-foreground truncate">导出配置备份 (JSON)</div>
              <p className="text-[12px] text-muted-foreground mt-0.5">
                将全部自选基金、持仓记录、分组及界面偏好导出为本地快照
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={exportLocalData}
            className="h-8.5 px-3.5 text-xs font-medium shrink-0 rounded-lg border-border/70 hover:border-[var(--primary-border)] transition-colors cursor-pointer"
          >
            导出备份
          </Button>
        </div>

        <div className="flex flex-row items-center justify-between px-4 py-4 gap-3 hover:bg-secondary/35 transition-colors min-w-0">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="size-8 rounded-lg flex items-center justify-center bg-[var(--primary-soft)] text-[var(--portfolio-link)] border border-[var(--primary-border)] shrink-0">
              <Upload className="size-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-medium tracking-tight text-foreground truncate">恢复导入配置</div>
              <p className="text-[12px] text-muted-foreground mt-0.5">
                选择此前导出的 JSON 备份文件进行覆盖恢复，导入后立即生效
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => importFileRef.current?.click?.()}
            className="h-8.5 px-3.5 text-xs font-medium shrink-0 rounded-lg border-border/70 hover:border-[var(--primary-border)] transition-colors cursor-pointer"
          >
            选择文件
          </Button>
        </div>
      </div>

      <input
        ref={importFileRef}
        type="file"
        accept="application/json"
        style={{ display: 'none' }}
        onChange={handleImportFileChange}
      />
      {importMsg && (
        <div className="p-3 rounded-xl bg-secondary/40 border border-border/70 text-xs text-muted-foreground text-center">
          {importMsg}
        </div>
      )}
    </div>
  );

  const renderTabContent = () => (
    <div className="w-full min-w-0">
      {activeTab === 'general' && renderGeneralSection()}
      {aiMounted && <div className={cn(activeTab !== 'ai' && 'hidden')}>{renderAiSection()}</div>}
      {activeTab === 'mcp' && <McpConfigSection />}
      {activeTab === 'data' && renderDataSection()}
    </div>
  );

  // 移动端：底部抽屉（无全局杂糅页脚，每页自治）
  if (isMobile) {
    return (
      <Drawer
        open
        onOpenChange={(open) => {
          if (!open) onClose?.();
        }}
      >
        <DrawerContent
          defaultHeight="88vh"
          maxHeight="92vh"
          className="flex flex-col p-0 gap-0 overflow-hidden bg-card border-t border-border shadow-2xl rounded-t-2xl"
        >
          <DrawerHeader className="px-4 py-3.5 border-b border-border shrink-0 text-left bg-card flex flex-row items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="size-8 rounded-lg flex items-center justify-center bg-[var(--primary-soft)] text-[var(--portfolio-link)] border border-[var(--primary-border)] shrink-0">
                <Settings className="size-4" />
              </div>
              <div className="min-w-0">
                <DrawerTitle className="text-base font-semibold tracking-tight text-foreground">偏好与设置</DrawerTitle>
                <DrawerDescription className="sr-only">移动端偏好与设置面板</DrawerDescription>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {renderStatusPill()}
              <DrawerClose asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 rounded-full text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="size-4" />
                </Button>
              </DrawerClose>
            </div>
          </DrawerHeader>

          <div className="px-4 py-2.5 shrink-0 bg-card border-b border-border/60">
            <Segmented
              value={activeTab}
              onChange={(val) => handleTabChange(val as NavItemId)}
              layoutId="settings-mobile-nav-tabs"
              options={NAV_ITEMS.map((item) => ({
                value: item.id,
                label: item.title,
                icon: item.icon
              }))}
            />
          </div>

          <div className="flex-1 min-w-0 overflow-y-auto p-4 pb-6 scrollbar-y-styled">
            <div className="w-full min-w-0">{renderTabContent()}</div>
          </div>
        </DrawerContent>
      </Drawer>
    );
  }

  // PC 端：主流双栏独立设置弹框（左侧通高导航 + 右侧页签顶栏与内容，彻底去除全局页脚）
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose?.();
      }}
    >
      <DialogContent
        overlayClassName={cn(sliderDragging && 'opacity-20 backdrop-blur-none transition-opacity')}
        className="sm:max-w-[840px] md:max-w-[900px] w-[95vw] h-[82vh] max-h-[680px] flex flex-row p-0 gap-0 overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
        showCloseButton={false}
        onPointerDownOutside={(e) => {
          if (sliderDraggingRef.current) e.preventDefault();
        }}
        onInteractOutside={(e) => {
          if (sliderDraggingRef.current) e.preventDefault();
        }}
      >
        {/* 左侧通高侧边栏 */}
        <aside className="w-[212px] shrink-0 border-r border-border bg-secondary/20 flex flex-col justify-between select-none">
          <div className="flex flex-col min-h-0">
            <div className="px-4 pt-5 pb-4 flex items-center gap-2.5">
              <div className="size-7 rounded-lg flex items-center justify-center bg-[var(--primary-soft)] text-[var(--portfolio-link)] border border-[var(--primary-border)] shrink-0">
                <Settings className="size-4" />
              </div>
              <DialogTitle className="text-[15px] font-semibold tracking-tight text-foreground">偏好与设置</DialogTitle>
              <DialogDescription className="sr-only">
                管理刷新频率、界面显示、AI 大模型、MCP 接入与数据备份
              </DialogDescription>
            </div>

            <nav className="px-2.5 flex flex-col gap-1" aria-label="设置分类">
              {NAV_ITEMS.map((item) => {
                const isActive = activeTab === item.id;
                const Icon = item.icon;
                const showDirtyDot = item.id === 'ai' && aiDirty;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleTabChange(item.id)}
                    className={cn(
                      'flex items-center gap-2.5 h-9 px-3 rounded-lg text-left text-[13px] font-medium transition-colors cursor-pointer group w-full',
                      isActive
                        ? 'bg-[var(--primary-soft)] text-[var(--portfolio-link)] border border-[var(--primary-border)] font-semibold'
                        : 'border border-transparent text-muted-foreground hover:text-foreground hover:bg-secondary/60'
                    )}
                  >
                    <Icon
                      className={cn(
                        'size-4 shrink-0 transition-colors',
                        isActive ? 'text-[var(--portfolio-link)]' : 'text-muted-foreground group-hover:text-foreground'
                      )}
                    />
                    <span className="truncate flex-1 text-left">{item.title}</span>
                    {showDirtyDot && (
                      <span className="size-1.5 rounded-full bg-amber-500 shrink-0" title="AI 配置有未保存的修改" />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="px-4 py-3 border-t border-border/50 text-[11px] text-muted-foreground flex items-center justify-between">
            <span>养基场</span>
            <span className="font-mono text-[11px] text-muted-foreground">v{packageJson.version}</span>
          </div>
        </aside>

        {/* 右侧主内容区：吸顶页签标题栏 + 独立滚动内容 */}
        <section className="flex-1 min-w-0 flex flex-col bg-card">
          <header className="px-6 py-4 border-b border-border/70 shrink-0 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <h3 className="text-[15px] font-semibold tracking-tight text-foreground">{activeNavMeta.title}</h3>
              <p className="text-xs text-muted-foreground mt-0.5 truncate">{activeNavMeta.description}</p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              {renderStatusPill()}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={onClose}
                aria-label="关闭设置"
                className="size-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary/60 cursor-pointer"
              >
                <X className="size-4" />
              </Button>
            </div>
          </header>

          <main className="flex-1 min-h-0 overflow-y-auto px-6 py-5 scrollbar-y-styled">
            <div className="w-full min-w-0">{renderTabContent()}</div>
          </main>
        </section>
      </DialogContent>
    </Dialog>
  );
}
