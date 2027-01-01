## v1.1.1 - 2027-01-01

### 变更

- fix(ai): 统一设置页 AI 助手、行情盘面简评与持仓截图识别的 `customSettings.aiConfig` 同步链路，服务端 `resolveAiConfig` 补齐 SQLite 持久化回退与成套来源解析（避免空 Key 默认地址污染环境变量配置）
- fix(ai): 设置页 AI 助手新增服务端环境变量就绪状态探测与一键测试，总开关关闭时明确提示并在保存新配置后自动清除行情页旧报错
- ci(docker): 优化 GHCR 多架构镜像发布为原生 `linux/amd64` + `linux/arm64` 并行构建与 Manifest 合并，构建耗时缩短至约 5 分钟

## v1.1.0 - 2027-01-01

### 变更

- feat(market): 新增市场情绪温度计、五档资金走向分析、南北向资金与多周期热点板块聚合引擎及接口
- feat(market): 重构行情页落地情绪温度计、资金流向、行业主力攻防榜、热点板块与持仓共振，全指标配备通俗人话解释并支持 AI 盘面简评
- feat(market): 重构全部板块多周期全景排行与关联基金弹框，区分场外基金与场内 ETF 并补齐实时估值，修复嵌套弹框连带关闭问题
- feat(market): 加固东财板块防限流机制，一级行业批量直连并补充新浪财经回退与过期缓存兜底，修正沪深资金守恒与历史主力占比口径
- feat(mcp): 新增 `get_market_sentiment`、`get_capital_flows`、`get_hot_sectors` 只读监控工具并融入养基日报
- style(theme): 统一全站中性炭黑 / 洁净浅灰金融语义色板（WCAG AA/AAA）与核心操作高亮层次
- style(ui): 优化顶栏居中对称、左侧导航常驻展示及首页分组分段栏对齐
- refactor(settings): 重构偏好设置弹框为无全局页脚双栏自动保存架构，常规偏好修改即时落盘至 SQLite
- style(ai): 精简 AI 大模型配置表单层级并去重测试连接按钮，统一 AI 配置、使用帮助与编辑标签弹框边距规范
- ci(docker): 新增标签推送自动构建并发布多架构（amd64/arm64）GHCR 镜像工作流
- docs: 更新 README、设计系统规范、应用内使用帮助指南与新版界面截图

## v1.0.16 - 2026-12-30

### 变更

- feat(mcp): 支持系统内密钥管理、权限分组控制与接入指南
- fix(sync): 修复登录后与 StrictMode 下 SQLite 数据未自动加载

## v1.0.15 - 2026-12-29

### 变更

- chore(deps): 升级依赖并替换 lucide Github 图标为本地 SVG
- feat(mcp): 新增只读监控 MCP 服务支持 Muse 接入

## v1.0.14 - 2026-12-23

### 变更

- fix(依赖): 更新 Next.js、Sentry SDK 和 Lodash 至安全修复版本。
- feat(收益): 组合和单只基金可按日、周、月、年查看收益。组合收益支持日历和逐日基金明细。
- fix(收益): 按北京时间标注实际净值日，区分今日、昨日、前一交易日、估算和待更新。统一加减仓和红利再投后的收益计算。
- style(界面): 简化首页、基金详情和登录界面，移除刷新时的数字滚动和行情轮播，调整窄屏表格布局。

## v1.0.13 - 2026-11-26

### 变更

- fix(changelog): 移除全局modal类名与宽度锁死限制，真加宽至820px并精简日志排版
- style(changelog): 进一步加宽更新日志弹框宽度至 800px
- style(changelog): 适度加宽更新日志弹框尺寸至 640px
- refactor(guide): 将 Star 引导优化为右下角轻量悬浮卡片，移除全屏遮罩
- feat(guide): 新增首页初次访问 GitHub Star 引导弹窗
- refactor(ui): 统一更新日志弹窗规范，精简边距与头部层次
- refactor(changelog): 精简更新日志弹窗内边距与卡片排版
- refactor(ui): 全面精简Star入口与底栏排版，移除冗余堆砌并修复语雀失效外链
- feat(branding): 全站合理增设 GitHub Star 入口并优化顶栏、菜单与底栏交互

## v1.0.12 - 2026-11-25

### 变更

- fix(changelog): 移除更新日志弹窗多余完成按钮并自动同步最新版本日志

## v1.0.11 - 2026-11-25

### 变更

- perf(ui): 优化卡片与表格视图切换响应及离屏渲染性能
- fix(ui): 修复无障碍可访问性、暗色主色对比度、Safari防缩放及滚动卡顿问题
- feat(ui): 移动端操作栏与导航优化、Safari防缩放及错误处理增强
- fix(ui): 修复操作菜单与弹窗焦点冲突、消除滚动条跳动并重构分红方式等弹窗布局
- docs: 增加 LINUX DO 社区致谢与认可徽标

## v1.0.10 - 2026-11-22

### 变更

- feat(ui): 升级搜索栏交互与全局截图粘贴识图，重构各处引导按钮
- feat(changelog): 全面重构更新日志弹窗并接入结构化版本历史与多维筛选

## v1.0.9 - 2026-11-20

### 变更

- fix(scan): 深度优化截图识别与 AI 配置弹框 UI 交互体验

## v1.0.8 - 2026-11-20

### 变更

- fix(scan): 修复本地 OCR 汉字字间空格与千分位双点截断导致的份额成本丢失问题

## v1.0.7 - 2026-11-20

### 变更

- feat(scan): 支持 AI 视觉直读持仓截图及成本份额提取与三级降级机制

## v1.0.6 - 2026-11-19

### 变更

- fix(table): 修复小屏/分屏下全局 CSS 导致表格列错位及金额截断问题

## v1.0.5 - 2026-11-19

### 变更

- fix: 优化未输入基金代码提示体验及 Toast 遮挡问题
- fix(scan): resolve overlap between AI config button and dialog close button
- ci(docker): add opencontainers source label to link package to repository

## v1.0.4 - 2026-11-18

### 变更

- fix(docker): add fallback for npm install during multiarch build
- refactor(layout): adopt shadcn sticky header standard and eliminate navbar height hacks

## v1.0.3 - 2026-11-18

### 变更

- feat(auth): fix initial setup guard and support docker default credentials

## v1.0.2 - 2026-11-11

### 变更

- chore: 规范化脚本代码风格与 eslint prettier 格式
- style(mobile): 深度打磨小屏可读性与响应式排版，根除列头折行与顶栏挤压问题
- docs: 更新饱满高颜值且完全脱敏的实机资产看板截图
- docs: 更新解锁后的真实系统界面预览截图并脱敏截图脚本
- docs: 全面重构 README，接入新版 3D Logo 与最新高清界面实机截图
- chore(release): 优化发布脚本凭据传递与跨平台兼容性

## v1.0.1 - 2026-11-11

### 变更

- chore(release): 增加 release.mjs 启动器适配 Windows Git Bash
- chore(release): 优化 Windows 下 Docker 凭据自动提取逻辑
- chore: 引入自动化发版脚本与生产 compose 配置
- style(ui): 全局图标打磨、布局对齐优化与 shadcn UI 标准化收敛
- feat(table): 基于 shadcn/ui 重构 PC 基金表格并彻底修复多列换行与透光穿透问题
- fix(scan): 修复识图导入弹框排版错乱并极大精简弹窗交互链路
- fix(sync): 彻底修复 SQLite 初始化在组件重渲染时重复触发覆盖本地数据的致命缺陷
- style(ui): 移除 Logo 冗余保存状态浮层文案
- fix: 修复全量审查中的安全漏洞、并发同步与计算逻辑缺陷
- feat(branding): 项目名变更为 fund-farm，底栏及反馈入口全面接入 GitHub Issues
- style(branding): 升级养基场超高清矢量吉祥物与纯矢量顶栏图标，解决小尺寸模糊问题
- style(branding): 接入全新 3D 拟态「小金鸡」吉祥物 App Icon
- style(branding): 落地「养基场」全新视觉 Logo（金鸡破晓 · 步步高升）
- chore(branding): 全面更名为「养基场」(FundFarm)
- feat: 内置基金关联板块与基准指数行情支持，清理历史遗留依赖与部署配置
- refactor: 重构顶部 Header 与操作交互，规范 AI 弹窗布局并修复全站排版闪烁
- feat: 全面优化 Better-UI 规范与修复嵌套按钮 Hydration 异常
- refactor: 彻底拔除 Supabase 依赖并清理部署残留与冗余技能配置
- fix(tutorial): 修复 PC 端使用帮助弹窗排版错乱与 12 列栅格冲突
- chore: 移除原作者个人信息与收款群码，重构内置帮助并规范致谢章节
- refactor(sync): 改造为实时自动保存至 SQLite 并清理遗留的手动同步入口
- refactor(types): 全面完成应用层与配置文件的 TypeScript 迁移
- refactor(auth): 彻底移除 Supabase 依赖并重构用户菜单与同步体验
- fix(FilterBar): 修复排序规则文本展示为空及视图切换与排序栏自适应布局问题
- style(modals): 根据 jakubkrehel/skills 标准打磨全局设置与弹窗设计系统
- style(settings): 根据 jakubkrehel/skills 标准打磨图标、颜色、字体与同心圆角间距
- refactor(settings): 移除'减少动态样式效果'设置项，精简视图偏好选项
- style(settings): 移除底部弹框 footer 中多余的当前分类指示
- fix(settings): 禁用点击遮罩层 (mask) 关闭弹框，防止误触丢失配置
- fix(ai): 优化连通性测试提示文案与展示位置，增加全局 Toast 反馈与即时内联状态
- style(settings): 全面去除设置弹框内标题下方冗余的描述性说明，保持极简现代风格
- style(ai): 精简 AI 大模型配置文案，去除冗余说明与长句描述
- refactor(settings): 移除多余的本地优先架构提示与侧边栏声明
- fix(settings): 隔离移动端与PC端侧边栏渲染，根除 .grid 类名污染导致的布局被挤压变形问题
- style(settings): 彻底消除横向滚动条，重构卡片质感配色与品牌视觉层次
- feat(settings): 将设置弹窗重构为桌面侧边栏布局，全面升级大模型 AI 接口配置中心
- fix(settings): 修复设置弹框遮罩层 z-index 高于内容层导致无法交互的问题
- refactor(settings): 全面采用官方 shadcn/ui 组件规范重构设置弹框及子模块
- fix(settings): 修复设置弹框开关列表被全局 grid 挤压成单字竖排的布局错乱
- refactor(settings): 基于分类与设计规范重构设置弹框为三标签页架构
- fix(search): 使用 shadcn/ui 的 Input 组件重构搜索框并解决图标与占位文本重叠问题
- fix(navbar): 使用 CSS Grid 实现顶栏输入框真居中并修复布局错乱
- fix(navbar): 将搜索框绝对居中固定并彻底去除点击时类名切换与伸缩动画
- fix(navbar): 规范顶栏输入框默认布局并移除聚焦伸缩晃动动画
- docs: 更新 AGENTS.md 与 GEMINI.md 架构与规范说明为 TypeScript
- refactor: 完成单页入口 app/page.tsx 全量 TypeScript 重构与类型补全
- refactor: 重构根布局、全局错误页与查询提供者为 TypeScript 规范
- refactor: 完成所有核心组件 TypeScript 重构（含弹窗调度、卡片与双端表格视图）
- refactor: 重构我的主页、行情页面与基金列表视图为 TypeScript 规范
- refactor: 重构我的收益日历页面组件为 TypeScript 与 shadcn/ui 规范
- refactor: 重构分时图、走势图、通用控件与图标集为 TypeScript 规范
- refactor: 重构导航栏、大盘指数折叠面板与移动端详情抽屉为 TypeScript 与 shadcn/ui 规范
- refactor: 重构收益明细与历史净值组件集为 TypeScript 与 shadcn/ui 规范
- refactor: 重构锁屏界面、数据源选择器及全局工具组件为 TypeScript 规范
- refactor: 重构用户菜单、刷新按钮、扫码按钮及常驻控制组件为 TypeScript 与规范化
- refactor: 重构全部板块、更新日志、导入确认与登录弹窗为 TypeScript 与 shadcn/ui 规范
- refactor: 重构基金标签编辑弹窗组件集为 TypeScript 与 shadcn/ui 规范
- refactor: 全量重构设置与配置类弹窗为 TypeScript 与 shadcn/ui 规范
- refactor: 全量升级交易记录类弹窗与资产汇总卡片为 TypeScript 与 shadcn/ui 规范
- refactor: 重构 TradeModal 与 DcaModal 为 TypeScript 与 shadcn/ui 组件规范
- refactor(ui): 落地 UI 排查治理与 P0/P1 缺陷修复 (等宽数字、Safari防缩放、Emoji图标矢量化、弹窗TS/shadcn升级)
- refactor: 重构业务弹窗模块为 TypeScript 与 shadcn/ui 组件规范
- refactor: 全量升级 components/ui 基础组件库为 TypeScript
- refactor: 推进 TypeScript 架构改造与全面接入 shadcn/ui 组件库
- perf: 深度优化 UI 渲染性能与存储状态流转，消除全树重绘与操作掉帧
- fix: 将 AI 大模型配置直接整合至主设置弹窗，并增加 SQLite 立即同步与多端回显保障
- feat: 支持通过 API Key 动态拉取服务商模型列表并提供下拉选择
- feat: 集成通用 OpenAI / OpenAPI 兼容大模型 SDK，支持 DeepSeek 等多平台持仓智能提取与可视化配置
- feat: 去除 Pro 限制，全面改造为本地 SQLite 存储与私有密码防窥登录系统
