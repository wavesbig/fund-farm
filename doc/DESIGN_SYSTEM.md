# 养基场设计系统规范 (FundFarm Financial Design System)

本项目围绕 **克制、高对比、低噪音的金融专业界面** 沉淀了一套统一的设计令牌与交互规范，覆盖暗色 / 亮色双主题、行情洞察数据可视化以及全站弹框架构。

---

## 1. 颜色令牌 (Color Tokens)

全部语义变量统一定义于 `app/globals.css`，暗色采用纯正中性炭灰阶（消除蓝黑/紫灰混杂），亮色采用洁净浅灰底 + 纯白卡片分层；**品牌色全站唯一，金融红绿严格限定于涨跌、盈亏与资金流向**。

### 1.1 主品牌色 (Single Brand Accent)
| Token | 暗色 (Dark) | 亮色 (Light) | 用途与对比度 |
| :--- | :--- | :--- | :--- |
| `--primary` | `#3b6fd4` | `#2558b5` | 核心主操作按钮（加仓、AI 盘面简评、保存配置等），白字对比度达 WCAG AA 标准 |
| `--portfolio-link` | `#7ea8f8` | `#2558b5` | 暗色高可读链接、导航高亮文字与图标点缀 |
| `--primary-soft` | `rgba(59, 111, 212, 0.14)` | `rgba(37, 88, 181, 0.09)` | 激活态标签、侧栏选中项及主操作轻底色 |
| `--primary-border` | `rgba(59, 111, 212, 0.30)` | `rgba(37, 88, 181, 0.22)` | 激活态边框与强调描边 |

### 1.2 画布与表面层级 (Neutral Surfaces)
| Token | 暗色 (Dark) | 亮色 (Light) | 说明 |
| :--- | :--- | :--- | :--- |
| `--bg` / `--background` | `#0f1217` | `#f4f6f9` | 页面整体画布底色 |
| `--card` / `--header-bg` | `#161b22` | `#ffffff` | 卡片、表格行、顶栏与弹框主体表面 |
| `--popover` | `#1c222b` | `#ffffff` | 下拉菜单、Tooltip、气泡与表头冻结背景 |
| `--secondary` | `#1f252f` | `#eaedf2` | 次级按钮、分段控制器轨道与徽章底色 |
| `--surface-active` | `#232a35` | `#ffffff` | 分段控件激活态凸起表面 |
| `--border` | `#2c3440` | `#dfe4ec` | 结构清晰的 1px 边缘描边 |

### 1.3 墨水层级 (Typography Inks)
| Token | 暗色 (Dark) | 亮色 (Light) | 用途 |
| :--- | :--- | :--- | :--- |
| `--foreground` | `#eef2f6` | `#111827` | 主标题、核心数值与正文 |
| `--muted` | `#b8c2cf` | `#5f6c7b` | 次级说明与辅助图标 |
| `--muted-foreground` | `#9aa6b5` | `#526071` | 表头、基金代码、副标题、人话提示 |

### 1.4 金融语义色 (Financial Status Only)
| 业务状态 | 暗色 (Dark) | 亮色 (Light) | 配套浅底/描边变量 |
| :--- | :--- | :--- | :--- |
| **上涨 / 盈利 / 主力净流入 (`--danger`)** | `#f26d6d` | `#c8323b` | `--up-soft` / `--up-border` |
| **下跌 / 亏损 / 主力净流出 (`--success`)** | `#3ec493` | `#0b7a58` | `--down-soft` / `--down-border` |
| **预警 / 未保存 / 提示 (`--warning`)** | `#e5a93c` | `#b45309` | `--warning-soft` / `--warning-border` |

---

## 2. 排版、字号标准与等宽数字 (Typography Scale)

- **字体栈**: `-apple-system, BlinkMacSystemFont, "Söhne", "Segoe UI", Roboto, "Helvetica Neue", sans-serif`
- **4 档可调根字号**: 支持 `standard`（16px）、`comfortable`（默认推荐：PC 17.5px / 移动 17px）、`large`（18.5px / 18px）、`extra-large`（20px / 19.5px）。
- **Safari 防缩放规范**: 所有可聚焦 `<input>` 在移动端使用 `text-[16PX]`（大写 `PX` 避免 `postcss-pxtorem` 转换），防止 iOS Safari 聚焦时自动放大视口。
- **数字等宽渲染**: 所有金额、涨跌幅、净值、成交额与资金流向均启用 `tabular-nums`，防止实时刷新时数字列水平抖动。

---

## 3. 布局与导航架构 (Layout & Navigation)

1. **居中对称通栏顶栏 (`Navbar`)**:
   - PC 端采用三栏等衡网格 `grid-template-columns: 1fr minmax(0, 440px) 1fr`，左侧品牌区、中间搜索框与右侧功能按钮严格对称。
   - 顶栏仅保留高频全局入口（主题切换、隐私脱敏、刷新控制与个人中心），避免顶部按钮过度拥挤。
2. **常驻左侧导航 (`PcSideNav`)**:
   - 桌面端常驻展示清晰图标 + 中文标签（「持仓」「行情」），无需盲猜悬停触发区域；激活项采用 `--primary-soft` + `--primary-border` + `--portfolio-link`。
3. **首页分段栏 (`FilterBar`)**:
   - 「汇总 / 全部 / 自选 / 自定义分组」统一纳入对齐的分段控制栏，视觉高度、圆角与间距保持一致。
4. **行情洞察页 (`MarketTab`)**:
   - 按「情绪温度计 + 资金走向分析 + 热点板块排行 + 市场指数」自上而下组织；所有专业指标均配 `?` 轻提示气泡（`HelpTip`），提供通俗人话解释与口径说明。

---

## 4. 弹框与交互规范 (Modals & Interactions)

1. **统一通边弹框壳体**:
   - 所有带通边顶栏/底栏分隔线的弹框（`SettingsModal`、`AiConfigModal`、`AllSectorsModal`、`SectorDetailModal`、`TutorialDrawer`、`FundTagsEditDialog`）统一使用：
     `p-0 gap-0 overflow-hidden rounded-2xl border border-border bg-card shadow-2xl`
   - **禁止**在 `p-0` 弹框上叠加旧版未分层 CSS 类 `glass card modal`（其在 `globals.css` 中强制声明 `padding: 16px`，会覆盖 Tailwind v4 的 `p-0` 导致顶底分隔线与滚动条悬空）。
   - 关闭按钮 `×` 统一内嵌于弹框顶栏右侧，与标题垂直居中对齐。
2. **主流无全局页脚设置中心 (`SettingsModal`)**:
   - 桌面端采用左侧通高导航 + 右侧吸顶页签标题栏的双栏布局，彻底移除跨全宽的全局「保存并关闭」页脚。
   - 按页签语义自治持久化：**常规**页签修改即时自动落盘至本地与 SQLite（右上角轻提示「已自动保存」）；**AI 助手**在表单底部独立提供唯一的「测试连接 / 撤销 / 保存配置」；**MCP 接入**与**数据备份**均为页内即时操作。
3. **嵌套弹框关闭隔离**:
   - 当从父弹框（如「全部板块」）打开子弹框（如「板块关联基金」）时，子弹框使用更高层级（`z-[120]`），父弹框通过子弹框打开状态与 250ms 关闭保护窗口拦截 `Escape` 与外部点击透传，确保关闭子弹框后平滑回到父弹框。
4. **克制动效**:
   - 杜绝无意义的弹跳缩放与位移动画，按钮与选项卡统一采用平滑颜色过渡（`transition-colors`）与清晰层级对比。
