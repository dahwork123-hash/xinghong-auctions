// Turns a pipeline auctions.json into the single file the site reads.
// Display rules live here so the pages only render prepared text.

const AREA_ANOMALY_SQM = 20000;
const UNIT_ANOMALY_MAX = 50;
// This record's building_area is a price that was parsed as square metres.
const KNOWN_BAD_AREA = { "1082098229536": 4339980 };

const TYPE_ORDER = [
  "一樓獨立臨街商鋪",
  "一樓商鋪（臨街/底商待確認）",
  "商場內部商鋪",
  "多樓層商鋪",
  "三樓以上商鋪",
  "樓層未確認",
  "寫字樓",
  "其他資產",
];

const STAGE = new Map([
  ["一拍", "一拍"],
  ["二拍", "二拍"],
  ["变卖", "變賣"],
  ["變賣", "變賣"],
  ["再次拍卖", "再次拍賣"],
  ["再次拍賣", "再次拍賣"],
]);

const PAGE_STATUS = new Map([
  ["本场已流拍，无人出价！", "本場已流拍，無人出價"],
  ["本场已结束 ！", "本場已結束"],
  ["本场已结束！", "本場已結束"],
]);

const MONEY_KEYS = new Set([
  "起拍價", "當前價", "評估價", "成交價", "流標價格", "拍賣價格", "保證金",
  "月租金", "年租金", "歷史月租金", "預估月租金", "扣物業費後月租金",
  "目標回報率收購價", "10年月本息", "15年月本息", "20年月本息",
  "10年租金-本息差額", "15年租金-本息差額", "20年租金-本息差額", "區域中位價",
]);

const UNIT_KEYS = new Set(["每平方米單價", "每平方米月租金"]);
const AREA_KEYS = new Set(["建築面積", "套內面積"]);
const RATIO_KEYS = new Set([
  "拍賣價/評估價", "毛租金回報率", "毛租金回報率(扣物業費)",
  "低於區域中位價比例", "10年租金覆蓋率", "15年租金覆蓋率", "20年租金覆蓋率",
]);
const COUNT_KEYS = new Set([
  "出價次數", "圍觀次數", "報名人數", "設置提醒人數", "附件數", "區域中位價樣本數", "地鐵距離(米)",
]);

const SKIP_KEYS = new Set([
  "圖片", "公告及附件", "raw", "完整標題",
]);

const GROUPS = [
  ["拍賣", [
    "商品ID", "拍賣階段", "拍賣結果", "頁面狀態文字", "結束時間", "結束日期",
    "處置法院", "拍賣公司", "聯繫人", "聯繫電話", "原始網址",
    "保證金", "起拍價", "當前價", "評估價", "成交價", "流標價格", "拍賣價格", "拍賣價/評估價",
    "出價次數", "圍觀次數", "報名人數", "設置提醒人數",
  ]],
  ["位置", ["行政區", "商圈", "小區名稱", "詳細地址", "最近地鐵站", "地鐵距離(米)", "座標"]],
  ["樓層", ["樓層", "產權登記樓層", "樓層確認度", "樓層來源", "樓層原文", "房號推算樓層", "平街樓層(原文)"]],
  ["面積", ["建築面積", "每平方米單價", "面積備註", "建築面積來源", "建築面積候選值", "套內面積"]],
  ["權屬", [
    "權屬證明書號", "房屋用途", "權利性質", "產權年限(原文)", "土地使用權到期日", "產權剩餘年數",
    "抵押情況", "查封情況", "抵押查封(原文)", "稅費承擔方式", "稅費原文", "其他交易費用",
  ]],
  ["租約與租金", [
    "當前租賃情況", "租約分組", "使用/租賃(原文)", "承租商家", "租期起", "租約到期日",
    "租約已過期", "剩餘租期(年)", "月租金", "年租金", "租金來源/推算", "歷史月租金", "預估月租金",
    "租金含物業費", "扣物業費後月租金", "每平方米月租金", "毛租金回報率", "毛租金回報率(扣物業費)",
  ]],
  ["分類與複核", [
    "資產大類", "資產類型", "資料狀態", "車位", "車位判定依據", "待確認/人工複核原因", "篩選結果", "篩選條件結果",
    "未確認條件", "疑似重拍群組", "疑似重拍說明", "區域中位價", "區域中位價樣本數",
    "低於區域中位價比例", "中位價提示", "回報率分級", "目標回報率收購價",
  ]],
  ["收益試算", [
    "10年月本息", "10年租金-本息差額", "10年租金覆蓋率",
    "15年月本息", "15年租金-本息差額", "15年租金覆蓋率",
    "20年月本息", "20年租金-本息差額", "20年租金覆蓋率",
  ]],
  ["資料來源", ["爬取時間", "需AI辨識", "資料來源標記", "調查表標題", "列表狀態", "列表出價次數", "列表補值", "附件數", "範圍內"]],
];

const FIELD_LABELS = {
  拍賣網址: "原始網址",
  樓層: "樓層顯示",
  面積備註: "面積備註",
};

function groupNumber(value, digits) {
  const sign = value < 0 ? "-" : "";
  const fixed = Math.abs(value).toFixed(digits);
  const [whole, fraction] = fixed.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return sign + grouped + (digits ? `.${fraction}` : "");
}

function moneyDigits(value) {
  const rounded = Math.round(value * 100) / 100;
  if (Math.abs(rounded - Math.round(rounded)) < 1e-8) return 0;
  if (Math.abs(rounded * 10 - Math.round(rounded * 10)) < 1e-6) return 1;
  return 2;
}

export function formatMoney(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number === 0) return "未揭露";
  const digits = moneyDigits(number);
  return `¥${groupNumber(number, digits)}`;
}

export function formatUnit(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number === 0) return "未揭露";
  const digits = moneyDigits(number);
  return `¥${groupNumber(number, digits)}/㎡`;
}

export function formatArea(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number === 0) return "未揭露";
  const digits = moneyDigits(number);
  return `${groupNumber(number, digits)} ㎡`;
}

export function formatPercent(value, digits = 1) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return `${groupNumber(number * 100, digits)}%`;
}

export function roundYuan(value) {
  const scaled = Math.round(value * 1000) / 1000;
  return Math.round(scaled);
}

export function percentileInc(sorted, p) {
  if (!sorted.length) return null;
  if (sorted.length === 1) return sorted[0];
  const index = (sorted.length - 1) * p;
  const low = Math.floor(index);
  const high = Math.ceil(index);
  if (low === high) return sorted[low];
  const weight = index - low;
  return sorted[low] * (1 - weight) + sorted[high] * weight;
}

export function floorLabel(registered, confidence) {
  if (!registered || confidence === "未確認") return "—";
  const base = registered === "1" ? "一樓" : `${registered.replaceAll(",", "、")}樓`;
  if (confidence === "推算") return `${base}（推算）`;
  if (confidence === "衝突") return `${base}（樓層衝突）`;
  if (confidence === "確認") return base;
  return `${base}（${confidence}）`;
}

function stageText(value) {
  const text = value == null ? "" : String(value).trim();
  return STAGE.get(text) || text || "—";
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

function numberOrNull(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function positiveOrNull(value) {
  const number = numberOrNull(value);
  return number != null && number > 0 ? number : null;
}

function textOrNull(value) {
  if (value == null) return null;
  if (typeof value === "string") {
    const text = value.trim();
    return text ? text : null;
  }
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : null;
  if (typeof value === "boolean") return value ? "是" : "否";
  return null;
}

function yesNo(value) {
  if (value === true || value === 1 || value === "1" || value === "是") return "是";
  if (value === false || value === 0 || value === "0" || value === "否" || value === "非") return "否";
  return textOrNull(value);
}

function generatedAtText(iso) {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(String(iso || ""));
  if (!match) return iso ? String(iso) : "—";
  return `${match[1]} ${match[2]}（台北時間）`;
}

function taipeiNow() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (type) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}（台北時間）`;
}

function isAreaAnomaly(id, area, unit, flags) {
  if (KNOWN_BAD_AREA[id] != null && area === KNOWN_BAD_AREA[id]) return true;
  if (area != null && area >= AREA_ANOMALY_SQM) return true;
  if (unit != null && unit > 0 && unit < UNIT_ANOMALY_MAX) return true;
  return String(flags || "").includes("面積異常");
}

function anomalyNote(id) {
  if (id === "1082098229536") {
    return "建築面積原值 4,339,980 實為價格，不是平方米。這一筆標為資料異常，面積和單價不列入統計。";
  }
  return "建築面積或單價不合理，多半是把價格當成了面積。這一筆標為資料異常，面積和單價不列入統計。";
}

function searchBlob(parts) {
  return parts
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .replace(/\s+/g, "");
}

function statMoney(value) {
  return value == null ? "—" : `¥${groupNumber(value, 0)}/㎡`;
}

function priceBlock(label, items, extra = {}) {
  const sold = items.filter((item) => item.status === "拍成");
  const failed = items.filter((item) => item.status === "流標");
  const priced = sold.filter((item) => item.unit_value != null);
  const values = priced.map((item) => item.unit_value).sort((a, b) => a - b);
  const samples = values.length;
  const pick = (p) => (samples ? roundYuan(percentileInc(values, p)) : null);
  const avg = samples ? roundYuan(values.reduce((sum, value) => sum + value, 0) / samples) : null;
  const warning = samples === 0
    ? "沒有可計入的拍成單價。"
    : samples < 5
      ? `成交單價只有 ${samples} 筆，未滿 5 筆，僅供參考，不宜當成行情。`
      : null;
  return {
    label,
    note: extra.note ?? "",
    total: items.length,
    sold: sold.length,
    failed: failed.length,
    rate: items.length ? sold.length / items.length : null,
    rate_text: items.length ? formatPercent(sold.length / items.length, 1) : "—",
    samples,
    warning,
    avg,
    median: pick(0.5),
    high: samples ? roundYuan(values[samples - 1]) : null,
    low: samples ? roundYuan(values[0]) : null,
    p25: pick(0.25),
    p75: pick(0.75),
    avg_text: statMoney(avg),
    median_text: statMoney(pick(0.5)),
    high_text: statMoney(samples ? roundYuan(values[samples - 1]) : null),
    low_text: statMoney(samples ? roundYuan(values[0]) : null),
    p25_text: statMoney(pick(0.25)),
    p75_text: statMoney(pick(0.75)),
    priced: priced.map((item) => ({
      id: item.id,
      title: item.title,
      unit_text: item.unit_text,
      floor_label: item.floor_label,
      asset_type: item.asset_type,
    })),
    sold_without_unit: sold.length - priced.length,
    members: extra.members ?? null,
  };
}

function memberOf(item) {
  return {
    id: item.id,
    title: item.title,
    status: item.status,
    asset_type: item.asset_type,
    floor_label: item.floor_label,
    unit_text: item.unit_text,
    area_text: item.area_text,
    end_date: item.end_date,
    price_text: item.price_text,
  };
}

function formatField(key, rawValue, ctx) {
  if (key === "樓層") return ctx.floor_label;
  if (key === "面積備註") return ctx.anomaly ? ctx.anomaly_note : null;
  if (key === "建築面積" && ctx.anomaly) return "資料異常";
  if (key === "每平方米單價" && ctx.anomaly) return "資料異常";
  if (key === "原始網址") return ctx.url || "未揭露";
  if (key === "拍賣階段") return stageText(rawValue);
  if (key === "頁面狀態文字") {
    const text = textOrNull(rawValue);
    return (text && PAGE_STATUS.get(text)) || text || "—";
  }
  if (key === "車位" || key === "範圍內") {
    const mapped = yesNo(rawValue);
    return mapped || "—";
  }
  if (key === "建築面積候選值") return textOrNull(rawValue) || "—";

  if (MONEY_KEYS.has(key)) {
    if (rawValue == null || rawValue === "") return "未揭露";
    return formatMoney(rawValue);
  }
  if (UNIT_KEYS.has(key)) {
    if (rawValue == null || rawValue === "") return "未揭露";
    return formatUnit(rawValue);
  }
  if (AREA_KEYS.has(key)) {
    if (rawValue == null || rawValue === "") return "未揭露";
    return formatArea(rawValue);
  }
  if (RATIO_KEYS.has(key)) {
    if (rawValue == null || rawValue === "") return "—";
    const digits = key === "拍賣價/評估價" ? 1 : 2;
    return formatPercent(rawValue, digits);
  }
  if (COUNT_KEYS.has(key)) {
    if (rawValue == null || rawValue === "") return "—";
    const number = Number(rawValue);
    if (!Number.isFinite(number)) return textOrNull(rawValue) || "—";
    return groupNumber(number, 0);
  }
  const text = textOrNull(rawValue);
  return text || "—";
}

function sectionsFor(record, ctx) {
  const bag = { ...record, 樓層: ctx.floor_label, 面積備註: ctx.anomaly_note, 原始網址: ctx.url };
  return GROUPS.map(([title, keys]) => ({
    title,
    rows: keys.flatMap((key) => {
      if (key === "面積備註" && !ctx.anomaly) return [];
      const sourceKey = key === "原始網址" ? "拍賣網址" : key;
      const value = formatField(key, key === "樓層" || key === "面積備註" || key === "原始網址" ? bag[key] : record[sourceKey], ctx);
      if (value == null) return [];
      return [{ label: FIELD_LABELS[key] || key, value }];
    }),
  })).filter((section) => section.rows.length);
}

function normalizeRecord(raw) {
  const record = raw.record && typeof raw.record === "object" ? raw.record : {};
  const id = String(raw.item_id ?? record["商品ID"] ?? "").trim();
  const flags = textOrNull(raw.review_flags) || textOrNull(record["待確認/人工複核原因"]) || "";
  const areaRaw = positiveOrNull(raw.building_area ?? record["建築面積"]);
  const unitRaw = positiveOrNull(raw.unit_price ?? record["每平方米單價"]);
  const anomaly = isAreaAnomaly(id, areaRaw, unitRaw, flags);
  const registered = raw.floor_registered == null || raw.floor_registered === ""
    ? null
    : String(raw.floor_registered).trim();
  const confidence = textOrNull(raw.floor_confidence) || textOrNull(record["樓層確認度"]) || "未確認";
  const floor = floorLabel(registered, confidence);
  const status = textOrNull(raw.status) || textOrNull(record["拍賣結果"]) || "—";
  const price = positiveOrNull(record["拍賣價格"] ?? raw.current_price);
  const ratio = numberOrNull(record["拍賣價/評估價"]);
  const screen = textOrNull(record["篩選結果"]) || "";
  const url = safeUrl(raw.url || record["拍賣網址"]);
  const stage = stageText(raw.stage || record["拍賣階段"]);
  const dataStatus = textOrNull(record["資料狀態"]) || "待確認";
  const assetType = textOrNull(raw.asset_type) || textOrNull(record["資產類型"]) || "其他資產";
  const assetClass = textOrNull(raw.asset_class) || textOrNull(record["資產大類"]) || "";
  const title = textOrNull(raw.title) || textOrNull(record["完整標題"]) || id;
  const address = textOrNull(raw.address) || textOrNull(record["詳細地址"]) || "";
  const court = textOrNull(raw.court) || textOrNull(record["處置法院"]) || "";
  const community = textOrNull(raw.community) || textOrNull(record["小區名稱"]) || "";
  const business = textOrNull(record["商圈"]) || "";
  const endTime = textOrNull(raw.end_time) || textOrNull(record["結束時間"]) || "";
  const endDate = textOrNull(raw.end_date) || textOrNull(record["結束日期"]) || endTime.slice(0, 10);
  const note = anomaly ? anomalyNote(id) : null;
  const images = [];
  const seen = new Set();
  for (const image of raw.images || []) {
    const safe = safeUrl(typeof image === "string" ? image : image?.url);
    if (safe && !seen.has(safe)) {
      seen.add(safe);
      images.push(safe);
    }
  }
  const attachments = [];
  for (const attachment of raw.attachments || []) {
    const href = safeUrl(attachment?.url);
    const name = textOrNull(attachment?.name) || "附件";
    if (href) attachments.push({ name, url: href });
  }
  const rawGroups = [];
  const grouped = new Map();
  for (const row of raw.raw_attrs || []) {
    const section = textOrNull(row?.section) || "其他";
    const key = textOrNull(row?.attr_key);
    const value = textOrNull(row?.attr_value);
    if (!key || !value) continue;
    if (!grouped.has(section)) grouped.set(section, []);
    grouped.get(section).push({ key, value });
  }
  for (const [section, rows] of grouped) rawGroups.push({ section, rows });

  const ctx = { floor_label: floor, anomaly, anomaly_note: note, url };
  // v2 passthrough (source toggle, 3-section metrics). Missing values stay null, never 0.
  const v2 = {
    source_type: textOrNull(raw.source_type) || "sf",
    source_label: textOrNull(raw.source_label) || "司法拍賣",
    district: textOrNull(raw.district) || textOrNull(record["行政區"]),
    agency: textOrNull(raw.agency),
    consignor: textOrNull(raw.consignor),
    lease_status: textOrNull(raw.lease_status) || "未知",
    is_rental_listing: raw.is_rental_listing === true,
    floor_group: textOrNull(raw.floor_group) || "未確認",
    is_first_floor: raw.is_first_floor === true,
    sold_unit_price: anomaly ? null : positiveOrNull(raw.sold_unit_price),
    failed_open_unit_price: anomaly ? null : positiveOrNull(raw.failed_open_unit_price),
    rental_annual_price: positiveOrNull(raw.rental_annual_price),
    annual_rent: positiveOrNull(raw.annual_rent),
    monthly_rent: positiveOrNull(raw.monthly_rent),
    rent_per_sqm_month: positiveOrNull(raw.rent_per_sqm_month),
    gross_yield: positiveOrNull(raw.gross_yield),
    yield_is_estimated: raw.yield_is_estimated === true,
    bid_count: numberOrNull(raw.bid_count),
    viewer_count: numberOrNull(raw.viewer_count),
    apply_count: numberOrNull(raw.apply_count),
    building_area: anomaly ? null : areaRaw,
  };
  const item = {
    id,
    title,
    address,
    court,
    community,
    asset_type: assetType,
    asset_class: assetClass,
    status,
    stage,
    data_status: dataStatus,
    anomaly,
    screen,
    investigate: screen.startsWith("待調查"),
    insufficient: screen === "資料不足",
    relist_group: textOrNull(raw.relist_group) || textOrNull(record["疑似重拍群組"]),
    end_date: endDate,
    end_time: endTime,
    floor_registered: registered,
    floor_confidence: confidence,
    floor_label: floor,
    price_label: status === "拍成" ? "成交價" : "流標價",
    price_text: formatMoney(price),
    unit_value: anomaly ? null : unitRaw,
    unit_text: anomaly ? "資料異常" : formatUnit(unitRaw),
    ratio_text: ratio == null ? "—" : formatPercent(ratio, 1),
    area_text: anomaly ? "資料異常" : formatArea(areaRaw),
    flags,
    unconfirmed: textOrNull(record["未確認條件"]) || "",
    ...v2,
    search: searchBlob([
      id, title, address, court, community, business, assetType, stage, v2.agency, v2.district,
      textOrNull(raw.stage), textOrNull(record["詳細地址"]), textOrNull(record["完整標題"]),
    ]),
  };

  const detail = {
    id,
    title,
    url,
    status,
    stage,
    data_status: dataStatus,
    anomaly,
    anomaly_note: note,
    asset_type: assetType,
    address,
    court,
    community,
    floor_label: floor,
    price_label: item.price_label,
    price_text: item.price_text,
    unit_text: item.unit_text,
    ratio_text: item.ratio_text,
    area_text: item.area_text,
    end_date: endDate,
    end_time: endTime,
    flags,
    relist_group: item.relist_group,
    ...v2,
    sections: sectionsFor(record, ctx),
    attachments,
    images,
    raw_groups: rawGroups,
  };

  return { item, detail, relistNote: textOrNull(record["疑似重拍說明"]) || "" };
}

function compareEnd(a, b) {
  return (b.end_time || "").localeCompare(a.end_time || "") || b.id.localeCompare(a.id);
}

export function buildSite(raw) {
  if (!raw || !Array.isArray(raw.records)) {
    throw new Error("auctions.json 需要 records 陣列");
  }
  const built = [];
  const seen = new Set();
  for (const record of raw.records) {
    const row = normalizeRecord(record);
    if (!row.item.id || seen.has(row.item.id)) continue;
    seen.add(row.item.id);
    built.push(row);
  }
  built.sort((a, b) => compareEnd(a.item, b.item));

  const items = built.map((row) => row.item);
  const details = {};
  for (const row of built) details[row.item.id] = row.detail;

  const relistMap = new Map();
  for (const row of built) {
    const group = row.item.relist_group;
    if (!group) continue;
    if (!relistMap.has(group)) relistMap.set(group, []);
    relistMap.get(group).push(row);
  }
  const relist = [...relistMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([group, rows]) => {
      const ordered = [...rows].sort((a, b) => (a.item.end_time || "").localeCompare(b.item.end_time || ""));
      const note = ordered.map((row) => row.relistNote).find(Boolean) || "";
      const members = ordered.map((row) => ({
        id: row.item.id,
        title: row.item.title,
        stage: row.item.stage,
        status: row.item.status,
        end_date: row.item.end_date,
        price_label: row.item.price_label,
        price_text: row.item.price_text,
      }));
      for (const row of ordered) {
        details[row.item.id].relist = { group, note, items: members };
      }
      return { group, note, items: members };
    });

  const presentTypes = TYPE_ORDER.filter((type) => items.some((item) => item.asset_type === type));
  for (const item of items) {
    if (!presentTypes.includes(item.asset_type)) presentTypes.push(item.asset_type);
  }

  const byType = presentTypes.map((type) => {
    const group = items.filter((item) => item.asset_type === type);
    const assetClass = group.find((item) => item.asset_class)?.asset_class || "";
    return priceBlock(type, group, { note: assetClass });
  });

  const firstFloor = (confidence, label, note) => {
    const group = items.filter((item) => item.floor_registered === "1" && item.floor_confidence === confidence);
    return priceBlock(label, group, { note, members: group.map(memberOf) });
  };

  const site = {
    meta: {
      product: "星鴻拍賣資料庫",
      district: textOrNull(raw.district) || "渝北區",
      scope: textOrNull(raw.scope) || "結束時間≥2026-11-16，排除車位",
      scope_text: textOrNull(raw.meta?.coverage_notice) || "重慶渝北區商業用房。結束時間 ≥ 2026-11-16，已排除車位。",
      generated_at: textOrNull(raw.generated_at) || "",
      generated_at_text: generatedAtText(raw.generated_at),
      built_at_text: taipeiNow(),
      record_count: items.length,
      anomaly_count: items.filter((item) => item.anomaly).length,
      investigate_count: items.filter((item) => item.investigate).length,
      insufficient_count: items.filter((item) => item.insufficient).length,
      relist_group_count: relist.length,
      sold_count: items.filter((item) => item.status === "拍成").length,
      failed_count: items.filter((item) => item.status === "流標").length,
      type_order: presentTypes,
      ...(raw.meta && typeof raw.meta === "object" ? { v2: raw.meta } : {}),
    },
    ...(raw.metrics && typeof raw.metrics === "object" ? { metrics: raw.metrics } : {}),
    items,
    details,
    relist,
    stats: {
      overview: priceBlock("全區成交單價", items, {
        note: "單價只統計拍成，並且不含資料異常。場次仍是全部標的。流標價格不混入單價。",
      }),
      by_type: byType,
      first_floor: [
        firstFloor("確認", "確認一樓", "產權登記樓層就是 1，而且樓層確認度為確認。房號推算不算在這一組。"),
        firstFloor("推算", "推算一樓", "產權登記樓層是 1，但是從房號推算，尚未用調查表或公告確認。不併入確認一樓的成交單價。"),
        firstFloor("衝突", "樓層衝突的一樓", "資料裡同時出現不一致的樓層，不能當成確認一樓。"),
      ].filter((block) => block.total > 0),
    },
  };

  for (const item of site.items) {
    if (item.floor_label.includes("一樓") && item.floor_registered !== "1") {
      throw new Error(`樓層標錯：${item.id} ${item.floor_label}`);
    }
    if (item.anomaly && (item.area_text !== "資料異常" || item.unit_text !== "資料異常")) {
      throw new Error(`資料異常未標出：${item.id}`);
    }
    if (item.price_text === "¥0" || item.area_text === "0 ㎡" || item.unit_text.startsWith("¥0")) {
      throw new Error(`缺值被顯示成 0：${item.id}`);
    }
  }
  return site;
}
