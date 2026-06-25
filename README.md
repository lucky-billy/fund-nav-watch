# 基金净值观察

一个 Node 网页，用来查看基金历史确认净值、盘中估算净值和区间波动。

## 在线访问

部署到 Render 后可访问：

```text
https://fund-nav-watch.onrender.com
```

推送到 `main` 分支后，GitHub Actions 会自动检查项目。仓库中包含 `Dockerfile` 和 `render.yaml`，可以在 Render 中从 GitHub 仓库创建 Web Service 并自动部署。

## 运行

```powershell
cd D:\Qt\AI\website\基金净值观察
node server.js
```

然后打开：

```text
http://localhost:5178
```

## 检查

```powershell
npm run check
```

说明：盘中估算净值不是基金公司最终披露净值，只适合观察当日大致波动；确认净值通常在交易日晚间更新。
