export const SOURCES = [
  ["zc", "純資產交易"],
  ["sf", "司法拍賣（渝北對照）"],
  ["all", "全部合併"],
];

export const FLOORS = ["1樓", "非1樓", "樓層未明"];
export const LEASES = ["有租約", "無租約", "未知"];
export const ASSET_TYPES = ["商鋪", "辦公", "商業公寓", "酒店", "其他用房", "租賃權", "其他資產"];
export const DISTRICTS = ["渝北區", "沙坪壩區", "九龍坡區", "巴南區"];

export function orderedOptions(preferred, rows, key) {
  const present = new Set((rows || []).map((row) => row[key]).filter(Boolean));
  const ordered = preferred.filter((value) => present.has(value));
  for (const value of present) if (!ordered.includes(value)) ordered.push(value);
  return ordered;
}

export function filterQuad(rows, filters = {}) {
  return (rows || []).filter((row) => {
    if (filters.district && row.district !== filters.district) return false;
    if (filters.assetType && row.asset_type !== filters.assetType) return false;
    if (filters.floor && row.floor_group !== filters.floor) return false;
    if (filters.lease && row.lease_status !== filters.lease) return false;
    return true;
  });
}

export const DIMENSIONS = [
  ["by_district_class_type", "行政區 × 資產大類 × 資產類型"],
  ["by_district_lease", "行政區 × 有無帶租約"],
  ["by_lease_status", "有無帶租約"],
  ["by_district", "行政區小計"],
  ["by_floor_group", "樓層分組"],
  ["by_asset_class", "資產大類"],
  ["by_asset_type", "資產類型"],
];

const GROUPED_DIMENSIONS = new Set(["by_district_class_type", "by_district_lease"]);
const LABEL_KEYS = ["district", "asset_class", "asset_type", "lease_status", "floor_group"];

export function groupNumber(value, digits) {
  const sign = value < 0 ? "-" : "";
  const fixed = Math.abs(Number(value)).toFixed(digits);
  const [whole, fraction] = fixed.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return sign + grouped + (digits ? `.${fraction}` : "");
}

export function finiteOrNull(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function moneyOrDash(value) {
  const number = finiteOrNull(value);
  if (number == null || number === 0) return "—";
  const rounded = Math.round(number * 100) / 100;
  const digits = Math.abs(rounded - Math.round(rounded)) < 1e-8 ? 0
    : Math.abs(rounded * 10 - Math.round(rounded * 10)) < 1e-6 ? 1
    : 2;
  return "¥" + groupNumber(rounded, digits);
}

export function perSqm(value) {
  const text = moneyOrDash(value);
  return text === "—" ? text : text + "/㎡";
}

export function perSqmMonth(value) {
  const text = moneyOrDash(value);
  return text === "—" ? text : text + "/㎡/月";
}

export function yieldText(value) {
  const number = finiteOrNull(value);
  if (number == null || number === 0) return "—";
  return groupNumber(number * 100, 1) + "%";
}

export function rateText(value) {
  const number = finiteOrNull(value);
  if (number == null) return "—";
  const fraction = number > 1 ? number / 100 : number;
  return groupNumber(fraction * 100, 1) + "%";
}

export function rateFraction(value) {
  const number = finiteOrNull(value);
  if (number == null) return null;
  return number > 1 ? number / 100 : number;
}

export function countOrDash(value) {
  if (value == null || value === "") return "—";
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  const digits = Math.abs(number - Math.round(number)) < 1e-8 ? 0 : 1;
  return groupNumber(number, digits);
}

export function statView(stat) {
  if (stat == null || stat === "") {
    return { n: null, mean: null, median: null, max: null, min: null, warning: null };
  }
  if (typeof stat !== "object") {
    return { n: null, mean: finiteOrNull(stat), median: finiteOrNull(stat), max: null, min: null, warning: null };
  }
  return {
    n: finiteOrNull(stat.n),
    mean: finiteOrNull(stat.mean),
    median: finiteOrNull(stat.median),
    max: finiteOrNull(stat.max),
    min: finiteOrNull(stat.min),
    warning: stat.warning || null,
  };
}

export function lowSample(stat) {
  const view = statView(stat);
  return (view.n != null && view.n < 5) || Boolean(view.warning);
}

export function sourceItems(items, source) {
  const list = Array.isArray(items) ? items : [];
  if (!source || source === "all") return list.slice();
  return list.filter((item) => item.source_type === source);
}

export function metricsFor(site, source) {
  const metrics = site && site.metrics && typeof site.metrics === "object" ? site.metrics : {};
  const key = source || "zc";
  return metrics[key] || { overall: {}, section1: {}, section2_agencies: [] };
}

export function dimensionChoices(section1) {
  const raw = section1 && section1.dimensions;
  if (!Array.isArray(raw) || raw.length === 0) {
    return DIMENSIONS.map(([key, label]) => ({ key, label }));
  }
  return raw.map((entry, index) => {
    if (typeof entry === "string") {
      const known = DIMENSIONS.find(([key]) => key === entry);
      return { key: entry, label: known ? known[1] : entry };
    }
    const key = entry.key || entry.id || entry.field || DIMENSIONS[index]?.[0];
    const label = entry.label || entry.title || entry.name || key;
    return key ? { key, label } : null;
  }).filter(Boolean);
}

export function asRows(value) {
  if (Array.isArray(value)) return value.filter((row) => row && typeof row === "object");
  if (value && typeof value === "object") {
    return Object.entries(value).map(([key, row]) => (
      row && typeof row === "object" ? { label: row.label || key, ...row } : { label: key, value: row }
    ));
  }
  return [];
}

export function rowHeading(row) {
  if (!row || typeof row !== "object") return "—";
  if (row.label) return String(row.label);
  const parts = LABEL_KEYS.map((key) => row[key]).filter((value) => value != null && value !== "");
  return parts.join(" · ") || "—";
}

export function groupsRows(dimension) {
  return GROUPED_DIMENSIONS.has(dimension);
}

export function norm(value) {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, "");
}

export function filterItems(items, filters = {}) {
  const query = norm(filters.q);
  return (items || []).filter((item) => {
    if (query) {
      const blob = item.search || norm([item.id, item.title, item.address, item.agency, item.district, item.consignor, item.community, item.court].filter(Boolean).join(" "));
      const extra = norm([item.address, item.title, item.agency, item.district, item.consignor].filter(Boolean).join(" "));
      if (!String(blob).includes(query) && !extra.includes(query)) return false;
    }
    if (filters.district && item.district !== filters.district) return false;
    if (filters.assetClass && item.asset_class !== filters.assetClass) return false;
    if (filters.assetType && item.asset_type !== filters.assetType) return false;
    if (filters.status === "其他") {
      if (item.status === "拍成" || item.status === "流標") return false;
    } else if (filters.status && item.status !== filters.status) return false;
    if (filters.lease && item.lease_status !== filters.lease) return false;
    if (filters.floor && item.floor_group !== filters.floor) return false;
    if (filters.rental === "only" && item.is_rental_listing !== true) return false;
    if (filters.rental === "exclude" && item.is_rental_listing === true) return false;
    if (filters.agency && item.agency !== filters.agency) return false;
    return true;
  });
}

export function rentLine(item) {
  const parts = [];
  if (finiteOrNull(item.rent_per_sqm_month) > 0) parts.push(perSqmMonth(item.rent_per_sqm_month));
  else if (finiteOrNull(item.monthly_rent) > 0) parts.push(moneyOrDash(item.monthly_rent) + "/月");
  if (finiteOrNull(item.gross_yield) > 0) {
    parts.push(yieldText(item.gross_yield) + (item.yield_is_estimated ? " 推算" : ""));
  }
  return parts.length ? parts.join(" · ") : "—";
}

export function unitPriceLine(item) {
  if (item.is_rental_listing) {
    if (finiteOrNull(item.rental_annual_price) > 0) return "租賃權 " + moneyOrDash(item.rental_annual_price) + "/年";
    return "租賃權";
  }
  if (item.anomaly) return "資料異常";
  if (item.status === "拍成") return perSqm(item.sold_unit_price);
  if (item.status === "流標") return finiteOrNull(item.failed_open_unit_price) > 0 ? "開價 " + perSqm(item.failed_open_unit_price) : "—";
  return "—";
}

export function uniqueSorted(items, key) {
  const values = new Set();
  for (const item of items || []) {
    const value = item[key];
    if (value) values.add(String(value));
  }
  return [...values].sort((a, b) => a.localeCompare(b, "zh-Hant"));
}

export function joinField(value) {
  if (value == null || value === "") return "—";
  if (Array.isArray(value)) {
    const text = value.filter((part) => part != null && part !== "").join("、");
    return text || "—";
  }
  return String(value);
}

export function sortRows(rows, key, dir) {
  const sign = dir === "asc" ? 1 : -1;
  return rows.slice().sort((a, b) => {
    const av = a[key];
    const bv = b[key];
    const an = finiteOrNull(av);
    const bn = finiteOrNull(bv);
    if (an != null && bn != null) return (an - bn) * sign;
    if (an != null) return -1 * sign;
    if (bn != null) return 1 * sign;
    return String(av ?? "").localeCompare(String(bv ?? ""), "zh-Hant") * sign;
  });
}

export function sourceLabel(source) {
  return SOURCES.find(([key]) => key === source)?.[1] || "純資產交易";
}
