'use client';

import * as React from 'react';
import { useState, useEffect } from 'react';
import { Lock, KeyRound, Eye, EyeOff, ShieldCheck, ArrowRight, User } from 'lucide-react';
import { useAuthStore } from '../stores/authStore';
import { getStoredUsername } from '../lib/authClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';

export default function LockScreen() {
  const { isInitialized, login, setup, error } = useAuthStore();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [localError, setLocalError] = useState('');

  // 初始化加载上次登录保存的账号名，若无则默认 admin
  useEffect(() => {
    const savedUser = getStoredUsername();
    if (savedUser) {
      setUsername(savedUser);
    } else {
      setUsername('admin');
    }
  }, []);

  const displayError = localError || error;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');

    const trimmedUser = username.trim();
    const trimmedPass = password.trim();

    if (!trimmedUser) {
      setLocalError('请输入账号名');
      return;
    }

    if (!trimmedPass) {
      setLocalError('请输入访问密码');
      return;
    }

    if (!isInitialized) {
      if (trimmedUser.length < 2) {
        setLocalError('账号名长度不能少于 2 位');
        return;
      }
      if (trimmedPass.length < 4) {
        setLocalError('密码长度不能少于 4 位');
        return;
      }
      if (trimmedPass !== confirmPassword.trim()) {
        setLocalError('两次输入的密码不一致');
        return;
      }
      setLoading(true);
      try {
        await setup({ username: trimmedUser, password: trimmedPass });
      } finally {
        setLoading(false);
      }
    } else {
      setLoading(true);
      try {
        await login({ username: trimmedUser, password: trimmedPass, rememberMe });
      } finally {
        setLoading(false);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center overflow-y-auto bg-background p-5">
      <div className="my-auto flex w-full max-w-[400px] flex-col rounded-xl border bg-card p-6 sm:p-8">
        <h2 className="mb-2 flex items-center gap-2 text-xl font-semibold text-foreground">
          {isInitialized ? <Lock size={20} /> : <ShieldCheck size={20} />}
          {isInitialized ? '解锁养基场' : '设置访问账号与密码'}
        </h2>
        <p className="mb-6 text-sm text-muted-foreground">
          {isInitialized ? '登录后查看持仓与收益。' : '首次使用，请创建管理员账号与访问密码。'}
        </p>
        {displayError && (
          <p role="alert" className="mb-3 text-sm text-destructive">
            {displayError}
          </p>
        )}

        {/* 表单 */}
        <form onSubmit={handleSubmit} className="w-full flex flex-col gap-3.5">
          {/* 账号名输入框 */}
          <div className="relative w-full flex items-center">
            <div className="absolute left-3 text-[var(--muted)] flex items-center pointer-events-none">
              <User className="w-4 h-4" />
            </div>
            <Input
              type="text"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                setLocalError('');
              }}
              aria-label="账号名"
              placeholder="账号名（默认 admin）"
              autoComplete="username"
              className="w-full pl-9 pr-4 h-10 rounded-lg text-[16PX] md:text-sm bg-background border-border"
            />
          </div>

          {/* 密码输入框 */}
          <div className="relative w-full flex items-center">
            <div className="absolute left-3 text-[var(--muted)] flex items-center pointer-events-none">
              <KeyRound className="w-4 h-4" />
            </div>
            <Input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setLocalError('');
              }}
              aria-label="访问密码"
              placeholder={isInitialized ? '输入访问密码' : '设置访问密码（至少 4 位）'}
              autoComplete={isInitialized ? 'current-password' : 'new-password'}
              autoFocus
              className="w-full pl-9 pr-10 h-10 rounded-lg text-[16PX] md:text-sm bg-background border-border"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3 text-[var(--muted)] hover:text-foreground transition-colors p-1 cursor-pointer"
              aria-label={showPassword ? '隐藏密码' : '显示密码'}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {/* 首次设置时二次确认密码 */}
          {!isInitialized && (
            <div className="relative w-full flex items-center">
              <div className="absolute left-3 text-[var(--muted)] flex items-center pointer-events-none">
                <KeyRound className="w-4 h-4" />
              </div>
              <Input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setLocalError('');
                }}
                aria-label="确认密码"
                placeholder="再次输入访问密码"
                autoComplete="new-password"
                className="w-full pl-9 pr-10 h-10 rounded-lg text-[16PX] md:text-sm bg-background border-border"
              />
            </div>
          )}

          {/* 记住我选项 */}
          {isInitialized && (
            <div className="flex items-center justify-between text-xs py-1">
              <label className="inline-flex items-center gap-2 cursor-pointer text-[var(--muted)] select-none">
                <Checkbox checked={rememberMe} onCheckedChange={(checked) => setRememberMe(Boolean(checked))} />
                <span>保持登录 30 天</span>
              </label>
            </div>
          )}

          {/* 提交按钮 */}
          <Button
            type="submit"
            disabled={loading}
            className="w-full h-11 rounded-xl mt-1.5 font-semibold text-sm gap-2 cursor-pointer"
          >
            {loading ? (
              <span>验证中…</span>
            ) : (
              <>
                <span>{isInitialized ? '解锁进入' : '完成设置并进入'}</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </Button>
        </form>
      </div>
    </div>
  );
}
