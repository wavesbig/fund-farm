<p align="center">
  <a href="https://github.com/wavesbig/fund-farm">
    <img src="./public/logo.jpg" alt="养基场 Logo" width="128" height="128" style="border-radius: 28px; box-shadow: 0 12px 32px rgba(0,0,0,0.12);" />
  </a>
</p>

<h1 align="center">养基场 (FundFarm)</h1>

<p align="center">
  <strong>克制、专业、高颜值的全栈个人基金估值追踪、行情洞察与智能资产管理面板</strong>
</p>

<p align="center">
  <a href="https://github.com/wavesbig/fund-farm/releases"><img src="https://img.shields.io/github/v/release/wavesbig/fund-farm?color=blue&label=Release" alt="Release" /></a>
  <a href="https://github.com/wavesbig/fund-farm/pkgs/container/fund-farm"><img src="https://img.shields.io/badge/GHCR-Docker%20Image-2496ed?logo=docker&logoColor=white" alt="Docker Image" /></a>
  <img src="https://img.shields.io/badge/Next.js-16.4-black?logo=next.js" alt="Next.js" />
  <img src="https://img.shields.io/badge/Node.js-%3E%3D22.0-339933?logo=node.js&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/TypeScript-Strict-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/UI-shadcn%2Fui-000000?logo=shadcnui&logoColor=white" alt="shadcn/ui" />
  <a href="https://linux.do/"><img src="https://img.shields.io/badge/LINUX%20DO-Community-blue?logo=linux&logoColor=white" alt="LINUX DO" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-green.svg" alt="License" /></a>
</p>

---

## 📖 项目简介

**养基场 (FundFarm)** 是一款专为基民打造的自托管基金估值与行情洞察看板。基于 **Next.js 16 (App Router)**、**Node 22 原生 SQLite** 与 **Tailwind CSS v4 + shadcn/ui** 全栈打造，采用中性炭黑 / 洁净浅灰克制金融语义色板与等宽数字排版。

摆脱臃肿与广告，直连金融行情数据源，提供秒级盘中估值、重仓股穿透、**A 股市场情绪温度计、五档资金走向分析、多周期热点板块与持仓共振**、AI 截图识别与盘面简评、只读 MCP 接入，以及私密防窥锁屏保护。

---

## 📸 界面预览

### PC 桌面端 · 资产全景与持仓看板
> 全新居中对称顶栏与常驻左侧导航，克制金融语义色板与清晰高亮层次；支持卡片 / 表格视图切换、隐私金额一键脱敏与实时估值盈亏洞察。

<p align="center">
  <img src="./doc/pc-demo-01.png" alt="PC 端主界面" width="96%" style="border-radius: 12px; box-shadow: 0 8px 30px rgba(0,0,0,0.12);" />
</p>

---

### 行情洞察中心 · 市场情绪、资金走向与热点板块
> 一屏洞察 A 股情绪温度计（0-100）、主力/超大单/散户五档资金博弈、南北向资金与行业攻防榜、多周期热点板块及持仓共振；全指标配备通俗人话解释，点击板块可穿透查看场外基金与场内 ETF 实时估值并一键加自选，支持 AI 盘面简评。

<p align="center">
  <img src="./doc/pc-demo-market.png" alt="行情洞察中心：市场情绪、资金走向与热点板块" width="96%" style="border-radius: 12px; box-shadow: 0 8px 30px rgba(0,0,0,0.12);" />
</p>

---

### 偏好与设置 · 主流双栏即时保存配置中心
> 去除繁琐全局页脚，常规偏好修改即时自动落盘至 SQLite；内置独立的 AI 大模型配置、MCP 只读密钥管理与 JSON 备份恢复面板。

<p align="center">
  <img src="./doc/pc-demo-02.png" alt="PC 端偏好与设置中心" width="96%" style="border-radius: 12px; box-shadow: 0 8px 30px rgba(0,0,0,0.12);" />
</p>

---

### 移动端适配 · 流式触控体验
> 针对 iPhone 与主流手机端视口深度打磨，支持底部抽屉、手势操作与弹性字号，打造媲美原生 App 的流畅体验。

<p align="center">
  <img src="./doc/mobile-demo-01.png" alt="移动端自适应界面" width="380" style="border-radius: 16px; box-shadow: 0 8px 30px rgba(0,0,0,0.12);" />
</p>

---

## ✨ 核心特性

- ⚡ **实时盘中估值**：输入 6 位基金代码，实时跟踪单位净值、盘中估算净值、估算涨跌幅及分时走势图。
- 🌡️ **市场情绪温度计**：聚合沪深涨跌广度、涨停/跌停与封板率、全市场成交额与大中小盘风格强弱，量化 0-100 情绪温度与人话解读。
- 💰 **资金走向分析**：穿透沪深五档主力（超大单/大单）与中单/小单博弈结构、近 5 日/10 日主力净流入占比趋势、南北向资金动态及行业主力攻防 Top 榜。
- 🔥 **多周期热点板块与基金联动**：支持今日 / 近 5 日 / 近 10 日多周期行业与概念热点排行（自动过滤噪音标签、支持东财限流自动回退新浪财经），标注持仓共振并穿透查看关联场外基金 / 场内 ETF 实时估值。
- 🔍 **重仓股穿透追踪**：自动获取前 10 大重仓股票持仓占比，毫秒级追踪重仓股盘中最新行情。
- 💾 **Node 22 原生 SQLite 持久化**：采用 Node 22 内置 `node:sqlite`（`./data/fund.db`）结合前端 `localStorage` 双轨同步架构，数据毫秒级自动落盘，多端无缝协同。
- 🤖 **AI 持仓识别与盘面简评**：支持本地 Tesseract.js 离线 OCR，同时原生兼容 DeepSeek / 硅基流动 / 通义千问 / OpenAI / 本地 Ollama，支持持仓截图一键导入与行情页 AI 盘面简评。
- 🔌 **只读 MCP 监控接入**：内置 `/api/mcp` Streamable HTTP 服务与系统内 API Key 权限管理，可直接接入 Muse、Cursor、Claude 等 AI 客户端获取养基日报与行情洞察。
- 🔒 **隐私访问与防窥锁屏**：支持设定独立访问密码、首页金额一键脱敏与自动/手动锁屏，未授权请求全链路 401 拦截。
- 📊 **收益日历与复盘明细**：精确记录持有份额与持仓成本，提供按日/周/月/年的收益日历、累计买卖交易流水与定投计划管理。
- 🎨 **克制金融设计系统**：基于 Tailwind CSS v4 与 shadcn/ui 全量打磨，统一暗/亮双色金融语义令牌（WCAG AA/AAA 对比度）、常驻左侧导航与双栏自动保存设置中心。

---

## 🐳 Docker 生产部署

### 方式一：直接拉取 GHCR 镜像（强烈推荐，无需源码编译）

官方镜像已发布至 GitHub Container Registry（GHCR），支持 `linux/amd64` 与 `linux/arm64` 双架构（每次发版自动通过 GitHub Actions 构建推送）：

```bash
# 1. 创建工作目录
mkdir fund-farm && cd fund-farm

# 2. 下载开箱即用的生产 compose 配置文件
curl -O https://raw.githubusercontent.com/wavesbig/fund-farm/main/docker-compose.prod.yml

# 3. 启动容器服务
docker compose -f docker-compose.prod.yml up -d
```

启动完成后，直接在浏览器中打开 **`http://localhost:3000`** 即可开始使用！数据将自动持久化保存在当前目录下的 `./data` 文件夹内。

---

### 方式二：克隆源码构建部署

如果您希望自定义代码或在本地自行编译：

```bash
# 1. 克隆本仓库
git clone https://github.com/wavesbig/fund-farm.git
cd fund-farm

# 2. 启动构建并运行容器
docker compose up -d --build
```

---

## ⚙️ 环境变量与配置说明

所有配置均提供友好的默认值（可选）。您可以通过在根目录下创建 `.env.local` 传入环境变量，亦可直接在网页端的**偏好与设置**中随时可视化修改：

| 环境变量 | 类型 | 默认值 | 说明 |
| :--- | :---: | :---: | :--- |
| `APP_USERNAME` | 可选 | `admin` | 默认管理员账号名（Docker 部署时若配合 `APP_PASSWORD` 可直接跳过首次引导设置） |
| `APP_PASSWORD` | 可选 | 无 | 强制设定的访问密码（可在 Docker 部署或未设置密码时作为初始管理员密码） |
| `MCP_API_KEY` | 可选 | 无 | MCP 只读监控接口（`/api/mcp`）专用鉴权密钥（未设置时仍可使用系统内生成的密钥或登录 Session Token） |
| `OPENAI_API_KEY` | 可选 | 无 | 大模型 API Key（用于持仓截图智能识别与行情页 AI 盘面简评） |
| `OPENAI_BASE_URL` | 可选 | `https://api.deepseek.com/v1` | 兼容服务商 Base URL（支持 DeepSeek / 硅基流动 / 通义千问 / OpenAI / Ollama 等） |
| `OPENAI_MODEL` | 可选 | `deepseek-chat` | 调用的 LLM 模型标识名称 |
| `NEXT_PUBLIC_GITHUB_LATEST_RELEASE_URL` | 可选 | 官方 Release URL | 用于面板内自动检查 GitHub 最新版本的接口 |

---

## 🤖 MCP 监控接入（Muse / AI 客户端）

养基场内置 **MCP Streamable HTTP** 只读监控服务，端点为 **`/api/mcp`**（零额外依赖，Docker 部署开箱即用）。
完整配置（含 **macOS / Windows** 客户端路径、系统内 API Key 生成、最小权限控制与排查步骤）见 **[`doc/MCP接入指南.md`](./doc/MCP接入指南.md)**。

### 1. 配置鉴权密钥

推荐直接在网页端 **「偏好与设置 → MCP 接入」** 中生成可随时吊销、支持权限与分组控制的 API Key（仅保存 SHA-256 摘要，明文仅展示一次）。

也可在 `.env.local` 或 `docker-compose.yml` 中配置环境变量 `MCP_API_KEY`（拥有全部只读权限）：

```env
MCP_API_KEY=your_mcp_api_key_here
```

客户端通过 `Authorization: Bearer <MCP_API_KEY>` 或 `X-API-Key: <MCP_API_KEY>` 请求 `/api/mcp`（未配置时也可回退使用登录后的 Session Token）。

### 2. 在 Muse 中接入（Streamable HTTP）

```json
{
  "mcpServers": {
    "fund-farm": {
      "type": "streamable-http",
      "url": "https://your-fund-farm-domain/api/mcp",
      "headers": {
        "Authorization": "Bearer your_mcp_api_key_here"
      }
    }
  }
}
```

### 3. 本地 stdio 桥接模式（可选）

若客户端仅支持 stdio，可使用内置零依赖桥接脚本 [`scripts/mcp-stdio.mjs`](./scripts/mcp-stdio.mjs)：

```json
{
  "mcpServers": {
    "fund-farm": {
      "command": "node",
      "args": ["/path/to/fund-farm/scripts/mcp-stdio.mjs"],
      "env": {
        "FUND_FARM_URL": "http://127.0.0.1:3000",
        "FUND_FARM_MCP_TOKEN": "your_mcp_api_key_here"
      }
    }
  }
}
```

### 已提供的只读工具

| 工具名 | 说明 |
| :--- | :--- |
| `get_daily_brief` | 一键养基日报：市场时段、核心大盘指数、市场情绪与热点板块、总盈亏、净值更新进度、异动提醒与持仓快照 |
| `get_portfolio_summary` | 获取总持仓市值、总成本、累计收益、今日盈亏（拆分已确认净值与估值）、集中度与 Top5 持仓 |
| `list_funds` | 查询基金列表、实时估值/正式净值状态、估值误差、连涨跌天数、距1年高点回撤与持仓明细 |
| `get_fund_detail` | 查询单只基金详情、阶段涨跌（近1周/1月/3月/6月/1年）、历史净值、定投及交易流水 |
| `get_market_indices` | 实时获取 A 股、港股、美股及亚太/欧洲主要大盘指数行情 |
| `get_market_sentiment` | 实时获取 A 股情绪温度计（0-100）、涨跌广度、涨跌停与封板率、成交额及风格强弱 |
| `get_capital_flows` | 实时获取主力/超大单/小单五档资金流向、近 N 日资金趋势、南北向资金与行业主力攻防榜 |
| `get_hot_sectors` | 查询多周期（今日/5日/10日）热点行业与概念板块排行（自动过滤噪音标签并标注持仓共振） |
| `get_earnings_history` | 查询每日收益历史与区间统计（总收益、胜率、最佳/最差单日） |
| `get_groups_and_dca` | 查询分组概况、自选列表、待处理交易与定投计划 |
| `search_funds` | 按代码、名称或拼音搜索公募基金 |
| `get_transactions` | 查询买卖交易流水（支持按基金、分组、方向筛选） |

---

## 💻 本地开发

### 环境要求
- **Node.js**：`>= 22.0.0`（需支持内置 `node:sqlite`）
- **npm**：`>= 10.0.0`

### 启动步骤

```bash
# 1. 安装项目依赖
npm install

# 2. 复制环境变量示例文件（可选）
cp env.example .env.local

# 3. 启动 Next.js 极速热重载开发服务器
npm run dev
```

在浏览器打开 `http://localhost:3000` 即可开始开发调试。

### 常用命令

```bash
npm run dev           # 启动本地开发服务
npm run build         # 构建 Next.js 生产产物
npm run start         # 启动 Next.js 生产服务器
npm run type-check    # 执行 TypeScript 静态类型检查
npm run lint          # 执行 ESLint 代码规范检查
npm run release minor # 一键自动化发版（升版本、同步日志、生产构建、推 Tag 触发 GHCR 多架构镜像发布与 GitHub Release）
```

---

## 📝 免责声明

本项目所有基金与股票金融行情数据均来源于天天基金、东方财富、腾讯财经、新浪财经等公开 API 接口，仅供个人技术研究、数据分析与个人理财学习参考，不构成任何投资建议或交易凭据。

---

## 🙏 致谢 (Acknowledgements)

- 感谢开源项目 [real-time-fund](https://github.com/hzm0321/real-time-fund) 与原作者 [hzm0321](https://github.com/hzm0321) 的早期原型启发。
- 感谢 [shadcn/ui](https://ui.shadcn.com/) 提供的现代化设计系统与优质组件库。
- 感谢 [LINUX DO](https://linux.do/) 社区提供开放、友善的技术交流平台。

---

## 📄 开源协议 (License)

本项目采用 **[GNU Affero General Public License v3.0](https://www.gnu.org/licenses/agpl-3.0.html)**（AGPL-3.0）开源协议。
完整协议内容参见仓库根目录下的 [LICENSE](./LICENSE) 文件。
