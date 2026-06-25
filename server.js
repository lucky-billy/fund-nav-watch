const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { URL } = require("node:url");

const PORT = Number(process.env.PORT || 5178);
const ROOT = __dirname;
const FUND_LIST_URL = "https://fund.eastmoney.com/js/fundcode_search.js";

let fundListCache = null;
let fundListCacheAt = 0;

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(body);
}

function sendText(res, status, text) {
  res.writeHead(status, { "content-type": "text/plain; charset=utf-8" });
  res.end(text);
}

async function fetchText(url, headers = {}) {
  const response = await fetch(url, {
    headers: {
      "user-agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      ...headers,
    },
  });
  if (!response.ok) {
    throw new Error(`remote ${response.status} ${response.statusText}`);
  }
  return response.text();
}

function parseJsonp(text) {
  const start = text.indexOf("(");
  const end = text.lastIndexOf(")");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("unexpected JSONP response");
  }
  return JSON.parse(text.slice(start + 1, end));
}

async function getFundList() {
  const now = Date.now();
  if (fundListCache && now - fundListCacheAt < 24 * 60 * 60 * 1000) {
    return fundListCache;
  }

  const text = await fetchText(`${FUND_LIST_URL}?v=${now}`);
  const match = text.match(/var\s+r\s*=\s*(\[[\s\S]*\]);?/);
  if (!match) throw new Error("fund list parse failed");

  fundListCache = JSON.parse(match[1]).map((item) => ({
    code: item[0],
    short: item[1],
    name: item[2],
    type: item[3],
    pinyin: item[4],
  }));
  fundListCacheAt = now;
  return fundListCache;
}

async function getFundMeta(code) {
  const list = await getFundList();
  return list.find((fund) => fund.code === code) || null;
}

function normalizeHistory(historyJson, days) {
  const rows = historyJson?.Data?.LSJZList || [];
  return rows
    .slice(0, days)
    .map((row) => ({
      date: row.FSRQ,
      unitNav: Number(row.DWJZ),
      accumulatedNav: Number(row.LJJZ),
      changePct: row.JZZZL === "" ? null : Number(row.JZZZL),
      buyStatus: row.SGZT,
      sellStatus: row.SHZT,
    }))
    .reverse();
}

async function fetchHistory(code, days) {
  const size = Math.min(Math.max(days + 20, 40), 760);
  const historyUrl = new URL("https://api.fund.eastmoney.com/f10/lsjz");
  historyUrl.searchParams.set("fundCode", code);
  historyUrl.searchParams.set("pageIndex", "1");
  historyUrl.searchParams.set("pageSize", String(size));
  historyUrl.searchParams.set("startDate", "");
  historyUrl.searchParams.set("endDate", "");

  const text = await fetchText(historyUrl, {
    referer: "https://fundf10.eastmoney.com/",
  });
  const json = JSON.parse(text);
  return {
    totalCount: json.TotalCount || 0,
    history: normalizeHistory(json, days),
  };
}

async function fetchEstimate(code) {
  try {
    const text = await fetchText(
      `https://fundgz.1234567.com.cn/js/${code}.js?rt=${Date.now()}`
    );
    const estimate = parseJsonp(text);
    return {
      code: estimate.fundcode,
      name: estimate.name,
      navDate: estimate.jzrq,
      unitNav: Number(estimate.dwjz),
      estimatedNav: Number(estimate.gsz),
      estimatedPct: Number(estimate.gszzl),
      estimateTime: estimate.gztime,
    };
  } catch {
    return null;
  }
}

async function handleSearch(reqUrl, res) {
  const keyword = (reqUrl.searchParams.get("q") || "").trim().toUpperCase();
  if (!keyword) return sendJson(res, 200, { items: [] });

  const list = await getFundList();
  const items = list
    .filter((fund) => {
      return (
        fund.code.includes(keyword) ||
        fund.name.includes(keyword) ||
        fund.short.includes(keyword) ||
        fund.pinyin.includes(keyword)
      );
    })
    .slice(0, 20);

  sendJson(res, 200, { items });
}

async function handleFund(reqUrl, res) {
  const code = (reqUrl.searchParams.get("code") || "").trim();
  const days = Math.min(Math.max(Number(reqUrl.searchParams.get("days") || 90), 7), 720);
  if (!/^\d{6}$/.test(code)) {
    return sendJson(res, 400, { error: "请输入 6 位基金代码" });
  }

  const [historyResult, estimate, meta] = await Promise.all([
    fetchHistory(code, days),
    fetchEstimate(code),
    getFundMeta(code).catch(() => null),
  ]);

  sendJson(res, 200, {
    code,
    name: estimate?.name || meta?.name || null,
    totalCount: historyResult.totalCount || historyResult.history.length,
    history: historyResult.history,
    estimate,
    source: "东方财富/天天基金公开数据",
  });
}

async function handleWatchlist(reqUrl, res) {
  const codes = (reqUrl.searchParams.get("codes") || "")
    .split(",")
    .map((code) => code.trim())
    .filter((code, index, arr) => /^\d{6}$/.test(code) && arr.indexOf(code) === index)
    .slice(0, 30);

  if (!codes.length) return sendJson(res, 200, { items: [] });

  const items = await Promise.all(
    codes.map(async (code) => {
      try {
        const [historyResult, estimate, meta] = await Promise.all([
          fetchHistory(code, 1),
          fetchEstimate(code),
          getFundMeta(code).catch(() => null),
        ]);
        const last = historyResult.history.at(-1) || null;
        return {
          code,
          name: estimate?.name || meta?.name || code,
          lastNav: last?.unitNav ?? estimate?.unitNav ?? null,
          lastDate: last?.date || estimate?.navDate || null,
          changePct: last?.changePct ?? null,
          estimatedNav: estimate?.estimatedNav ?? null,
          estimatedPct: estimate?.estimatedPct ?? null,
          estimateTime: estimate?.estimateTime || null,
        };
      } catch (error) {
        return { code, name: code, error: error.message || "读取失败" };
      }
    })
  );

  sendJson(res, 200, { items });
}

async function serveStatic(reqUrl, res) {
  const filePath = reqUrl.pathname === "/" ? "/index.html" : reqUrl.pathname;
  const safePath = path.normalize(filePath).replace(/^(\.\.[/\\])+/, "");
  const fullPath = path.join(ROOT, safePath);
  if (!fullPath.startsWith(ROOT)) return sendText(res, 403, "Forbidden");

  try {
    const body = await fs.readFile(fullPath);
    const ext = path.extname(fullPath).toLowerCase();
    const type =
      ext === ".html"
        ? "text/html; charset=utf-8"
        : ext === ".css"
          ? "text/css; charset=utf-8"
          : ext === ".js"
            ? "application/javascript; charset=utf-8"
            : "application/octet-stream";
    res.writeHead(200, { "content-type": type });
    res.end(body);
  } catch {
    sendText(res, 404, "Not found");
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url, `http://${req.headers.host}`);
    if (reqUrl.pathname === "/api/search") return handleSearch(reqUrl, res);
    if (reqUrl.pathname === "/api/fund") return handleFund(reqUrl, res);
    if (reqUrl.pathname === "/api/watchlist") return handleWatchlist(reqUrl, res);
    return serveStatic(reqUrl, res);
  } catch (error) {
    sendJson(res, 500, { error: error.message || "服务器开小差了" });
  }
});

server.listen(PORT, () => {
  console.log(`基金净值观察已启动：http://localhost:${PORT}`);
});
