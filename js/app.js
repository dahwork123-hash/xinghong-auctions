import { CONFIG } from "./config.js";
import { decryptJson } from "./crypto.js";

const PASS_KEY = "xinghong-auction.sessionPassword";
const DATA_STATUSES = ["正常", "待確認", "人工複核", "資料異常"];
const HISTORY = [
  {
    date: "2026-12-16",
    title: "初版",
    body: "上線渝北區商業用房司法拍賣資料庫。列表可搜尋與篩選，每筆標的有詳細頁。成交單價只統計拍成，確認一樓和房號推算分開，樣本未滿 5 筆會提示。建築面積明顯不合理的標的標成資料異常，不進入單價。資料以加密檔放在 GitHub Pages，瀏覽器輸入通行密碼後才解開。",
  },
];
const TYPE_COLORS = {
  "一樓獨立臨街商鋪": "#e8a838",
  "一樓商鋪（臨街/底商待確認）": "#f2c14e",
  "商場內部商鋪": "#e7a3b8",
  "多樓層商鋪": "#c7b0ea",
  "三樓以上商鋪": "#6eb0e0",
  "樓層未確認": "#d98b8b",
  "寫字樓": "#7fd1c7",
  "其他資產": "#8fd18a",
};
const FALLBACK = ["#f0a06a", "#c7b0ea", "#8fd18a", "#e7a3b8"];
const TITLES = {
  list: "拍賣資料庫",
  stats: "統計分析",
  investigate: "待調查",
  relist: "疑似重拍",
  guide: "使用說明",
  history: "版本紀錄",
  item: "標的",
};

const state = {
  site: null,
  route: "list",
  id: "",
  filters: { q: "", type: "", status: "", dataStatus: "" },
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

function typeColor(type, index = 0) {
  return TYPE_COLORS[type] || FALLBACK[index % FALLBACK.length];
}

function norm(value) {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, "");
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

function badge(text, kind) {
  return h("span", { class: "badge badge-" + kind, text });
}

function statusBadge(status) {
  const kind = status === "拍成" || status === "正常" ? "ok"
    : status === "人工複核" ? "wait"
    : status === "待確認" ? "amber"
    : "muted";
  return badge(status, kind);
}

function dataBadge(item) {
  const status = item.data_status;
  const kind = status === "正常" ? "ok" : status === "人工複核" ? "wait" : "amber";
  return badge(status, kind);
}

function parseRoute() {
  const raw = (location.hash || "#/").replace(/^#/, "");
  const path = raw.startsWith("/") ? raw : "/" + raw;
  const parts = path.split("/").filter(Boolean);
  if (parts[0] === "item" && parts[1]) return { route: "item", id: decodeURIComponent(parts[1]) };
  const map = {
    stats: "stats",
    investigate: "investigate",
    relist: "relist",
    guide: "guide",
    history: "history",
  };
  return { route: map[parts[0]] || "list", id: "" };
}

function matches(item, ignoreType = false) {
  const needle = norm(state.filters.q);
  if (needle && !String(item.search || "").includes(needle)) return false;
  if (!ignoreType && state.filters.type && item.asset_type !== state.filters.type) return false;
  if (state.filters.status && item.status !== state.filters.status) return false;
  if (state.filters.dataStatus === "資料異常") return item.anomaly;
  if (state.filters.dataStatus && item.data_status !== state.filters.dataStatus) return false;
  return true;
}

function setActiveTab() {
  const current = state.route === "item" ? "list" : state.route;
  for (const link of document.querySelectorAll(".tabs a")) {
    const on = link.dataset.route === current;
    link.classList.toggle("active", on);
    if (on) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  const title = state.route === "item" && state.site?.details?.[state.id]
    ? state.site.details[state.id].title
    : TITLES[state.route] || "拍賣資料庫";
  document.title = title + "｜星鴻拍賣資料庫";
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

function entryCard(item) {
  return h("a", { class: "entry", href: "#/item/" + encodeURIComponent(item.id) }, [
    h("div", { class: "entry-top" }, [
      h("span", { class: "qid", text: item.id }),
      h("span", { class: "badges" }, [
        statusBadge(item.status),
        dataBadge(item),
        item.anomaly ? badge("資料異常", "bad") : null,
        item.relist_group ? badge(item.relist_group, "muted") : null,
      ]),
    ]),
    h("h2", { class: "qtext", text: item.title }),
    h("div", { class: "row-sub" }, [
      h("span", { class: "pill", text: item.asset_type }),
      h("span", { class: "pill", text: item.stage }),
    ]),
    h("p", { class: "snippet", text: [item.address, item.court].filter(Boolean).join(" · ") || "—" }),
    h("p", { class: "metrics" }, [
      h("span", { text: item.price_label + " " + item.price_text }),
      h("span", { text: "單價 " + item.unit_text }),
      h("span", { text: "評估比 " + item.ratio_text }),
    ]),
    h("p", { class: "metrics quiet" }, [
      h("span", { text: "樓層 " + item.floor_label }),
      h("span", { text: "面積 " + item.area_text }),
      h("span", { text: "結束 " + (item.end_date || "—") }),
    ]),
  ]);
}

function paintEntry(card, item) {
  const pill = card.querySelector(".pill");
  if (pill) pill.style.boxShadow = "inset 3px 0 0 " + typeColor(item.asset_type);
}

function reviewCard(item) {
  const card = h("a", { class: "entry", href: "#/item/" + encodeURIComponent(item.id) }, [
    h("div", { class: "entry-top" }, [
      h("span", { class: "qid", text: item.id }),
      h("span", { class: "badges" }, [
        statusBadge(item.status),
        h("span", { class: "pill", text: item.asset_type }),
      ]),
    ]),
    h("h2", { class: "qtext", text: item.title }),
    h("p", { class: "metrics" }, [
      h("span", { text: item.price_label + " " + item.price_text }),
      h("span", { text: "單價 " + item.unit_text }),
      h("span", { text: "評估比 " + item.ratio_text }),
    ]),
    h("p", { class: "metrics quiet" }, [
      h("span", { text: "樓層 " + item.floor_label }),
      h("span", { text: "面積 " + item.area_text }),
      h("span", { text: "結束 " + (item.end_date || "—") }),
    ]),
    item.unconfirmed ? h("p", { class: "snippet", text: "尚未確認：" + item.unconfirmed }) : null,
    item.flags ? h("p", { class: "snippet", text: item.flags }) : null,
  ]);
  return card;
}

function priceCard(block) {
  const facts = [
    ["平均", block.avg_text],
    ["中位數", block.median_text],
    ["最高", block.high_text],
    ["最低", block.low_text],
    ["P25", block.p25_text],
    ["P75", block.p75_text],
  ];
  const priced = (block.priced || []).map((item) => h("li", {}, [
    h("a", { href: "#/item/" + encodeURIComponent(item.id), text: item.title }),
    h("span", { text: item.unit_text + " · " + item.floor_label }),
  ]));
  const members = (block.members || []).map((item) => h("li", {}, [
    h("a", { href: "#/item/" + encodeURIComponent(item.id), text: item.title }),
    h("span", { text: [item.status, item.asset_type, item.floor_label, item.unit_text].filter(Boolean).join(" · ") }),
  ]));
  return h("article", { class: "card price-card" }, [
    h("h3", { text: block.label }),
    block.note ? h("p", { class: "note", text: block.note }) : null,
    h("p", { class: "metrics quiet" }, [
      h("span", { text: block.total + " 場" }),
      h("span", { text: "拍成 " + block.sold }),
      h("span", { text: "流標 " + block.failed }),
      h("span", { text: "拍成率 " + block.rate_text }),
    ]),
    h("div", { class: "stat-grid" }, facts.map(([label, value]) => h("div", {}, [
      h("span", { text: label }),
      h("strong", { text: value }),
    ]))),
    h("p", { class: "note", text: "成交單價樣本 " + block.samples + " 筆" + (block.sold_without_unit > 0 ? "，另有 " + block.sold_without_unit + " 筆拍成沒有可用單價" : "") + "。" }),
    block.warning ? h("p", { class: "warn", text: block.warning }) : null,
    priced.length ? h("details", { class: "fold" }, [
      h("summary", { text: "計入單價的拍成標的" }),
      h("ul", { class: "mini-list" }, priced),
    ]) : null,
    members.length ? h("details", { class: "fold" }, [
      h("summary", { text: "這一組全部標的（" + members.length + "）" }),
      h("ul", { class: "mini-list" }, members),
    ]) : null,
  ]);
}

function renderList(page) {
  const focus = document.activeElement;
  const focusLabel = focus && page.contains(focus)
    ? (focus.matches("input") ? "search" : focus.getAttribute("aria-label"))
    : "";
  const caret = focus && focus.matches && focus.matches("input") ? focus.selectionStart : null;
  const { meta, items } = state.site;
  const needle = norm(state.filters.q);
  const typeCounts = new Map();
  for (const item of items) {
    if (!matches(item, true)) continue;
    typeCounts.set(item.asset_type, (typeCounts.get(item.asset_type) || 0) + 1);
  }
  const totals = {
    all: items.length,
    sold: items.filter((item) => item.status === "拍成").length,
    failed: items.filter((item) => item.status === "流標").length,
    investigate: items.filter((item) => item.investigate).length,
    groups: new Set(items.map((item) => item.relist_group).filter(Boolean)).size,
  };
  const filtered = items.filter((item) => matches(item));
  const filtersClear = !state.filters.status && !state.filters.type && !state.filters.dataStatus && !needle;

  const search = h("input", {
    type: "search",
    value: state.filters.q,
    placeholder: "搜尋編號、標題、地址、法院或小區",
    "aria-label": "搜尋編號、標題、地址、法院或小區",
    enterkeyhint: "search",
    oninput: (event) => {
      state.filters.q = event.target.value;
      render();
    },
  });
  const typeSelect = h("select", {
    "aria-label": "資產類型",
    onchange: (event) => {
      state.filters.type = event.target.value;
      render();
    },
  }, [
    h("option", { value: "", text: "所有類型" }),
    ...meta.type_order.map((name) => h("option", { value: name, text: name, selected: state.filters.type === name || null })),
  ]);
  const statusSelect = h("select", {
    "aria-label": "拍賣結果",
    onchange: (event) => {
      state.filters.status = event.target.value;
      render();
    },
  }, [
    h("option", { value: "", text: "所有結果" }),
    h("option", { value: "拍成", text: "拍成", selected: state.filters.status === "拍成" || null }),
    h("option", { value: "流標", text: "流標", selected: state.filters.status === "流標" || null }),
  ]);
  const dataSelect = h("select", {
    "aria-label": "資料狀態",
    onchange: (event) => {
      state.filters.dataStatus = event.target.value;
      render();
    },
  }, [
    h("option", { value: "", text: "所有狀態" }),
    ...DATA_STATUSES.map((name) => h("option", { value: name, text: name, selected: state.filters.dataStatus === name || null })),
  ]);

  function toggleStatus(next) {
    state.filters.status = state.filters.status === next ? "" : next;
    render();
  }

  const entries = filtered.map((item) => {
    const card = entryCard(item);
    paintEntry(card, item);
    return card;
  });

  page.replaceChildren(h("div", { class: "wrap" }, [
    h("section", { class: "card filters" }, [
      h("div", { class: "filter-row" }, [search]),
      h("div", { class: "filter-actions" }, [typeSelect, statusSelect, dataSelect]),
      h("p", { class: "sync", text: "資料時間：" + meta.generated_at_text + "。" + meta.scope_text }),
      meta.anomaly_count > 0
        ? h("p", { class: "sync", text: meta.anomaly_count + " 筆面積或單價不合理，已標成資料異常，不計入單價。" })
        : null,
    ]),
    h("div", { class: "stats" }, [
      h("button", {
        type: "button",
        class: "stat" + (filtersClear ? " active" : ""),
        onclick: () => {
          state.filters = { q: "", type: "", status: "", dataStatus: "" };
          render();
        },
      }, [h("div", { class: "label", text: "全部標的" }), h("div", { class: "num", text: String(totals.all) })]),
      h("button", {
        type: "button",
        class: "stat" + (state.filters.status === "拍成" ? " active" : ""),
        onclick: () => toggleStatus("拍成"),
      }, [h("div", { class: "label", text: "拍成" }), h("div", { class: "num", text: String(totals.sold) })]),
      h("button", {
        type: "button",
        class: "stat" + (state.filters.status === "流標" ? " active" : ""),
        onclick: () => toggleStatus("流標"),
      }, [h("div", { class: "label", text: "流標" }), h("div", { class: "num", text: String(totals.failed) })]),
      h("a", { class: "stat", href: "#/investigate" }, [
        h("div", { class: "label", text: "待調查" }),
        h("div", { class: "num", text: String(totals.investigate) }),
      ]),
      h("a", { class: "stat", href: "#/relist" }, [
        h("div", { class: "label", text: "疑似重拍" }),
        h("div", { class: "num" }, [String(totals.groups), h("span", { class: "unit", text: " 組" })]),
      ]),
    ]),
    h("div", { class: "stats-cat" }, meta.type_order.map((name, index) => h("button", {
      type: "button",
      class: "stat small" + (state.filters.type === name ? " active" : ""),
      onclick: () => {
        state.filters.type = state.filters.type === name ? "" : name;
        render();
      },
    }, [
      h("div", { class: "label", text: name }),
      h("div", { class: "num", text: String(typeCounts.get(name) || 0) }),
    ]))),
    h("p", { class: "count-line", text: "符合 " + filtered.length + " 筆" }),
    filtered.length === 0 ? h("p", { class: "empty", text: "沒有符合的標的。" }) : null,
    h("div", { class: "entries" }, entries),
  ]));

  page.querySelectorAll(".stats-cat .stat").forEach((button, index) => {
    const name = meta.type_order[index];
    button.style.boxShadow = "inset 3px 0 0 " + typeColor(name, index);
  });
  const nextFocus = focusLabel === "search"
    ? page.querySelector("input[type='search']")
    : focusLabel
      ? page.querySelector("select[aria-label='" + focusLabel + "']")
      : null;
  if (nextFocus) {
    nextFocus.focus();
    if (caret != null && nextFocus.setSelectionRange) nextFocus.setSelectionRange(caret, caret);
  }
}

function renderStats(page) {
  const { meta, stats } = state.site;
  page.replaceChildren(h("div", { class: "wrap" }, [
    h("header", { class: "page-head" }, [
      h("h1", { text: "統計分析" }),
      h("p", { class: "lead", text: "成交單價、中位數和分位數只用拍成，流標價格不混進來。資料異常的面積和單價也不計。金額四捨五入到元。某一組樣本未滿 5 筆會標出來，只能當參考，不能當成行情。" }),
      h("p", { class: "sync", text: "資料時間：" + meta.generated_at_text + "。" + meta.scope_text }),
    ]),
    priceCard(stats.overview),
    h("h2", { class: "section-title", text: "資產類型" }),
    h("p", { class: "note", text: "分類沿用資料裡的資產類型。「一樓商鋪」裡面有些樓層只是房號推算，單價仍只統計該類型的拍成案件。確認過的一樓在下面另列。" }),
    h("div", { class: "price-grid" }, stats.by_type.map((block) => priceCard(block))),
    h("h2", { class: "section-title", text: "一樓" }),
    h("p", { class: "note", text: "只有產權登記樓層就是 1，才叫一樓。從房號推算的標成推算，單獨成組，不併進確認一樓的成交單價。" }),
    h("div", { class: "stack" }, stats.first_floor.map((block) => priceCard(block))),
  ]));
}

function renderInvestigate(page) {
  const items = state.site.items.filter((item) => item.investigate);
  const insufficient = state.site.items.filter((item) => item.insufficient);
  page.replaceChildren(h("div", { class: "wrap" }, [
    h("header", { class: "page-head" }, [
      h("h1", { text: "待調查" }),
      h("p", { class: "lead", text: "待調查是價格看起來有吸引力，但樓層、租金或租約還沒確認的標的，不能當成已經符合條件。" }),
    ]),
    h("section", {}, [
      h("h2", { class: "section-title", text: "待調查名單" }),
      h("p", { class: "note", text: "共 " + items.length + " 筆。條件還沒核完，不要直接拿去下決定。" }),
      h("div", { class: "entries" }, items.map((item) => reviewCard(item))),
    ]),
    h("section", {}, [
      h("h2", { class: "section-title", text: "資料不足" }),
      h("p", { class: "note", text: "這 " + insufficient.length + " 筆連篩選條件都還缺資料，跟待調查分開看。" }),
      h("div", { class: "entries" }, insufficient.map((item) => reviewCard(item))),
    ]),
  ]));
}

function renderRelist(page) {
  const groups = state.site.relist;
  const total = groups.reduce((sum, group) => sum + group.items.length, 0);
  page.replaceChildren(h("div", { class: "wrap" }, [
    h("header", { class: "page-head" }, [
      h("h1", { text: "疑似重拍" }),
      h("p", { class: "lead", text: "疑似重拍是同一處物件的多次拍賣。同一組由早到晚排列。" }),
      h("p", { class: "note", text: "共 " + groups.length + " 組、" + total + " 場。" }),
    ]),
    h("div", { class: "stack" }, groups.map((group) => h("article", { class: "card price-card" }, [
      h("h3", { text: group.group }),
      h("p", { class: "qtext", text: group.items[0]?.title || "" }),
      group.note ? h("p", { class: "note", text: group.note }) : null,
      h("ol", { class: "chain" }, group.items.map((item) => h("li", {}, [
        h("a", { href: "#/item/" + encodeURIComponent(item.id), text: item.stage + " · " + item.status }),
        h("span", { text: item.end_date + " · " + item.price_label + " " + item.price_text }),
      ]))),
    ]))),
  ]));
}

function renderGuide(page) {
  const meta = state.site.meta;
  const sections = [
    ["怎麼找", "拍賣資料庫最上面可以搜編號、標題、地址、法院或小區。三個選單分別是資產類型、拍賣結果（拍成或流標）和資料狀態。點上面的數字卡或彩色分類卡，等於快速篩選。點一筆就進詳細頁。"],
    ["列表上的數字", "金額是人民幣，寫成 ¥。面積是平方米。沒有讀到的金額或面積寫「未揭露」，沒有讀到的文字寫「—」。缺值不會補 0。拍成顯示成交價，流標顯示流標價。評估比是拍賣價除以評估價。"],
    ["樓層", "只有產權登記樓層就是 1，才標成一樓。從房號推算出來的，後面會寫「推算」，例如「一樓（推算）」或「10樓（推算）」。樓層還沒確認的寫「—」，不會猜成一樓。資料裡的資產類型如果叫「一樓商鋪」，仍要看樓層那一欄是確認還是推算。"],
    ["統計分析", "成交單價只用拍成。流標再便宜也不會混進平均和中位數。每一組如果可用樣本不到 5 筆，會出現提醒，那個數字只能參考。確認一樓和推算一樓分開統計。"],
    ["待調查和疑似重拍", "待調查是價格看起來有吸引力，但樓層、租金或租約還沒核實，不能當成已經符合條件。疑似重拍是同一處物件拍了不只一次，一組裡由早到晚排好。資料不足的列在待調查頁下方，表示連篩選條件都還缺。"],
    ["資料異常", "有 " + meta.anomaly_count + " 筆的建築面積或單價明顯不合理，多半是把價格當成了平方米。這些標的會標「資料異常」，面積和單價不拿去算統計。編號 1082098229536 的面積原值 4,339,980 就是一筆價格。單價低於每平方米 50 元，或建築面積達到 2 萬平方米，也會這樣處理。"],
    ["詳細頁", "每一筆把拍賣、位置、樓層、面積、權屬、租約、複核和試算分開列。原始網址會開阿里拍賣的原頁。附件是原網站的檔案連結，圖片是原網站的縮圖。最下面是標的物屬性原文。收益試算是管線算出來的，不是公告條件。"],
    ["登入", "打開網站要先輸入通行密碼。密碼只在這台瀏覽器解開加密檔，不會上傳。右上角登出會清掉這次登入。密碼由管理員另外保管。"],
    ["資料會更新", "數字來自內部整理好的 auctions.json。換新檔之後在本機用環境變數裡的密碼重跑加密腳本，再提交加密檔。頁面上的資料時間會跟著變。做法寫在專案的 README。明文不要提交。"],
  ];
  page.replaceChildren(h("div", { class: "wrap" }, [
    h("article", { class: "card pad prose-page" }, [
      h("h1", { text: "使用說明" }),
      h("p", { class: "lead", text: "這裡看的是重慶渝北區商業用房的司法拍賣，範圍是結束日在 2026-11-16 以後，車位已經拿掉。這一版共 " + meta.record_count + " 筆，資料時間 " + meta.generated_at_text + "。" }),
      ...sections.flatMap(([title, body]) => [h("h2", { text: title }), h("p", { text: body })]),
    ]),
  ]));
}

function renderHistory(page) {
  const meta = state.site.meta;
  const commits = h("div", { class: "stack", id: "commits" }, [
    h("p", { class: "note", text: "正在讀取加密檔的提交紀錄…" }),
  ]);
  page.replaceChildren(h("div", { class: "wrap" }, [
    h("header", { class: "page-head" }, [
      h("h1", { text: "版本紀錄" }),
      h("p", { class: "lead", text: "目前載入的資料時間是 " + meta.generated_at_text + "，建置時間 " + meta.built_at_text + "。共 " + meta.record_count + " 筆，拍成 " + meta.sold_count + "、流標 " + meta.failed_count + "。" }),
    ]),
    h("div", { class: "stack" }, [
      h("article", { class: "card pad" }, [
        h("p", { class: "qid", text: "這一版資料" }),
        h("h2", { text: meta.generated_at_text }),
        h("p", { text: meta.scope_text }),
        h("p", { class: "note", text: "待調查 " + meta.investigate_count + " 筆，疑似重拍 " + meta.relist_group_count + " 組，資料異常 " + meta.anomaly_count + " 筆。" }),
      ]),
      ...HISTORY.map((entry) => h("article", { class: "card pad" }, [
        h("p", { class: "qid", text: entry.date }),
        h("h2", { text: entry.title }),
        h("p", { text: entry.body }),
      ])),
      h("article", { class: "card pad" }, [
        h("p", { class: "qid", text: "GitHub" }),
        h("h2", { text: "加密檔提交" }),
        h("p", { class: "note", text: "下面是 data/auctions.enc.json 的公開提交。內容仍是加密的，這份清單不含明文。" }),
        commits,
      ]),
    ]),
  ]));
  loadCommits(commits);
}

async function loadCommits(box) {
  try {
    const url = "https://api.github.com/repos/" + CONFIG.owner + "/" + CONFIG.repo + "/commits?path=" + encodeURIComponent(CONFIG.dataPath) + "&per_page=20";
    const response = await fetch(url, { headers: { accept: "application/vnd.github+json" } });
    if (!response.ok) throw new Error(String(response.status));
    const commits = await response.json();
    if (!Array.isArray(commits) || commits.length === 0) {
      box.replaceChildren(h("p", { class: "note", text: "還沒有讀到加密檔的提交。" }));
      return;
    }
    box.replaceChildren(...commits.map((commit) => {
      const date = commit.commit?.author?.date || "";
      const message = String(commit.commit?.message || "").split("\n")[0];
      const sha = String(commit.sha || "").slice(0, 7);
      return h("div", { class: "mini-list" }, [
        h("strong", { text: message || sha }),
        h("span", { text: [sha, date.slice(0, 10)].filter(Boolean).join(" · ") }),
      ]);
    }));
  } catch {
    box.replaceChildren(h("p", { class: "note", text: "現在讀不到 GitHub 上的提交紀錄。" }));
  }
}

function renderDetail(page) {
  const detail = state.site.details[state.id];
  if (!detail) {
    page.replaceChildren(h("div", { class: "wrap" }, [
      h("p", { class: "back-row" }, [h("a", { class: "btn sm", href: "#/", text: "返回列表" })]),
      h("p", { class: "empty", text: "找不到這筆標的。" }),
    ]));
    return;
  }
  const url = safeUrl(detail.url);
  const images = (detail.images || []).map(safeUrl).filter(Boolean);
  const attachments = (detail.attachments || []).filter((file) => safeUrl(file.url));
  page.replaceChildren(h("div", { class: "wrap" }, [
    h("p", { class: "back-row" }, [h("a", { class: "btn sm", href: "#/", text: "返回列表" })]),
    h("article", { class: "card detail" }, [
      h("div", { class: "entry-top" }, [
        h("span", { class: "qid", text: detail.id }),
        h("span", { class: "badges" }, [
          statusBadge(detail.status),
          statusBadge(detail.data_status),
          detail.anomaly ? badge("資料異常", "bad") : null,
          h("span", { class: "pill", text: detail.stage }),
        ]),
      ]),
      h("h1", { text: detail.title }),
      h("p", { class: "snippet static", text: [detail.address, detail.court, detail.community].filter(Boolean).join(" · ") }),
      h("div", { class: "fact-strip" }, [
        ["price", detail.price_label, detail.price_text],
        ["unit", "單價", detail.unit_text],
        ["ratio", "評估比", detail.ratio_text],
        ["floor", "樓層", detail.floor_label],
        ["area", "面積", detail.area_text],
        ["end", "結束", detail.end_date || "—"],
      ].map(([, label, value]) => h("div", {}, [h("span", { text: label }), h("strong", { text: value })]))),
      url
        ? h("p", { class: "link-row" }, [h("a", { class: "btn btn-primary sm", href: url, target: "_blank", rel: "noreferrer noopener", text: "原始網址" })])
        : h("p", { class: "note", text: "原始網址未揭露。" }),
      detail.anomaly_note ? h("p", { class: "banner bad", text: detail.anomaly_note }) : null,
      detail.flags ? h("p", { class: "banner", text: detail.flags }) : null,
      images.length ? h("section", { class: "section" }, [
        h("h2", { text: "圖片" }),
        h("div", { class: "thumbs" }, images.map((src, index) => h("a", { href: src, target: "_blank", rel: "noreferrer noopener" }, [
          h("img", { src, alt: detail.title + " 圖片 " + (index + 1), referrerpolicy: "no-referrer" }),
        ]))),
      ]) : null,
      ...(detail.sections || []).map((section) => h("section", { class: "section" }, [
        h("h2", { text: section.title }),
        section.title === "收益試算" ? h("p", { class: "note", text: "這一段是管線用價格試算的，不是公告上的成交條件。" }) : null,
        h("dl", { class: "kv" }, section.rows.map((row) => h("div", {}, [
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
        h("ul", { class: "mini-list" }, detail.relist.items.map((item) => h("li", {}, [
          item.id === detail.id
            ? h("strong", { text: item.title })
            : h("a", { href: "#/item/" + encodeURIComponent(item.id), text: item.title }),
          h("span", { text: [item.stage, item.status, item.end_date, item.price_label + " " + item.price_text].filter(Boolean).join(" · ") }),
        ]))),
      ]) : null,
      h("section", { class: "section" }, [
        h("h2", { text: "標的物屬性" }),
        (detail.raw_groups || []).length === 0
          ? h("p", { class: "note", text: "沒有讀到標的物屬性。" })
          : (detail.raw_groups || []).map((group) => h("div", { class: "raw-group" }, [
            h("h3", { text: group.section }),
            h("dl", { class: "kv" }, group.rows.map((row) => h("div", {}, [
              h("dt", { text: row.key }),
              h("dd", { text: row.value }),
            ]))),
          ])),
      ]),
    ]),
  ]));
}

function render() {
  if (!state.site) return;
  setActiveTab();
  window.scrollTo(0, 0);
  const page = $("page");
  if (state.route === "stats") renderStats(page);
  else if (state.route === "investigate") renderInvestigate(page);
  else if (state.route === "relist") renderRelist(page);
  else if (state.route === "guide") renderGuide(page);
  else if (state.route === "history") renderHistory(page);
  else if (state.route === "item") renderDetail(page);
  else renderList(page);
}

function dataUrl() {
  return new URL("../" + CONFIG.dataPath, import.meta.url);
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
    if (!site || !Array.isArray(site.items) || !site.details || !site.stats || !site.meta) {
      throw Object.assign(new Error("bad-format"), { code: "bad-format" });
    }
    state.site = site;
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

$("login-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const password = $("login-password").value;
  unlock(password);
});

$("logout-btn").addEventListener("click", () => {
  sessionStorage.removeItem(PASS_KEY);
  state.site = null;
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
const saved = sessionStorage.getItem(PASS_KEY) || "";
if (saved) unlock(saved);
