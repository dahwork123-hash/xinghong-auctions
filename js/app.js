import { CONFIG } from "./config.js";
import { decryptJson } from "./crypto.js";
import {
  asRows,
  countOrDash,
  DISTRICTS,
  ASSET_TYPES,
  FLOORS,
  LEASES,
  filterItems,
  filterQuad,
  orderedOptions,
  groupsRows,
  joinField,
  lowSample,
  metricsFor,
  moneyOrDash,
  perSqm,
  perSqmMonth,
  rateFraction,
  rateText,
  rentLine,
  rowHeading,
  sortRows,
  sourceItems,
  sourceLabel,
  statView,
  uniqueSorted,
  unitPriceLine,
  yieldText,
} from "./view-model.js";

const PASS_KEY = "xinghong-auction.sessionPassword";
const SOURCE_KEY = "xinghong-auction.source";
const TITLES = {
  overview: "區域 × 資產類型 × 樓層 × 租約",
  agencies: "拍賣公司",
  list: "參考資料庫",
  item: "標的",
  guide: "使用說明",
  investigate: "待調查",
  relist: "疑似重拍",
  history: "版本紀錄",
};

const state = {
  site: null,
  route: "overview",
  id: "",
  source: "zc",
  sourceReady: false,
  dimension: "by_quad",
  quad: { district: "", assetType: "", floor: "", lease: "" },
  routeKey: "",
  filters: {
    q: "",
    district: "",
    assetClass: "",
    assetType: "",
    status: "",
    lease: "",
    floor: "",
    rental: "",
    agency: "",
  },
  agencyQuery: "",
  agencySort: { key: "total", dir: "desc" },
};

function $(id) { return document.getElementById(id); }

function h(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "hidden") node.hidden = true;
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, String(value));
  }
  for (const child of [].concat(children)) {
    if (child == null || child === false) continue;
    node.append(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

function safeUrl(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

function parseRoute() {
  const raw = (location.hash || "#/").replace(/^#/, "");
  const path = raw.startsWith("/") ? raw : "/" + raw;
  const parts = path.split("/").filter(Boolean);
  if (parts[0] === "item" && parts[1]) return { route: "item", id: decodeURIComponent(parts[1]) };
  const map = {
    agencies: "agencies",
    list: "list",
    db: "list",
    guide: "guide",
    investigate: "investigate",
    relist: "relist",
    history: "history",
    overview: "overview",
    stats: "overview",
  };
  return { route: map[parts[0]] || "overview", id: "" };
}

function currentItems() {
  return sourceItems(state.site?.items || [], state.source);
}

function badge(text, kind) {
  return h("span", { class: "badge badge-" + kind, text });
}

function statusBadge(status) {
  const kind = status === "拍成" || status === "正常" ? "ok"
    : status === "人工複核" || status === "待確認" ? "wait"
    : "muted";
  return badge(status || "—", kind);
}

function tagsFor(item) {
  const tags = [];
  if (item.is_rental_listing || item.asset_type === "租賃權") tags.push(badge("租賃權", "amber"));
  const floor = item.floor_group || (item.is_first_floor ? "1樓" : "");
  if (floor) tags.push(badge(floor, floor === "1樓" || floor === "一樓" ? "ok" : "muted"));
  if (item.lease_status) {
    const leased = item.lease_status === "有租約" || item.lease_status === "已出租";
    const vacant = item.lease_status === "無租約" || item.lease_status === "未出租";
    tags.push(badge(item.lease_status, leased ? "ok" : vacant ? "muted" : "amber"));
  }
  if (item.anomaly) tags.push(badge("資料異常", "bad"));
  return tags;
}

function coverageBanner() {
  const notice = state.site.meta?.v2?.coverage_notice || state.site.meta?.scope_text || "";
  return h("div", { class: "banner notice" }, [
    h("span", { class: "badge badge-ok", text: sourceLabel(state.source) }),
    notice ? h("p", { text: notice }) : null,
  ]);
}

function pageHead(title, lead) {
  return h("header", { class: "page-head" }, [
    h("h1", { text: title }),
    lead ? h("p", { class: "lead", text: lead }) : null,
  ]);
}

function setActiveTab() {
  const current = state.route === "item" ? "list" : state.route;
  for (const link of document.querySelectorAll(".tabs a")) {
    const on = link.dataset.route === current;
    link.classList.toggle("active", on);
    if (on) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  const name = state.route === "item" && state.site?.details?.[state.id]
    ? state.site.details[state.id].title
    : TITLES[state.route] || "星鴻拍賣資料庫";
  document.title = name + "｜星鴻拍賣資料庫";
}

function syncSource() {
  for (const button of document.querySelectorAll("#source-switch [data-source]")) {
    const on = button.dataset.source === state.source;
    button.classList.toggle("active", on);
    button.setAttribute("aria-pressed", on ? "true" : "false");
  }
}

function showLogin() {
  $("login").hidden = false;
  $("app").hidden = true;
  document.title = "登入｜星鴻拍賣資料庫";
}

function showApp() {
  $("login").hidden = true;
  $("app").hidden = false;
}

function setLoginMessage(error, status) {
  const err = $("login-error");
  const note = $("login-status");
  err.hidden = !error;
  err.textContent = error || "";
  note.hidden = !status;
  note.textContent = status || "";
}

function captureFocus(page) {
  const el = document.activeElement;
  if (!el || !page.contains(el)) return null;
  return { id: el.id, label: el.getAttribute("aria-label"), caret: el.selectionStart };
}

function restoreFocus(page, saved) {
  if (!saved) return;
  const el = (saved.id && page.querySelector("#" + CSS.escape(saved.id)))
    || (saved.label && page.querySelector('[aria-label="' + saved.label.replaceAll('"', "") + '"]'));
  if (!el) return;
  el.focus();
  if (saved.caret != null && el.setSelectionRange) {
    try { el.setSelectionRange(saved.caret, saved.caret); } catch { /* number inputs */ }
  }
}

function selectBox(id, label, value, options, onChange) {
  const node = h("select", { id, "aria-label": label, onchange: (event) => onChange(event.target.value) }, [
    h("option", { value: "", text: label }),
    ...options.map((option) => h("option", { value: option.value, text: option.label })),
  ]);
  node.value = value || "";
  return node;
}

function kpi(label, value, note, warn) {
  return h("article", { class: "kpi" + (warn ? " warn-card" : "") }, [
    h("div", { class: "label", text: label }),
    h("div", { class: "num", text: value }),
    note ? h("div", { class: "sub", text: note }) : null,
  ]);
}

function statNote(stat, extra) {
  const view = statView(stat);
  const bits = [];
  if (extra) bits.push(extra);
  if (view.n != null) bits.push("樣本 " + view.n);
  if (view.warning) bits.push(view.warning);
  else if (view.n != null && view.n < 5) bits.push("未滿 5 筆，僅供參考");
  return bits.join(" · ");
}

function renderOverview(page) {
  const bucket = metricsFor(state.site, state.source);
  const overall = bucket.overall || {};
  const section1 = bucket.section1 || {};
  if (state.dimension !== "by_quad" && state.dimension !== "by_district") {
    state.dimension = section1.primary === "by_district" ? "by_district" : "by_quad";
  }
  const quadRows = asRows(section1.by_quad);
  const shown = state.dimension === "by_quad" ? filterQuad(quadRows, state.quad) : asRows(section1.by_district);
  const sold = statView(overall.sold_unit);
  const soldFirst = statView(overall.sold_unit_first_floor);
  const soldOther = statView(overall.sold_unit_non_first_floor);
  const failedOpen = statView(overall.failed_open_unit);
  const failedFirst = statView(overall.failed_open_unit_first_floor);
  const rent = statView(overall.rent_per_sqm_month);
  const yieldStat = statView(overall.gross_yield);

  page.replaceChildren(h("div", { class: "wrap wide" }, [
    pageHead("一、區域 × 資產類型 × 樓層 × 租約", "依 區域 × 資產類型 × 樓層 × 有無帶租約 分類。單位是平方米，單價是人民幣元／㎡。成交單價只算拍成，並且不含租賃權。未知顯示「—」，不顯示 0。樣本未滿 5 筆會標出來。點四維列會打開參考資料庫，並套上同一組條件。"),
    coverageBanner(),
    h("div", { class: "kpis" }, [
      kpi("總場次", countOrDash(overall.total), "租賃權 " + countOrDash(overall.rental_listing_count)),
      kpi("拍成", countOrDash(overall.sold), "拍成率 " + rateText(overall.sold_rate)),
      kpi("流標", countOrDash(overall.failed)),
      kpi("中止／撤回／待確認", countOrDash(overall.other)),
      kpi("成交單價中位數", perSqm(sold.median), statNote(overall.sold_unit, "平均 " + perSqm(sold.mean)), lowSample(overall.sold_unit)),
      kpi("一樓成交單價", perSqm(soldFirst.median), statNote(overall.sold_unit_first_floor), lowSample(overall.sold_unit_first_floor)),
      kpi("非一樓成交單價", perSqm(soldOther.median), statNote(overall.sold_unit_non_first_floor), lowSample(overall.sold_unit_non_first_floor)),
      kpi("流拍開價中位數", perSqm(failedOpen.median), statNote(overall.failed_open_unit, "平均 " + perSqm(failedOpen.mean)), lowSample(overall.failed_open_unit)),
      kpi("一樓流拍開價", perSqm(failedFirst.median), statNote(overall.failed_open_unit_first_floor), lowSample(overall.failed_open_unit_first_floor)),
      kpi("每㎡月租金中位數", perSqmMonth(rent.median), statNote(overall.rent_per_sqm_month, "平均 " + perSqmMonth(rent.mean)), lowSample(overall.rent_per_sqm_month)),
      kpi("年化回報率中位數", yieldText(yieldStat.median) + (overall.yield_is_estimated && yieldText(yieldStat.median) !== "—" ? " 推算" : ""), statNote(overall.gross_yield, (overall.yield_is_estimated ? "推算 · " : "") + "平均 " + yieldText(yieldStat.mean)), lowSample(overall.gross_yield)),
      kpi("平均出價／圍觀／報名", [countOrDash(scalar(overall.avg_bids)), countOrDash(scalar(overall.avg_views)), countOrDash(scalar(overall.avg_signups))].join(" / ")),
    ]),
    h("div", { class: "pills", role: "tablist", "aria-label": "統計分組" }, [
      ["by_quad", "四維組合（區域×類型×樓層×租約）"],
      ["by_district", "區域小計"],
    ].map(([key, label]) => h("button", {
      type: "button",
      class: state.dimension === key ? "active" : "",
      onclick: () => { state.dimension = key; render(); },
    }, [label]))),
    state.dimension === "by_quad" ? quadFilters(quadRows) : null,
    h("p", { class: "count-line", text: "符合 " + shown.length + " 組" }),
    metricsTable(shown, state.dimension),
  ]));
}

function quadFilters(rows) {
  const set = (key) => (value) => { state.quad[key] = value; render(); };
  return h("section", { class: "card filters" }, [
    h("div", { class: "filter-actions" }, [
      selectBox("q-district", "所有區域", state.quad.district, orderedOptions(DISTRICTS, rows, "district").map((value) => ({ value, label: value })), set("district")),
      selectBox("q-type", "所有資產類型", state.quad.assetType, orderedOptions(ASSET_TYPES, rows, "asset_type").map((value) => ({ value, label: value })), set("assetType")),
      selectBox("q-floor", "所有樓層", state.quad.floor, orderedOptions(FLOORS, rows, "floor_group").map((value) => ({ value, label: value })), set("floor")),
      selectBox("q-lease", "有無帶租約", state.quad.lease, orderedOptions(LEASES, rows, "lease_status").map((value) => ({ value, label: value })), set("lease")),
      h("button", {
        type: "button",
        class: "btn sm",
        onclick: () => {
          state.quad = { district: "", assetType: "", floor: "", lease: "" };
          render();
        },
      }, ["清除條件"]),
    ]),
  ]);
}

function openQuad(row) {
  state.filters.district = row.district || "";
  state.filters.assetType = row.asset_type || "";
  state.filters.floor = row.floor_group || "";
  state.filters.lease = row.lease_status || "";
  state.filters.assetClass = "";
  state.filters.status = "";
  state.filters.rental = "";
  state.filters.agency = "";
  state.filters.q = "";
  if ((location.hash || "#/") === "#/list") render();
  else location.hash = "#/list";
}

function quadCell(row) {
  const leaseOn = row.lease_status === "有租約";
  return h("span", { class: "quad-label" }, [
    h("span", { text: row.district || "—" }),
    " × ",
    h("span", { text: row.asset_type || "—" }),
    " × ",
    h("span", { class: "tag-floor", text: row.floor_group || "—" }),
    " × ",
    h("span", { class: "tag-lease" + (leaseOn ? " on" : ""), text: row.lease_status || "—" }),
  ]);
}

function scalar(value) {
  if (value && typeof value === "object") {
    const view = statView(value);
    return view.mean ?? view.median;
  }
  return value;
}

function sampleCell(stat) {
  const view = statView(stat);
  const warn = lowSample(stat);
  return h("td", { class: warn ? "warn-cell" : "", title: view.warning || "" }, [
    view.n == null ? "—" : String(view.n),
    warn ? h("span", { class: "badge-warn", text: "未滿5" }) : null,
  ]);
}

function moneyCells(stat, format, extremes) {
  const view = statView(stat);
  const cells = [sampleCell(stat), h("td", { text: format(view.mean) }), h("td", { text: format(view.median) })];
  if (extremes) cells.push(h("td", { text: format(view.max) }), h("td", { text: format(view.min) }));
  return cells;
}

function metricsTable(rows, dimension) {
  const colCount = 27;
  const head = h("thead", {}, [
    h("tr", {}, [
      h("th", { class: "label", rowspan: "2", text: "分組" }),
      h("th", { class: "group", colspan: "5", text: "數量" }),
      h("th", { class: "group", colspan: "5", text: "成交單價（元／㎡，僅拍成且排除租賃權）" }),
      h("th", { class: "group", colspan: "5", text: "流拍開價單價（元／㎡，僅流標且排除租賃權）" }),
      h("th", { class: "group", colspan: "3", text: "租金（元／㎡／月）" }),
      h("th", { class: "group", colspan: "5", text: "回報率（推算）" }),
      h("th", { class: "group", colspan: "3", text: "投標資訊" }),
    ]),
    h("tr", {}, [
      "總場次", "拍成", "流標", "中止/撤回/待確認", "拍成率",
      "樣本", "平均", "中位數", "最高", "最低",
      "樣本", "平均", "中位數", "最高", "最低",
      "樣本", "平均", "中位數",
      "樣本", "平均", "中位數", "最高", "最低",
      "平均出價", "平均圍觀", "平均報名",
    ].map((label) => h("th", { text: label }))),
  ]);
  const body = h("tbody");
  if (!rows.length) {
    body.append(h("tr", {}, [h("td", { colspan: String(colCount), text: "這個來源還沒有這一組統計。" })]));
  } else {
    let lastDistrict = null;
    for (const row of rows) {
      if (groupsRows(dimension) && row.district && row.district !== lastDistrict) {
        lastDistrict = row.district;
        body.append(h("tr", { class: "group-row" }, [
          h("th", { colspan: String(colCount), text: row.district }),
        ]));
      }
      const yieldFormat = (value) => {
        const text = yieldText(value);
        return text !== "—" && row.yield_is_estimated ? text + " 推算" : text;
      };
      const clickable = dimension === "by_quad";
      body.append(h("tr", {
        class: clickable ? "quad" : "",
        onclick: clickable ? () => openQuad(row) : null,
      }, [
        h("td", { class: "label" }, [clickable ? quadCell(row) : rowHeading(row)]),
        h("td", { text: countOrDash(row.total) }),
        h("td", { text: countOrDash(row.sold) }),
        h("td", { text: countOrDash(row.failed) }),
        h("td", { text: countOrDash(row.other) }),
        h("td", { text: rateText(row.sold_rate) }),
        ...moneyCells(row.sold_unit, perSqm, true),
        ...moneyCells(row.failed_open_unit, perSqm, true),
        ...moneyCells(row.rent_per_sqm_month, perSqmMonth, false),
        ...moneyCells(row.gross_yield, yieldFormat, true),
        h("td", { text: countOrDash(scalar(row.avg_bids)) }),
        h("td", { text: countOrDash(scalar(row.avg_views)) }),
        h("td", { text: countOrDash(scalar(row.avg_signups)) }),
      ]));
    }
  }
  return h("div", { class: "table-scroll" }, [h("table", { class: "data" }, [head, body])]);
}

function renderAgencies(page) {
  const bucket = metricsFor(state.site, state.source);
  const query = state.agencyQuery.trim().toLowerCase();
  let rows = (bucket.section2_agencies || []).filter((row) => {
    if (!query) return true;
    return [row.agency, joinField(row.consignors), joinField(row.districts)].join(" ").toLowerCase().includes(query);
  });
  rows = sortRows(rows, state.agencySort.key, state.agencySort.dir);
  const search = h("input", {
    id: "agency-q",
    type: "search",
    value: state.agencyQuery,
    placeholder: "搜尋拍賣公司、委託單位或行政區",
    "aria-label": "搜尋拍賣公司",
    oninput: (event) => { state.agencyQuery = event.target.value; render(); },
  });
  page.replaceChildren(h("div", { class: "wrap wide" }, [
    pageHead("二、拍賣公司（處置單位）", "點公司名稱會到參考資料庫，只留下這一家。拍成率旁邊的條是這一列的成交占比。"),
    coverageBanner(),
    h("section", { class: "card filters" }, [h("div", { class: "filter-row" }, [search])]),
    h("div", { class: "table-scroll" }, [
      h("table", { class: "data agencies" }, [
        h("thead", {}, [h("tr", {}, [
          ["agency", "拍賣公司（處置單位）"],
          ["consignors", "委託單位"],
          ["districts", "涵蓋行政區"],
          ["total", "總場次"],
          ["sold", "拍成"],
          ["failed", "流標"],
          ["other", "中止/撤回/待確認"],
          ["sold_rate", "拍成率"],
        ].map(([key, label]) => h("th", { class: key === "agency" ? "label" : "" }, [
          h("button", { type: "button", class: "sort-btn", onclick: () => toggleAgencySort(key) }, [
            label + (state.agencySort.key === key ? (state.agencySort.dir === "asc" ? " ↑" : " ↓") : ""),
          ]),
        ])))]),
        h("tbody", {}, rows.length ? rows.map((row) => {
          const fraction = rateFraction(row.sold_rate);
          return h("tr", {}, [
            h("td", { class: "label" }, [
              h("button", {
                type: "button",
                class: "sort-btn",
                onclick: () => openAgency(row.agency),
              }, [row.agency || "—"]),
            ]),
            h("td", { class: "title", text: joinField(row.consignors) }),
            h("td", { class: "title", text: joinField(row.districts) }),
            h("td", { text: countOrDash(row.total) }),
            h("td", { text: countOrDash(row.sold) }),
            h("td", { text: countOrDash(row.failed) }),
            h("td", { text: countOrDash(row.other) }),
            h("td", {}, [
              h("span", { class: "bar", "aria-hidden": "true" }, [
                h("span", { style: "width:" + Math.max(0, Math.min(100, (fraction || 0) * 100)) + "%" }),
              ]),
              rateText(row.sold_rate),
            ]),
          ]);
        }) : [h("tr", {}, [h("td", { colspan: "8", text: "這個來源沒有拍賣公司統計。" })])]),
      ]),
    ]),
  ]));
}

function toggleAgencySort(key) {
  if (state.agencySort.key === key) state.agencySort.dir = state.agencySort.dir === "asc" ? "desc" : "asc";
  else state.agencySort = { key, dir: key === "agency" || key === "consignors" || key === "districts" ? "asc" : "desc" };
  render();
}

function openAgency(agency) {
  state.filters.agency = agency || "";
  if ((location.hash || "#/") === "#/list") render();
  else location.hash = "#/list";
}

function renderList(page) {
  const pool = currentItems();
  const filtered = filterItems(pool, state.filters);
  const search = h("input", {
    id: "q",
    type: "search",
    value: state.filters.q,
    placeholder: "搜尋地址、地段、標題、拍賣公司或編號",
    "aria-label": "搜尋地址、地段、標題或拍賣公司",
    oninput: (event) => { state.filters.q = event.target.value; render(); },
  });
  const set = (key) => (value) => { state.filters[key] = value; render(); };
  page.replaceChildren(h("div", { class: "wrap wide" }, [
    pageHead("三、參考資料庫", "地址／地段單獨一欄，方便對照兩江新區和各行政區。租金沒有讀到就顯示「—」。"),
    coverageBanner(),
    state.filters.agency ? h("p", {}, [
      h("span", { class: "chip" }, [
        "拍賣公司：" + state.filters.agency,
        h("button", { type: "button", class: "sort-btn", onclick: () => { state.filters.agency = ""; render(); } }, ["清除"]),
      ]),
    ]) : null,
    h("section", { class: "card filters" }, [
      h("div", { class: "filter-row" }, [search]),
      h("div", { class: "filter-actions" }, [
        selectBox("f-district", "所有行政區", state.filters.district, uniqueSorted(pool, "district").map((value) => ({ value, label: value })), set("district")),
        selectBox("f-class", "所有資產大類", state.filters.assetClass, uniqueSorted(pool, "asset_class").map((value) => ({ value, label: value })), set("assetClass")),
        selectBox("f-type", "所有資產類型", state.filters.assetType, uniqueSorted(pool, "asset_type").map((value) => ({ value, label: value })), set("assetType")),
        selectBox("f-status", "所有狀態", state.filters.status, ["拍成", "流標", "其他"].map((value) => ({ value, label: value })), set("status")),
        selectBox("f-lease", "有無帶租約", state.filters.lease, LEASES.map((value) => ({ value, label: value })), set("lease")),
        selectBox("f-floor", "所有樓層", state.filters.floor, FLOORS.map((value) => ({ value, label: value })), set("floor")),
        selectBox("f-rental", "租賃權", state.filters.rental, [{ value: "only", label: "只看租賃權" }, { value: "exclude", label: "排除租賃權" }], set("rental")),
        selectBox("f-agency", "所有拍賣公司", state.filters.agency, uniqueSorted(pool, "agency").map((value) => ({ value, label: value })), set("agency")),
      ]),
    ]),
    h("p", { class: "count-line", text: "符合 " + filtered.length + " 筆" }),
    filtered.length === 0 ? h("p", { class: "empty", text: "沒有符合的標的。" }) : null,
    h("div", { class: "table-scroll" }, [
      h("table", { class: "data records" }, [
        h("thead", {}, [h("tr", {}, [
          "行政區", "地址 / 地段", "標題", "狀態", "面積（㎡）", "價格 / 單價（元／㎡）", "租金 / 回報率", "處置單位", "出價 / 圍觀 / 報名", "原始連結",
        ].map((label, index) => h("th", { class: index === 0 ? "label" : index === 1 ? "addr-head" : "", text: label })))]),
        h("tbody", {}, filtered.map((item) => recordRow(item))),
      ]),
    ]),
  ]));
}

function recordRow(item) {
  const detail = state.site.details[item.id] || item;
  const url = safeUrl(detail.url);
  return h("tr", {}, [
    h("td", { class: "label", text: item.district || "—" }),
    h("td", { class: "addr", text: item.address || "—" }),
    h("td", { class: "title" }, [
      h("a", { href: "#/item/" + encodeURIComponent(item.id), text: item.title || item.id }),
      h("div", { class: "badges" }, tagsFor(item)),
    ]),
    h("td", {}, [statusBadge(item.status)]),
    h("td", { text: item.area_text || "—" }),
    h("td", { text: (item.price_label ? item.price_label + " " : "") + (item.price_text || "—") + " · " + unitPriceLine(item) }),
    h("td", { text: rentLine(item) }),
    h("td", { text: item.agency || "—" }),
    h("td", { text: [countOrDash(item.bid_count), countOrDash(item.viewer_count), countOrDash(item.apply_count)].join(" / ") }),
    h("td", {}, [url ? h("a", { href: url, target: "_blank", rel: "noreferrer noopener", text: "原始頁" }) : "—"]),
  ]);
}

function renderDetail(page) {
  const detail = state.site.details[state.id];
  if (!detail) {
    page.replaceChildren(h("div", { class: "wrap" }, [
      h("p", { class: "back-row" }, [h("a", { class: "btn sm", href: "#/list", text: "返回列表" })]),
      h("p", { class: "empty", text: "找不到這筆標的。" }),
    ]));
    return;
  }
  const url = safeUrl(detail.url);
  const images = (detail.images || []).map(safeUrl).filter(Boolean);
  const attachments = (detail.attachments || []).filter((file) => safeUrl(file.url));
  page.replaceChildren(h("div", { class: "wrap" }, [
    h("p", { class: "back-row" }, [h("a", { class: "btn sm", href: "#/list", text: "返回列表" })]),
    h("article", { class: "card detail" }, [
      h("div", { class: "entry-top" }, [
        h("span", { class: "qid", text: detail.id }),
        h("span", { class: "badges" }, [
          statusBadge(detail.status),
          detail.source_label ? badge(detail.source_label, "muted") : null,
          ...tagsFor(detail),
          detail.stage ? h("span", { class: "pill", text: detail.stage }) : null,
        ]),
      ]),
      h("h1", { text: detail.title }),
      h("p", { class: "snippet static", text: [detail.district, detail.address, detail.court, detail.community].filter(Boolean).join(" · ") }),
      h("div", { class: "fact-strip" }, [
        ["行政區", detail.district || "—"],
        ["地址 / 地段", detail.address || "—"],
        ["處置單位", detail.agency || "—"],
        ["委託單位", detail.consignor || "—"],
        [detail.price_label || "價格", detail.price_text || "—"],
        ["單價", unitPriceLine(detail)],
        ["面積", detail.area_text || "—"],
        ["樓層", detail.floor_label || detail.floor_group || "—"],
        ["租約", detail.lease_status || "—"],
        ["租金 / 回報", rentLine(detail)],
        ["出價 / 圍觀 / 報名", [countOrDash(detail.bid_count), countOrDash(detail.viewer_count), countOrDash(detail.apply_count)].join(" / ")],
        ["結束", detail.end_date || "—"],
      ].map(([label, value]) => h("div", {}, [h("span", { text: label }), h("strong", { text: value })]))),
      url
        ? h("p", { class: "link-row" }, [h("a", { class: "btn btn-primary sm", href: url, target: "_blank", rel: "noreferrer noopener", text: "原始網址" })])
        : h("p", { class: "note", text: "原始網址未揭露。" }),
      detail.anomaly_note ? h("p", { class: "banner bad", text: detail.anomaly_note }) : null,
      detail.flags ? h("p", { class: "banner", text: detail.flags }) : null,
      images.length ? h("section", { class: "section" }, [
        h("h2", { text: "圖片" }),
        h("div", { class: "thumbs" }, images.map((src, index) => h("a", { href: src, target: "_blank", rel: "noreferrer noopener" }, [
          h("img", { src, alt: (detail.title || "標的") + " 圖片 " + (index + 1), referrerpolicy: "no-referrer" }),
        ]))),
      ]) : null,
      ...(detail.sections || []).map((section) => h("section", { class: "section" }, [
        h("h2", { text: section.title }),
        section.title === "收益試算" ? h("p", { class: "note", text: "這一段是管線用價格試算的，不是公告上的成交條件。" }) : null,
        h("dl", { class: "kv" }, (section.rows || []).map((row) => h("div", {}, [
          h("dt", { text: row.label }),
          h("dd", { text: row.value }),
        ]))),
      ])),
      h("section", { class: "section" }, [
        h("h2", { text: "附件" }),
        attachments.length === 0
          ? h("p", { class: "note", text: "沒有讀到附件。" })
          : h("ul", { class: "link-list" }, attachments.map((file) => h("li", {}, [
            h("a", { href: safeUrl(file.url), target: "_blank", rel: "noreferrer noopener", text: file.name || "附件" }),
          ]))),
      ]),
      detail.relist ? h("section", { class: "section" }, [
        h("h2", { text: "疑似重拍 " + detail.relist.group }),
        detail.relist.note ? h("p", { class: "note", text: detail.relist.note }) : null,
        h("ul", { class: "mini-list" }, (detail.relist.items || []).map((item) => h("li", {}, [
          item.id === detail.id
            ? h("strong", { text: item.title })
            : h("a", { href: "#/item/" + encodeURIComponent(item.id), text: item.title }),
          h("span", { text: [item.stage, item.status, item.end_date, item.price_label, item.price_text].filter(Boolean).join(" · ") }),
        ]))),
      ]) : null,
      h("section", { class: "section" }, [
        h("h2", { text: "標的物屬性" }),
        (detail.raw_groups || []).length === 0
          ? h("p", { class: "note", text: "沒有讀到標的物屬性。" })
          : (detail.raw_groups || []).map((group) => h("div", { class: "raw-group" }, [
            h("h3", { text: group.section }),
            h("dl", { class: "kv" }, (group.rows || []).map((row) => h("div", {}, [
              h("dt", { text: row.key }),
              h("dd", { text: row.value }),
            ]))),
          ])),
      ]),
    ]),
  ]));
}

function renderInvestigate(page) {
  const items = currentItems().filter((item) => item.investigate);
  const short = currentItems().filter((item) => item.insufficient);
  page.replaceChildren(h("div", { class: "wrap" }, [
    pageHead("待調查", "價格看起來有吸引力，但樓層、租金或租約還沒核完。清單跟著上方的資料來源走。"),
    h("p", { class: "note", text: "待調查 " + items.length + " 筆，資料不足 " + short.length + " 筆。" }),
    h("div", { class: "entries" }, items.map(miniEntry)),
    h("h2", { class: "section-title", text: "資料不足" }),
    h("div", { class: "entries" }, short.map(miniEntry)),
  ]));
}

function renderRelist(page) {
  const ids = new Set(currentItems().map((item) => item.id));
  const groups = (state.site.relist || []).filter((group) => (group.items || []).some((item) => ids.has(item.id)));
  page.replaceChildren(h("div", { class: "wrap" }, [
    pageHead("疑似重拍", "同一處物件的多次拍賣，由早到晚排列。只列出目前資料來源裡有出現的組。"),
    h("p", { class: "note", text: "共 " + groups.length + " 組。" }),
    h("div", { class: "stack" }, groups.map((group) => h("article", { class: "card price-card" }, [
      h("h3", { text: group.group }),
      h("p", { class: "qtext", text: group.items[0]?.title || "" }),
      group.note ? h("p", { class: "note", text: group.note }) : null,
      h("ol", { class: "chain" }, (group.items || []).map((item) => h("li", {}, [
        h("a", { href: "#/item/" + encodeURIComponent(item.id), text: (item.stage || "—") + " · " + (item.status || "—") }),
        h("span", { text: [item.end_date, item.price_label, item.price_text].filter(Boolean).join(" · ") }),
      ]))),
    ]))),
  ]));
}

function miniEntry(item) {
  return h("a", { class: "entry", href: "#/item/" + encodeURIComponent(item.id) }, [
    h("div", { class: "entry-top" }, [
      h("span", { class: "qid", text: item.id }),
      statusBadge(item.status),
    ]),
    h("h2", { class: "qtext", text: item.title }),
    h("p", { class: "snippet", text: [item.district, item.address].filter(Boolean).join(" · ") || "—" }),
    item.flags ? h("p", { class: "snippet", text: item.flags }) : null,
  ]);
}

function renderGuide(page) {
  const paragraphs = [
    ["資料來源", "上方的開關預設是純資產交易。可以改成司法拍賣（渝北對照），或把兩邊合併。三個分頁都會跟著變，下面已經選好的篩選會留著。黃色說明是這一版資料蓋到哪些區。"],
    ["一、分類統計", "預設是區域 × 資產類型 × 樓層 × 有無帶租約。可以用四個選單縮小，或改看區域小計。點一列會到參考資料庫，並套上同一組條件。成交單價只統計拍成，租賃權不放進元／㎡。樣本不到 5 筆會標未滿 5。"],
    ["二、拍賣公司", "每一列是一個處置單位，附委託單位和涵蓋的行政區。點公司名稱會打開參考資料庫，並且只留這一家。"],
    ["三、參考資料庫", "地址／地段是獨立的一欄，也可以用它搜尋。租金、單價或回報率沒有讀到時顯示「—」，不會補 0。推算的回報率會標「推算」。點標題進詳細頁，原始網址開阿里拍賣。"],
    ["樓層與異常", "只有產權登記樓層就是 1，才標一樓。面積或單價明顯不合理的標成資料異常，不進入單價。"],
  ];
  page.replaceChildren(h("div", { class: "wrap" }, [
    h("article", { class: "card pad prose-page" }, [
      h("h1", { text: "使用說明" }),
      h("p", { class: "lead", text: "重慶阿里拍賣商業用房資料庫。預設看純資產交易，可切換司法拍賣對照。" }),
      ...paragraphs.flatMap(([title, body]) => [h("h2", { text: title }), h("p", { text: body })]),
    ]),
  ]));
}

function renderHistory(page) {
  const meta = state.site.meta || {};
  const counts = meta.v2 && meta.v2.counts;
  const countText = counts && typeof counts === "object"
    ? Object.entries(counts).map(([key, value]) => sourceLabel(key) + " " + countOrDash(typeof value === "object" ? value.total : value)).join("，")
    : "";
  const commits = h("div", { id: "commits" }, [h("p", { class: "note", text: "正在讀取加密檔的提交紀錄…" })]);
  page.replaceChildren(h("div", { class: "wrap" }, [
    pageHead("版本紀錄", "目前資料時間 " + (meta.generated_at_text || "—") + "。" + (countText ? countText + "。" : "") + "共 " + (meta.record_count ?? "—") + " 筆。"),
    h("article", { class: "card pad" }, [
      h("h2", { text: "加密檔提交" }),
      h("p", { class: "note", text: "下面是 data/auctions.enc.json 的公開提交，內容仍是加密的。" }),
      commits,
    ]),
  ]));
  loadCommits(commits);
}

async function loadCommits(box) {
  try {
    const url = "https://api.github.com/repos/" + CONFIG.owner + "/" + CONFIG.repo + "/commits?path=" + encodeURIComponent(CONFIG.dataPath) + "&per_page=15";
    const response = await fetch(url, { headers: { accept: "application/vnd.github+json" } });
    if (!response.ok) throw new Error(String(response.status));
    const commits = await response.json();
    if (!Array.isArray(commits) || commits.length === 0) {
      box.replaceChildren(h("p", { class: "note", text: "還沒有讀到加密檔的提交。" }));
      return;
    }
    box.replaceChildren(...commits.map((commit) => h("div", { class: "mini-list" }, [
      h("strong", { text: String(commit.commit?.message || "").split("\n")[0] || commit.sha.slice(0, 7) }),
      h("span", { text: [String(commit.sha || "").slice(0, 7), String(commit.commit?.author?.date || "").slice(0, 10)].filter(Boolean).join(" · ") }),
    ])));
  } catch {
    box.replaceChildren(h("p", { class: "note", text: "現在讀不到 GitHub 上的提交紀錄。" }));
  }
}

function render() {
  if (!state.site) return;
  const page = $("page");
  const focus = captureFocus(page);
  const routeKey = state.route + "\0" + state.id + "\0" + state.source;
  if (routeKey !== state.routeKey) {
    state.routeKey = routeKey;
    window.scrollTo(0, 0);
  }
  setActiveTab();
  syncSource();
  if (state.route === "agencies") renderAgencies(page);
  else if (state.route === "list") renderList(page);
  else if (state.route === "item") renderDetail(page);
  else if (state.route === "guide") renderGuide(page);
  else if (state.route === "investigate") renderInvestigate(page);
  else if (state.route === "relist") renderRelist(page);
  else if (state.route === "history") renderHistory(page);
  else renderOverview(page);
  restoreFocus(page, focus);
}

function dataUrl() {
  return new URL("../" + CONFIG.dataPath, import.meta.url);
}

function adoptSource(site) {
  if (state.sourceReady) return;
  const saved = sessionStorage.getItem(SOURCE_KEY);
  const fallback = site.meta?.v2?.default_source_type || "zc";
  state.source = ["zc", "sf", "all"].includes(saved) ? saved : fallback;
  state.sourceReady = true;
}

async function unlock(password) {
  const button = $("login-submit");
  button.disabled = true;
  setLoginMessage("", "正在解開資料…");
  await new Promise((resolve) => setTimeout(resolve, 30));
  try {
    const response = await fetch(dataUrl(), { cache: "no-store" });
    if (!response.ok) throw Object.assign(new Error("load"), { code: "load" });
    const blob = await response.json();
    const site = await decryptJson(blob, password);
    if (!site || !Array.isArray(site.items) || !site.details || !site.meta) {
      throw Object.assign(new Error("bad-format"), { code: "bad-format" });
    }
    state.site = site;
    adoptSource(site);
    sessionStorage.setItem(PASS_KEY, password);
    setLoginMessage("", "");
    showApp();
    render();
  } catch (error) {
    sessionStorage.removeItem(PASS_KEY);
    state.site = null;
    const code = error && error.code;
    const message = code === "load" ? "讀不到加密檔，請再試一次。"
      : code === "bad-format" ? "加密檔格式不對。"
      : "密碼不正確。";
    setLoginMessage(message, "");
    showLogin();
  } finally {
    button.disabled = false;
  }
}

for (const button of document.querySelectorAll("#source-switch [data-source]")) {
  button.addEventListener("click", () => {
    state.source = button.dataset.source;
    state.sourceReady = true;
    sessionStorage.setItem(SOURCE_KEY, state.source);
    syncSource();
    if (state.site) render();
  });
}

$("login-form").addEventListener("submit", (event) => {
  event.preventDefault();
  unlock($("login-password").value);
});

$("logout-btn").addEventListener("click", () => {
  sessionStorage.removeItem(PASS_KEY);
  state.site = null;
  state.sourceReady = false;
  $("login-password").value = "";
  setLoginMessage("", "");
  showLogin();
});

window.addEventListener("hashchange", () => {
  const next = parseRoute();
  state.route = next.route;
  state.id = next.id;
  if (state.site) render();
});

const initial = parseRoute();
state.route = initial.route;
state.id = initial.id;
syncSource();
const savedPassword = sessionStorage.getItem(PASS_KEY) || "";
if (savedPassword) unlock(savedPassword);
