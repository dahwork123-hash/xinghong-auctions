import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { buildSite } from "./site-data.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const input = process.env.AUCTIONS_JSON || path.join(root, "data", "auctions.json");
const site = existsSync(input) ? buildSite(JSON.parse(readFileSync(input, "utf8"))) : null;

function check(name, fn) {
  test(name, { skip: site ? false : "set AUCTIONS_JSON to a local auctions.json; do not commit it" }, fn);
}

test("repository does not contain plaintext auction data", () => {
  assert.equal(existsSync(path.join(root, "data", "auctions.json")), false);
  assert.equal(existsSync(path.join(root, "data", "site.json")), false);
});

function block(label) {
  return site.stats.by_type.find((item) => item.label === label);
}

const ANOMALY_IDS = [
  "1082098229536",
  "1092376259402",
  "1093291666425",
  "1093293138560",
  "1093293150906",
  "1093293726926",
  "1093294430392",
  "1093295478526",
  "1093296770359",
  "1093892273077",
  "1094381021808",
  "1094381509025",
  "1094383613264",
  "1094385261617",
  "1094385305985",
  "1095447956060",
  "1095447984223",
  "1095449108823",
  "1095449416216",
];

check("counts match the source extract", () => {
  assert.equal(site.meta.record_count, 145);
  assert.equal(site.meta.sold_count, 15);
  assert.equal(site.meta.failed_count, 130);
  assert.equal(site.meta.investigate_count, 20);
  assert.equal(site.meta.insufficient_count, 2);
  assert.equal(site.meta.relist_group_count, 21);
  assert.equal(site.items.length, 145);
  assert.equal(Object.keys(site.details).length, 145);
  assert.equal(site.meta.generated_at, "2026-12-16T23:05:00+08:00");
});

check("asset-type totals and sold unit prices match the workbook", () => {
  const expect = {
    "其他資產": { total: 75, sold: 7, failed: 68, samples: 0 },
    "寫字樓": { total: 24, sold: 2, failed: 22, samples: 2, avg: 3926, median: 3926, high: 3989, low: 3864, p25: 3895, p75: 3957 },
    "一樓商鋪（臨街/底商待確認）": { total: 11, sold: 3, failed: 8, samples: 2, avg: 5129, median: 5129, high: 8956, low: 1302, p25: 3215, p75: 7043 },
    "一樓獨立臨街商鋪": { total: 2, sold: 1, failed: 1, samples: 1, avg: 21309, median: 21309, high: 21309, low: 21309, p25: 21309, p75: 21309 },
    "三樓以上商鋪": { total: 2, sold: 0, failed: 2, samples: 0 },
    "商場內部商鋪": { total: 2, sold: 0, failed: 2, samples: 0 },
    "多樓層商鋪": { total: 3, sold: 0, failed: 3, samples: 0 },
    "樓層未確認": { total: 26, sold: 2, failed: 24, samples: 1, avg: 5645, median: 5645, high: 5645, low: 5645, p25: 5645, p75: 5645 },
  };
  for (const [label, expected] of Object.entries(expect)) {
    const actual = block(label);
    assert.ok(actual, label);
    assert.equal(actual.total, expected.total, label);
    assert.equal(actual.sold, expected.sold, label);
    assert.equal(actual.failed, expected.failed, label);
    assert.equal(actual.samples, expected.samples, label);
    assert.equal(actual.warning != null, expected.samples < 5, label);
    for (const key of ["avg", "median", "high", "low", "p25", "p75"]) {
      assert.equal(actual[key], expected[key] ?? null, `${label} ${key}`);
    }
  }
});

check("overall sold unit prices use six samples and do not warn", () => {
  const overview = site.stats.overview;
  assert.equal(overview.samples, 6);
  assert.equal(overview.warning, null);
  assert.equal(overview.sold, 15);
  assert.equal(overview.avg, 7511);
  assert.equal(overview.median, 4817);
});

check("first floor is split and inferred floors stay out of the confirmed group", () => {
  const confirmed = site.stats.first_floor.find((item) => item.label === "確認一樓");
  const inferred = site.stats.first_floor.find((item) => item.label === "推算一樓");
  const conflict = site.stats.first_floor.find((item) => item.label === "樓層衝突的一樓");
  assert.equal(confirmed.total, 2);
  assert.equal(confirmed.sold, 0);
  assert.equal(confirmed.samples, 0);
  assert.ok(confirmed.warning);
  assert.equal(inferred.total, 18);
  assert.equal(inferred.sold, 6);
  assert.equal(inferred.samples, 3);
  assert.equal(inferred.median, 8956);
  assert.equal(inferred.low, 1302);
  assert.equal(inferred.high, 21309);
  assert.ok(inferred.warning);
  assert.equal(conflict.total, 1);
  assert.equal(conflict.samples, 0);
  const confirmedIds = new Set(confirmed.members.map((item) => item.id));
  const inferredIds = new Set(inferred.members.map((item) => item.id));
  for (const id of inferredIds) assert.equal(confirmedIds.has(id), false);
});

check("floor labels only say 一樓 when the registered floor is exactly 1", () => {
  for (const item of site.items) {
    if (item.floor_label.includes("一樓")) assert.equal(item.floor_registered, "1", item.id);
    if (item.floor_confidence === "推算" && item.floor_registered) {
      assert.match(item.floor_label, /（推算）$/, item.id);
    }
    if (item.floor_registered == null) assert.equal(item.floor_label, "—", item.id);
  }
  const confirmed = site.items.find((item) => item.id === "1086677237501");
  assert.equal(confirmed.floor_label, "一樓");
  const inferred = site.items.find((item) => item.id === "1093134955652");
  assert.equal(inferred.floor_label, "一樓（推算）");
  const upper = site.items.find((item) => item.id === "1101471323325");
  assert.equal(upper.floor_label, "10樓（推算）");
  assert.equal(upper.floor_label.includes("一樓"), false);
});

check("the known bad area and the other impossible areas are excluded from stats", () => {
  const ids = site.items.filter((item) => item.anomaly).map((item) => item.id).sort();
  assert.deepEqual(ids, [...ANOMALY_IDS].sort());
  const bad = site.details["1082098229536"];
  assert.equal(bad.area_text, "資料異常");
  assert.equal(bad.unit_text, "資料異常");
  assert.match(bad.anomaly_note, /4,339,980/);
  const areaRow = bad.sections.flatMap((section) => section.rows).find((row) => row.label === "建築面積");
  assert.equal(areaRow.value, "資料異常");
  const priced = new Set(site.stats.overview.priced.map((item) => item.id));
  for (const id of ANOMALY_IDS) assert.equal(priced.has(id), false);
  const office = site.items.find((item) => item.id === "1101467019207");
  assert.equal(office.anomaly, false);
  assert.equal(office.unit_text.startsWith("¥"), true);
});

check("missing measures are not shown as zero and every record has a detail", () => {
  for (const item of site.items) {
    assert.notEqual(item.price_text, "¥0");
    assert.notEqual(item.area_text, "0 ㎡");
    assert.equal(item.price_text.startsWith("¥"), true, item.id);
    assert.ok(site.details[item.id], item.id);
    const detail = site.details[item.id];
    assert.ok(detail.sections.length >= 8, item.id);
    if (detail.url) assert.match(detail.url, /^https?:\/\//);
    for (const image of detail.images) assert.match(image, /^https?:\/\//);
    for (const attachment of detail.attachments) assert.match(attachment.url, /^https?:\/\//);
  }
  const missingArea = site.items.find((item) => item.id === "1101864770061");
  assert.equal(missingArea.area_text, "未揭露");
  assert.equal(missingArea.unit_text, "未揭露");
  assert.equal(missingArea.floor_label, "—");
});

check("relist groups and the investigate list stay intact", () => {
  assert.equal(site.relist.length, 21);
  assert.equal(site.relist.reduce((sum, group) => sum + group.items.length, 0), 43);
  const group = site.relist.find((item) => item.group === "R009");
  assert.deepEqual(group.items.map((item) => item.status), ["流標", "拍成"]);
  assert.equal(site.details[group.items[1].id].relist.group, "R009");
  assert.equal(site.items.filter((item) => item.investigate).length, 20);
});
