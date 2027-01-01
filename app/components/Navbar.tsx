'use client';

import React, { memo, RefObject } from 'react';
import Image from 'next/image';
import githubImg from '../assets/github.svg';
import SearchBar from './SearchBar';
import RefreshButton from './RefreshButton';
import UserMenu from './UserMenu';
import BrandLogo from './BrandLogo';
import { Moon, Sun } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Button } from '@/components/ui/button';

const GITHUB_REPO_URL = process.env.NEXT_PUBLIC_GITHUB_REPO_URL || 'https://github.com/wavesbig/fund-farm';

export interface NavbarProps {
  navbarRef?: RefObject<HTMLDivElement | null>;
  containerWidth?: string | number;
  refreshing: boolean;
  isSyncing?: boolean;
  selectedFunds: any[];
  toggleSelectFund: (fund: any) => void;
  dropdownRef?: RefObject<HTMLDivElement | null>;
  inputRef?: RefObject<HTMLInputElement | null>;
  searchTerm: string;
  handleSearchInput: (e: React.ChangeEvent<HTMLInputElement>) => void;
  showDropdown: boolean;
  setShowDropdown: (show: boolean) => void;
  searchResults: any[];
  isSearching: boolean;
  isScanning: boolean;
  handleScanClick: (e?: React.MouseEvent) => void;
  addFund: (e?: any) => void;
  refreshMs: number;
  manualRefresh: () => void;
  fundsLength: number;
  theme: string;
  handleThemeToggle: () => void;
  userAvatar?: string | null;
  onLogoClick?: () => void;
}

export const Navbar = memo(function Navbar({
  navbarRef,
  containerWidth,
  refreshing,
  isSyncing = false,
  selectedFunds,
  toggleSelectFund,
  dropdownRef,
  inputRef,
  searchTerm,
  handleSearchInput,
  showDropdown,
  setShowDropdown,
  searchResults,
  isSearching,
  isScanning,
  handleScanClick,
  addFund,
  refreshMs,
  manualRefresh,
  fundsLength,
  theme,
  handleThemeToggle,
  userAvatar,
  onLogoClick
}: NavbarProps) {
  return (
    <header className="navbar" ref={navbarRef}>
      <div
        className="navbar-inner"
        style={{
          maxWidth: containerWidth ? `${containerWidth}px` : '1200px'
        }}
      >
        {/* 1. 品牌 Logo 与 SQLite 本地同步指示 */}
        <div className="navbar-brand-slot flex items-center shrink-0">
          {onLogoClick ? (
            <button
              type="button"
              onClick={onLogoClick}
              className="inline-flex items-center bg-transparent border-0 p-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
              aria-label="返回养基场首页"
            >
              <BrandLogo isSyncing={isSyncing} />
            </button>
          ) : (
            <BrandLogo isSyncing={isSyncing} />
          )}
        </div>

        {/* 2. 基金搜索与快速添加区域（高度恒定锁定，绝不被选中的标签挤压跳变） */}
        <div className="navbar-add-fund" role="region" aria-label="添加基金">
          <div className="search-container" ref={dropdownRef}>
            <SearchBar
              inputRef={inputRef}
              searchTerm={searchTerm}
              handleSearchInput={handleSearchInput}
              showDropdown={showDropdown}
              setShowDropdown={setShowDropdown}
              searchResults={searchResults}
              isSearching={isSearching}
              selectedFunds={selectedFunds}
              toggleSelectFund={toggleSelectFund}
              isScanning={isScanning}
              handleScanClick={handleScanClick}
              addFund={addFund}
            />
          </div>
        </div>

        {/* 3. 顶部操作栏（尺寸与圆角严格归一化为 34px） */}
        <div className="actions flex items-center gap-1 sm:gap-1.5 shrink-0">
          {GITHUB_REPO_URL && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-[34px] rounded-lg text-muted-foreground hover:text-foreground hover:bg-white/[0.06] [data-theme=light]:hover:bg-black/[0.04] transition-colors cursor-pointer hidden sm:inline-flex"
                  onClick={() => window.open(GITHUB_REPO_URL, '_blank')}
                  aria-label="访问 GitHub 开源仓库"
                >
                  <Image
                    unoptimized
                    alt="GitHub"
                    src={githubImg}
                    width={18}
                    height={18}
                    className="opacity-70 hover:opacity-100 [[data-theme=light]_&]:brightness-0"
                  />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom" sideOffset={6}>
                <p>GitHub 源码仓库</p>
              </TooltipContent>
            </Tooltip>
          )}

          <RefreshButton
            refreshMs={refreshMs}
            manualRefresh={manualRefresh}
            refreshing={refreshing}
            fundsLength={fundsLength}
          />

          {/* 主题切换按钮 */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="size-8 sm:size-[34px] rounded-lg text-muted-foreground hover:text-foreground hover:bg-white/[0.06] [data-theme=light]:hover:bg-black/[0.04] transition-colors cursor-pointer"
                aria-label={theme === 'dark' ? '切换到亮色主题' : '切换到暗色主题'}
                onClick={handleThemeToggle}
              >
                {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom" sideOffset={6}>
              <p>{theme === 'dark' ? '切换到亮色' : '切换到暗色'}</p>
            </TooltipContent>
          </Tooltip>

          {/* 4. 用户中心菜单：移动端有固定底栏“我的”Tab，顶部隐藏冗余入口，彻底为搜索框释放宽度 */}
          <div className="hidden sm:inline-flex">
            <UserMenu userAvatar={userAvatar} />
          </div>
        </div>
      </div>
    </header>
  );
});

export default Navbar;
