const keyword = document.querySelector("#keyword");
const days = document.querySelector("#days");
const loadBtn = document.querySelector("#loadBtn");
const favoriteBtn = document.querySelector("#favoriteBtn");
const refreshWatchBtn = document.querySelector("#refreshWatchBtn");
const suggestions = document.querySelector("#suggestions");
const statusEl = document.querySelector("#status");
const chart = document.querySelector("#chart");
const historyBody = document.querySelector("#historyBody");
const watchList = document.querySelector("#watchList");

const fields = {
  fundName: document.querySelector("#fundName"),
  fundCode: document.querySelector("#fundCode"),
  lastNav: document.querySelector("#lastNav"),
  lastDate: document.querySelector("#lastDate"),
  estimateNav: document.querySelector("#estimateNav"),
  estimateTime: document.querySelector("#estimateTime"),
  rangeChange: document.querySelector("#rangeChange"),
  rangeInfo: document.querySelector("#rangeInfo"),
  chartNote: document.querySelector("#chartNote"),
};

const FAVORITE_KEY = "fund-nav-watchlist";

let selectedCode = "001186";
let searchTimer = 0;
let currentFund = null;
let favorites = loadFavorites();

function loadFavorites() {
  try {
    const parsed = JSON.parse(localStorage.getItem(FAVORITE_KEY) || "[]");
    return Array.isArray(parsed)
      ? parsed.filter((item) => /^\d{6}$/.test(item.code)).slice(0, 30)
      : [];
  } catch {
    return [];
  }
}

function saveFavorites() {
  localStorage.setItem(FAVORITE_KEY, JSON.stringify(favorites));
}

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.style.color = isError ? "#ba2f1f" : "";
}

function pctClass(value) {
  if (Number(value) > 0) return "up";
  if (Number(value) < 0) return "down";
  return "";
}

function fmtPct(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "-";
  const num = Number(value);
  return `${num > 0 ? "+" : ""}${num.toFixed(2)}%`;
}

function fmtNum(value, digits = 4) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "-";
  return Number(value).toFixed(digits);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function isFavorite(code) {
  return favorites.some((item) => item.code === code);
}

function updateFavoriteButton() {
  favoriteBtn.disabled = !/^\d{6}$/.test(selectedCode);
  favoriteBtn.textContent = isFavorite(selectedCode) ? "已收藏" : "收藏";
  favoriteBtn.classList.toggle("active", isFavorite(selectedCode));
}

async function searchFunds(term) {
  const res = await fetch(`/api/search?q=${encodeURIComponent(term)}`);
  if (!res.ok) throw new Error("搜索失败");
  return res.json();
}

function renderSuggestions(items) {
  if (!items.length) {
    suggestions.hidden = true;
    suggestions.innerHTML = "";
    return;
  }

  suggestions.innerHTML = items
    .map(
      (item) => `
        <button type="button" data-code="${item.code}" data-name="${escapeHtml(item.name)}">
          <strong>${item.code}</strong>
          <span>${escapeHtml(item.name)}</span>
          <em>${escapeHtml(item.type)}</em>
        </button>
      `
    )
    .join("");
  suggestions.hidden = false;
}

function drawChart(history, estimate) {
  chart.innerHTML = "";
  if (!history.length) {
    chart.innerHTML = `<text x="480" y="190" text-anchor="middle" class="chartText">暂无可用净值数据</text>`;
    return;
  }

  const width = 960;
  const height = 380;
  const pad = { left: 58, right: 36, top: 26, bottom: 46 };
  const values = history.map((row) => row.unitNav).filter(Number.isFinite);
  if (estimate?.estimatedNav) values.push(estimate.estimatedNav);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || max * 0.02 || 1;
  const yMin = min - span * 0.12;
  const yMax = max + span * 0.12;
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const x = (i) =>
    pad.left + (history.length === 1 ? innerW : (i / (history.length - 1)) * innerW);
  const y = (value) => pad.top + ((yMax - value) / (yMax - yMin)) * innerH;
  const points = history.map((row, i) => [x(i), y(row.unitNav)]);
  const line = points.map((p) => p.join(",")).join(" ");
  const area = `${pad.left},${pad.top + innerH} ${line} ${pad.left + innerW},${pad.top + innerH}`;
  const ticks = Array.from({ length: 5 }, (_, i) => yMin + (i / 4) * (yMax - yMin));

  const grid = ticks
    .map((tick) => {
      const yy = y(tick);
      return `
        <line x1="${pad.left}" y1="${yy}" x2="${pad.left + innerW}" y2="${yy}" class="grid"></line>
        <text x="${pad.left - 10}" y="${yy + 4}" text-anchor="end" class="chartText">${tick.toFixed(3)}</text>
      `;
    })
    .join("");

  const first = history[0];
  const last = history[history.length - 1];
  const estimateX = pad.left + innerW;
  const estimateDot = estimate?.estimatedNav
    ? `<circle cx="${estimateX}" cy="${y(estimate.estimatedNav)}" r="7" class="estimateDot"></circle>
       <text x="${estimateX - 8}" y="${y(estimate.estimatedNav) - 12}" text-anchor="end" class="chartText">估算 ${fmtNum(estimate.estimatedNav)}</text>`
    : "";

  chart.innerHTML = `
    ${grid}
    <line x1="${pad.left}" y1="${pad.top + innerH}" x2="${pad.left + innerW}" y2="${pad.top + innerH}" class="axis"></line>
    <polygon points="${area}" class="area"></polygon>
    <polyline points="${line}" class="navLine"></polyline>
    <text x="${pad.left}" y="${height - 14}" class="chartText">${first.date}</text>
    <text x="${pad.left + innerW}" y="${height - 14}" text-anchor="end" class="chartText">${last.date}</text>
    ${estimateDot}
  `;
}

function renderTable(history) {
  historyBody.innerHTML = [...history]
    .reverse()
    .map(
      (row) => `
        <tr>
          <td>${row.date}</td>
          <td>${fmtNum(row.unitNav)}</td>
          <td class="${pctClass(row.changePct)}">${fmtPct(row.changePct)}</td>
          <td>${escapeHtml(row.buyStatus || "-")}</td>
          <td>${escapeHtml(row.sellStatus || "-")}</td>
        </tr>
      `
    )
    .join("");
}

function render(data) {
  const history = data.history || [];
  const last = history.at(-1);
  const first = history[0];
  const estimate = data.estimate;
  const name = estimate?.name || data.name || "基金";
  const rangePct = first && last ? ((last.unitNav - first.unitNav) / first.unitNav) * 100 : null;

  currentFund = {
    code: data.code,
    name,
    lastNav: last?.unitNav ?? null,
    lastDate: last?.date ?? null,
  };

  fields.fundName.textContent = name;
  fields.fundCode.textContent = data.code;
  fields.lastNav.textContent = last ? fmtNum(last.unitNav) : "-";
  fields.lastDate.textContent = last ? `${last.date} 确认` : "-";
  fields.estimateNav.textContent = estimate?.estimatedNav ? fmtNum(estimate.estimatedNav) : "-";
  fields.estimateNav.className = pctClass(estimate?.estimatedPct);
  fields.estimateTime.textContent = estimate?.estimateTime
    ? `${estimate.estimateTime} 估算 ${fmtPct(estimate.estimatedPct)}`
    : "当前没有盘中估算数据";
  fields.rangeChange.textContent = fmtPct(rangePct);
  fields.rangeChange.className = pctClass(rangePct);
  fields.rangeInfo.textContent = first && last ? `${first.date} 至 ${last.date}` : "-";
  fields.chartNote.textContent = `${name} 单位净值走势，盘中点为估算值`;

  drawChart(history, estimate);
  renderTable(history);
  updateFavoriteButton();
  refreshWatchlist(false);

  setStatus(
    `已更新：确认净值截至 ${last?.date || "-"}；当日显示的是估算净值，最终净值以基金公司披露为准。`
  );
}

async function loadFund(codeOverride) {
  const raw = String(codeOverride || keyword.value).trim();
  const code = /^\d{6}$/.test(raw) ? raw : selectedCode;
  if (!/^\d{6}$/.test(code)) {
    setStatus("请先输入或选择一个 6 位基金代码。", true);
    return;
  }

  loadBtn.disabled = true;
  setStatus("正在读取净值数据...");
  try {
    const res = await fetch(`/api/fund?code=${code}&days=${days.value}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "读取失败");
    selectedCode = code;
    keyword.value = code;
    render(data);
  } catch (error) {
    setStatus(error.message || "读取失败", true);
  } finally {
    loadBtn.disabled = false;
    updateFavoriteButton();
  }
}

function addCurrentFavorite() {
  if (!currentFund || !/^\d{6}$/.test(currentFund.code)) {
    setStatus("请先查询一个基金，再添加收藏。", true);
    return;
  }

  if (isFavorite(currentFund.code)) {
    setStatus(`${currentFund.name} 已经在收藏列表中。`);
    updateFavoriteButton();
    return;
  }

  favorites = [
    ...favorites,
    {
      code: currentFund.code,
      name: currentFund.name,
    },
  ].slice(0, 30);
  saveFavorites();
  updateFavoriteButton();
  refreshWatchlist(true);
  setStatus(`已收藏 ${currentFund.name}。`);
}

function removeFavorite(code) {
  favorites = favorites.filter((item) => item.code !== code);
  saveFavorites();
  updateFavoriteButton();
  refreshWatchlist(false);
}

function renderWatchlistShell(message = "还没有收藏基金。") {
  watchList.innerHTML = `<div class="emptyWatch">${message}</div>`;
}

async function refreshWatchlist(showLoading = true) {
  if (!favorites.length) {
    renderWatchlistShell();
    refreshWatchBtn.disabled = true;
    return;
  }

  refreshWatchBtn.disabled = false;
  if (showLoading) renderWatchlistShell("正在刷新收藏净值...");

  try {
    const codes = favorites.map((item) => item.code).join(",");
    const res = await fetch(`/api/watchlist?codes=${encodeURIComponent(codes)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "收藏列表读取失败");

    const byCode = new Map(data.items.map((item) => [item.code, item]));
    watchList.innerHTML = favorites
      .map((favorite) => byCode.get(favorite.code) || favorite)
      .map((item) => {
        const name = item.name || favorites.find((favorite) => favorite.code === item.code)?.name || item.code;
        const active = item.code === selectedCode ? " active" : "";
        const estimateText = item.estimatedNav
          ? `估算 ${fmtNum(item.estimatedNav)} (${fmtPct(item.estimatedPct)})`
          : "暂无估算";
        return `
          <article class="watchItem${active}" data-code="${item.code}">
            <button class="watchMain" type="button" data-action="load" data-code="${item.code}">
              <span class="watchName">${escapeHtml(name)}</span>
              <span class="watchCode">${item.code}</span>
              <span class="watchNav">${fmtNum(item.lastNav)}</span>
              <span class="watchDate">${item.lastDate || "-"}</span>
              <span class="watchEstimate ${pctClass(item.estimatedPct)}">${escapeHtml(estimateText)}</span>
            </button>
            <button class="removeWatch" type="button" data-action="remove" data-code="${item.code}" aria-label="移除 ${escapeHtml(name)}">移除</button>
          </article>
        `;
      })
      .join("");
  } catch (error) {
    renderWatchlistShell(error.message || "收藏列表读取失败");
  }
}

keyword.addEventListener("input", () => {
  const term = keyword.value.trim();
  window.clearTimeout(searchTimer);
  if (term.length < 2) {
    suggestions.hidden = true;
    return;
  }

  searchTimer = window.setTimeout(async () => {
    try {
      const data = await searchFunds(term);
      renderSuggestions(data.items);
    } catch {
      suggestions.hidden = true;
    }
  }, 260);
});

suggestions.addEventListener("click", (event) => {
  const item = event.target.closest("button[data-code]");
  if (!item) return;
  selectedCode = item.dataset.code;
  keyword.value = item.dataset.code;
  suggestions.hidden = true;
  loadFund(item.dataset.code);
});

watchList.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const code = button.dataset.code;
  if (button.dataset.action === "remove") {
    removeFavorite(code);
    return;
  }
  loadFund(code);
});

document.addEventListener("click", (event) => {
  if (!event.target.closest(".searchBox")) suggestions.hidden = true;
});

keyword.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    suggestions.hidden = true;
    loadFund();
  }
});

loadBtn.addEventListener("click", () => loadFund());
favoriteBtn.addEventListener("click", addCurrentFavorite);
refreshWatchBtn.addEventListener("click", () => refreshWatchlist(true));
days.addEventListener("change", () => loadFund());

refreshWatchlist(false);
loadFund();
