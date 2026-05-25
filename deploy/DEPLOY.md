# Production Deployment

推荐顺序：

1. 已有 VPS：用 Docker Compose，最省心。
2. 不想装 Docker：用 systemd。
3. 已经在用 Node/PM2：用 PM2。

## 部署前准备

在服务器项目目录创建 `.env`：

```bash
cp .env.example .env
```

至少填：

```env
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
BSC_RPC_URL=
X_BEARER_TOKEN=
SMART_MONEY_WALLETS=
```

然后检查：

```bash
npm run preflight
```

## Docker Compose

```bash
docker compose up -d --build
docker compose logs -f
```

查看状态：

```bash
docker compose ps
```

更新代码后：

```bash
docker compose up -d --build
```

## systemd

假设项目放在 `/opt/bsc-meme-alert-bot`，运行用户是 `bscbot`：

```bash
sudo useradd --system --home /opt/bsc-meme-alert-bot --shell /usr/sbin/nologin bscbot
sudo mkdir -p /opt/bsc-meme-alert-bot
sudo chown -R bscbot:bscbot /opt/bsc-meme-alert-bot
```

把项目文件和 `.env` 放进 `/opt/bsc-meme-alert-bot` 后：

```bash
sudo cp deploy/systemd/bsc-meme-alert-bot.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now bsc-meme-alert-bot
sudo journalctl -u bsc-meme-alert-bot -f
```

## PM2

```bash
pm2 start ecosystem.config.cjs
pm2 save
pm2 logs bsc-meme-alert-bot
```

## Railway

Railway 推荐从 GitHub 仓库部署：

1. 把本项目推到一个 GitHub 仓库。
2. Railway 新建项目，选择 `Deploy from GitHub repo`。
3. 选择这个仓库，Railway 会按 `railway.json` 使用 `Dockerfile` 构建。
4. 在 Railway 服务的 `Variables` 里填 `.env.example` 中的生产变量。
5. 可选但推荐：在 Railway 给服务添加 Volume，挂载路径设为 `/app/.data`，这样重启后不会丢状态。

必填变量：

```env
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
BSC_RPC_URL=
X_BEARER_TOKEN=
SMART_MONEY_WALLETS=
```

Railway 不需要对外暴露端口，因为这是后台 Worker，不是 Web 服务。

## 上线验收

启动后 Telegram 应该收到一条 `BSC Meme Alert Bot started` 消息。

如果没有收到，先看：

```bash
npm run doctor
```

再看运行日志：

```bash
docker compose logs -f
# 或
sudo journalctl -u bsc-meme-alert-bot -f
# 或
pm2 logs bsc-meme-alert-bot
```
