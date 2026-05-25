# BSC Meme Telegram Alert Bot

一个零依赖 Node.js 监控服务，用来把三类信号第一时间推送到 Telegram：

- BSC PancakeSwap V2 新交易对，筛出 WBNB/USDT/USDC/BUSD/FDUSD 计价的新 meme 候选币。
- CZ 和何一的 X/Twitter 新推文，默认账号是 `@cz_binance` 和 `@heyibinance`。
- 配置的聪明钱钱包在新池早期收到候选币的 ERC20 `Transfer` 事件。

## 快速开始

```bash
cp .env.example .env
npm run check
npm start
```

必须配置：

- `TELEGRAM_BOT_TOKEN`：在 Telegram 通过 `@BotFather` 创建。
- `TELEGRAM_CHAT_ID`：要接收推送的个人、群或频道 ID。
- `BSC_RPC_URL`：建议使用支持 BSC `eth_getLogs` 的付费或专用 RPC。
- `X_BEARER_TOKEN`：X API v2 Bearer Token。
- `SMART_MONEY_WALLETS`：你要监控的聪明钱钱包地址列表。

## 监控逻辑

1. 轮询 BSC 最新区块，读取配置的 DEX Factory `PairCreated` 日志。
2. 如果新池里有配置的基础资产，另一边 token 会进入候选池。
3. 对候选 token 读取 `name`、`symbol`、`decimals`、`totalSupply` 和池子 `getReserves`。
4. 轮询候选 token 的 `Transfer` 日志，发现转入聪明钱地址时发送早期进入告警。
5. 轮询 CZ/何一的 X 用户时间线，命中 meme 关键词、合约地址、cashtag 或候选币符号时发送推文告警。

## 重要配置

```env
SMART_MONEY_WALLETS=0xabc...,0xdef...
MIN_BASE_LIQUIDITY=1
REQUIRE_MEME_KEYWORD=false
CANDIDATE_TTL_MINUTES=360
SMART_MONEY_EARLY_WINDOW_MINUTES=90
```

- `MIN_BASE_LIQUIDITY`：新池基础币最小储备，单位按基础币显示，比如 WBNB。
- `REQUIRE_MEME_KEYWORD=true`：只有 name/symbol 命中 `MEME_KEYWORDS` 才进入候选池。
- `CANDIDATE_TTL_MINUTES`：候选 token 被继续追踪的时间。
- `SMART_MONEY_EARLY_WINDOW_MINUTES`：只把新池创建后这一段时间内的聪明钱买入视为早期进入。

## Telegram Chat ID 获取

1. 给你的 bot 发一条 `/start`。
2. 浏览器打开：

```text
https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/getUpdates
```

3. 找到 `message.chat.id`，填到 `.env` 的 `TELEGRAM_CHAT_ID`。

## 部署建议

生产环境建议用 `systemd`、`pm2` 或 Docker 常驻运行。状态会写入 `STATE_FILE`，默认是 `.data/state.json`，避免重启后重复报警。

BNB Chain 官方文档说明公共 Mainnet RPC 上 `eth_getLogs` 可能不可用或不适合高频拉取，实际使用要换成支持日志的 RPC，并尽量把 `BSC_MAX_BLOCK_SPAN` 控制小一点。

## 风险提示

这个 bot 只做链上和社媒信号提醒，不做交易执行，也不会判断合约是否安全。meme 新池存在假盘、貔貅盘、黑名单、可增发、抽税、撤池等风险，请把推送当成信息流，而不是买入建议。
