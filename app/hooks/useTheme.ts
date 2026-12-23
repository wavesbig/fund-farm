import { useState, useCallback, useLayoutEffect } from 'react';
import { storageStore } from '../stores';

export interface UseThemeReturn {
  theme: string;
  showThemeTransition: boolean;
  setShowThemeTransition: React.Dispatch<React.SetStateAction<boolean>>;
  handleThemeToggle: () => void;
}

/**
 * 在主题切换时临时关闭所有 CSS 过渡并强制执行样式刷新，
 * 避免全屏各元素由于过渡时长不一导致的色彩拖尾与闪烁
 */
function suppressThemeTransitions(action: () => void) {
  if (typeof document === 'undefined') {
    action();
    return;
  }
  const style = document.createElement('style');
  style.append(document.createTextNode('*,*::before,*::after{transition:none !important}'));
  document.head.append(style);
  action();
  void document.body.offsetHeight; // 强制同步样式重绘
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      style.remove();
    });
  });
}

/** 首屏主题由 layout 的内联脚本设置，只有主动切换主题时才持久化。 */
export function useTheme(): UseThemeReturn {
  // 初始固定为 dark，避免 SSR 与客户端首屏不一致导致 hydration 报错
  const [theme, setTheme] = useState<string>('dark');
  const [showThemeTransition, setShowThemeTransition] = useState<boolean>(false);

  const handleThemeToggle = useCallback(() => {
    const next = theme === 'dark' ? 'light' : 'dark';
    suppressThemeTransitions(() => {
      document.documentElement.setAttribute('data-theme', next);
      setTheme(next);
      storageStore.setItem('theme', next);
    });
  }, [theme]);

  // 首帧前同步主题（与 layout 中脚本设置的 data-theme 一致），减少图标闪烁
  useLayoutEffect(() => {
    try {
      const fromDom = document.documentElement.getAttribute('data-theme');
      if (fromDom === 'light' || fromDom === 'dark') {
        setTheme(fromDom);
        return;
      }
      const fromStorage = storageStore.getItem('theme');
      if (fromStorage === 'light' || fromStorage === 'dark') {
        setTheme(fromStorage);
        document.documentElement.setAttribute('data-theme', fromStorage);
      }
    } catch {}
  }, []);

  return { theme, showThemeTransition, setShowThemeTransition, handleThemeToggle };
}
