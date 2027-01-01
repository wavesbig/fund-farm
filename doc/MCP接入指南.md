# 养基场（FundFarm）MCP 接入指南

本文档说明如何在 **macOS / Windows / Linux** 下将养基场接入 **Muse、Cursor、Claude Desktop、Cherry Studio** 等 MCP 客户端，并配置 API Key 与最小权限控制。

---

## 一、快速上手（推荐：系统内生成 API Key）

1. 登录养基场 Web 界面，打开 **偏好与设置 → MCP 接入**。
2. 在「生成新的 MCP API Key」表单中：
   - 填写备注名称（如 `Muse 监控`）。
   - 选择 **有效期**（支持永久 / 7 天 / 30 天 / 90 天 / 1 年）。
   - 选择 **可见分组范围**（默认全部分组，也可限定仅访问某个自选/自定义分组）。
   - 勾选 **访问权限**（建议遵循最小权限原则，按需授权）。
3. 点击 **生成 API Key**，立即复制保存明文密钥（格式 `ff_mcp_...`，**仅展示这一次**，数据库仅存储 SHA-256 摘要）。
4. 在下方「客户端接入引导」切换对应客户端，一键复制已填好端点与密钥的配置 JSON。
5. 点击面板顶部 **测试连通** 按钮确认服务响应正常。

> 备用方式：也可在 `.env.local` 或 `docker-compose.prod.yml` 中配置环境变量 `MCP_API_KEY`，该密钥拥有全部只读权限，适合运维或自动化脚本使用。

---

## 二、权限模型与安全说明

所有 MCP 接口均为 **只读（readOnlyHint: true）**，不会修改你的持仓、交易或设置。

### 1. 权限范围（Scopes）

| 权限标识 | 名称 | 可访问工具 / 资源 |
| :--- | :--- | :--- |
| `portfolio:read` | 持仓与资产总览 | `get_daily_brief`、`get_portfolio_summary`、`list_funds`、`get_groups_and_dca`、`get_fund_detail`（含持仓）、资源 `portfolio/summary`、`funds/list`、`daily/brief`、提示词 `daily_fund_report` |
| `earnings:read` | 收益历史与交易流水 | `get_earnings_history`、`get_transactions`、提示词 `fund_position_review`（需同时具备 `portfolio:read`） |
| `market:read` | 大盘行情与基金搜索 | `get_market_indices`、`get_market_sentiment`、`get_capital_flows`、`get_hot_sectors`、`search_funds`、`get_fund_detail`（仅公开行情与走势，自动隐藏个人持仓与流水） |

### 2. 分组白名单（`allowedGroups`）

- 默认不限制（可查询 `all` 全局、`fav` 自选及所有自定义分组）。
- 若限定为某个分组（如 `fav` 或自定义分组 ID），则该 Key 访问其他分组或全局账本时会被服务端拒绝。

### 3. 安全机制

- **密钥哈希存储**：系统内生成的 Key 存储在 SQLite 独立表 `mcp_api_keys`（**不进入** `kv_store`、`localStorage`、`/api/sync` 或导出备份 JSON），且只保存 SHA-256 摘要。
- **权限隔离**：MCP API Key 只能调用 `/api/mcp` 只读监控端点，**无法**调用 `/api/mcp/keys` 管理接口（仅限已登录的 Web 会话）。
- **随时吊销**：在设置面板可一键禁用或永久删除任意 API Key，立即生效。

---

## 三、客户端配置（macOS / Windows / Linux）

### 1. Muse（Streamable HTTP，推荐）

- **macOS / Linux 配置文件路径**：`~/.config/muse/settings.json`

```json
{
  "mcpServers": {
    "fund-farm": {
      "type": "streamable-http",
      "url": "https://你的域名/api/mcp",
      "headers": {
        "Authorization": "Bearer ff_mcp_你的密钥"
      }
    }
  }
}
```

> 提示：云端运行的 Muse 无法访问 `http://localhost:3000`，请务必通过反向代理（如 Nginx / Caddy / Cloudflare Tunnel）提供 **公网 HTTPS 地址**。

### 2. Cursor

- **macOS / Linux**：`~/.cursor/mcp.json`
- **Windows**：`%USERPROFILE%\.cursor\mcp.json`

```json
{
  "mcpServers": {
    "fund-farm": {
      "url": "https://你的域名/api/mcp",
      "headers": {
        "Authorization": "Bearer ff_mcp_你的密钥"
      }
    }
  }
}
```

### 3. Claude Desktop（stdio 桥接）

- **macOS**：`~/Library/Application Support/Claude/claude_desktop_config.json`
- **Windows**：`%APPDATA%\Claude\claude_desktop_config.json`

使用项目内置的零依赖桥接脚本 [`scripts/mcp-stdio.mjs`](../scripts/mcp-stdio.mjs)（需本机安装 Node.js >= 20）：

```json
{
  "mcpServers": {
    "fund-farm": {
      "command": "node",
      "args": ["/你的路径/fund-farm/scripts/mcp-stdio.mjs"],
      "env": {
        "FUND_FARM_URL": "https://你的域名",
        "FUND_FARM_MCP_TOKEN": "ff_mcp_你的密钥"
      }
    }
  }
}
```

### 4. Cherry Studio / 其他通用 MCP 客户端

- 传输类型：**Streamable HTTP**
- URL：`https://你的域名/api/mcp`
- 请求头：`Authorization: Bearer ff_mcp_你的密钥`（或 `X-API-Key: ff_mcp_你的密钥`）

---

## 四、已暴露的工具、资源与提示词

### 工具（Tools）

| 工具名 | 说明 |
| :--- | :--- |
| `get_daily_brief` | 一键养基日报：市场时段、核心大盘指数、市场情绪与热点板块Top5、组合盈亏（拆分正式净值与估值）、净值更新进度、领涨领跌、异动提醒 |
| `get_portfolio_summary` | 总持仓市值、总成本、累计收益、今日盈亏、前 3 大集中度、Top5 持仓与 YTD 收益率 |
| `list_funds` | 基金列表与持仓明细（含 `navStatus`、`effectiveChangePercent`、`estimateError`、`consecutiveDays`、`drawdownFrom1YHigh`、`priceVsCostPercent`） |
| `get_fund_detail` | 单只基金详情、阶段涨跌（近 1 周/1 月/3 月/6 月/1 年）、历史净值、定投与近期交易 |
| `get_market_indices` | A 股、港股、美股及亚太/欧洲主要大盘指数实时行情 |
| `get_market_sentiment` | A 股市场情绪温度计（0-100 评分）、全市场涨跌广度、涨跌停/封板率、最高连板高度、两市成交额与风格强弱 |
| `get_capital_flows` | 两市五档资金流向结构、近 N 日主力趋势与连流入天数、南北向资金及行业主力攻防 Top5 |
| `get_hot_sectors` | 多周期（今日/5日/10日）一级/细分行业与概念热点板块排行（过滤噪音概念，附持仓共振统计） |
| `get_earnings_history` | 每日收益历史与区间统计（总收益、盈利/亏损天数、胜率、最佳/最差单日） |
| `get_groups_and_dca` | 分组列表与持仓汇总、自选、待处理交易与定投计划 |
| `search_funds` | 按代码、名称或拼音搜索公募基金 |
| `get_transactions` | 买卖交易流水查询（支持按基金、分组、方向筛选） |

### 资源（Resources）

- `fundfarm://daily/brief` — 一键养基日报快照（JSON）
- `fundfarm://portfolio/summary` — 全局资产总览（JSON）
- `fundfarm://funds/list` — 基金列表与持仓快照（JSON）

### 提示词（Prompts）

- `daily_fund_report` — 生成结构化中文今日养基日报
- `fund_position_review` — 持仓结构、回撤与收益胜率复盘

---

## 五、命令行调试与常见问题

### 1. macOS / Linux 终端验证连通性

```bash
# 查看当前 Key 可用的工具列表（已按权限过滤）
curl -X POST "https://你的域名/api/mcp" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer ff_mcp_你的密钥" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'

# 调用一键养基日报
curl -X POST "https://你的域名/api/mcp" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer ff_mcp_你的密钥" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"get_daily_brief","arguments":{}}}'
```

### 2. 常见排查

- **返回 `401 Unauthorized`**：检查请求头是否带了 `Authorization: Bearer ...` 或 `X-API-Key`，并确认该 Key 未被禁用、未过期或未删除。
- **提示「权限不足」**：在「偏好与设置 → MCP 接入」中检查该 Key 勾选的权限范围与可见分组限制。
- **`GET /api/mcp` 带 `Accept: text/event-stream` 返回 `405`**：属于正常现象，本服务为无状态 Streamable HTTP 实现，按 MCP 规范返回 `405`。
- **云端 Muse 连不上**：确认填写的是公网 HTTPS 域名，且反向代理允许 `POST /api/mcp` 透传 `Authorization` 请求头。
