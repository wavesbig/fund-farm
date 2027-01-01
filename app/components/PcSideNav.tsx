'use client';

import { useEffect, useState } from 'react';
import { Home, TrendingUp, LucideIcon } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useIsMobile } from '../hooks/useIsMobile';

interface TabItem {
  id: string;
  label: string;
  Icon: LucideIcon;
}

const TABS: TabItem[] = [
  { id: 'home', label: '首页', Icon: Home },
  { id: 'market', label: '行情', Icon: TrendingUp }
];

export interface PcSideNavProps {
  value: string;
  onChange: (tab: string) => void;
}

export default function PcSideNav({ value, onChange }: PcSideNavProps) {
  const [mounted, setMounted] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const isMobile = useIsMobile();

  useEffect(() => setMounted(true), []);

  if (!mounted || isMobile) return null;

  return (
    <div
      className={`pc-side-nav-container ${isHovered ? 'is-hovered' : ''}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <nav className="pc-side-nav" role="navigation" aria-label="侧边导航">
        <div className="pc-side-nav-content">
          {TABS.map(({ id, label, Icon }) => {
            const active = value === id;
            return (
              <Tooltip key={id}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className={`pc-side-nav-item ${active ? 'is-active' : ''}`}
                    onClick={() => onChange(id)}
                    aria-current={active ? 'page' : undefined}
                    aria-label={label}
                  >
                    <span className="pc-side-nav-item-inner">
                      <span className="pc-side-nav-icon-wrap">
                        <Icon
                          className="pc-side-nav-icon transition-colors duration-150"
                          aria-hidden
                          strokeWidth={active ? 2.2 : 1.8}
                        />
                      </span>
                      <span className="pc-side-nav-label">{label}</span>
                    </span>
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right" sideOffset={8} className="xl:hidden">
                  <p>{label}</p>
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
