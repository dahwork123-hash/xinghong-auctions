import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { buildSite } from "../scripts/site-data.mjs";
import {
  filterItems,
  filterQuad,
  moneyOrDash,
  perSqm,
  rateText,
  rentLine,
  sourceItems,
  yieldText,
} from "../js/view-model.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("committed envelope is v2 ciphertext, not plaintext", () => {
  const bytes = readFileSync(path.join(root, "data", "auctions.enc.json"));
  const digest = createHash("sha256").update(bytes).digest("hex");
  assert.equal(digest, "fc8d415c89992bbc7cffe9190ef1873afcb0198f01d7d5a00909c4b3f4af4d94");
  const blob = JSON.parse(bytes.toString("utf8"));
  assert.equal(blob.format, "xinghong-auction-enc-v1");
  assert.equal(blob.kdf, "PBKDF2");
  assert.equal(blob.hash, "SHA-256");
  assert.equal(blob.cipher, "AES-GCM");
  const text = bytes.toString("utf8");
  for (const marker of ['"records"', '"items"', '"details"', '"title"', "未揭露"]) {
    assert.equal(text.includes(marker), false, marker);
  }
});

test("v2 fields and metrics pass through, and unknown money stays null", () => {
  const site = buildSite({
    generated_at: "2026-12-17T10:00:00+08:00",
    district: "渝北區",
    scope: "測試",
    meta: {
      default_source_type: "zc",
      coverage_notice: "覆蓋說明",
      counts: { zc: 1, sf: 1 },
    },
    metrics: {
      zc: { overall: { total: 1, sold: 1 }, section1: { by_district: [] }, section2_agencies: [] },
      sf: { overall: { total: 1, sold: 0 }, section1: {}, section2_agencies: [] },
      all: { overall: { total: 2 }, section1: {}, section2_agencies: [] },
    },
    records: [
      {
        item_id: "zc1",
        title: "純資產商鋪",
        status: "拍成",
        source_type: "zc",
        source_label: "純資產交易",
        district: "九龍坡區",
        address: "楊家坪步行街",
        agency: "甲拍賣",
        consignor: "甲委託",
        lease_status: "已出租",
        is_rental_listing: false,
        floor_group: "非一樓",
        is_first_floor: false,
        floor_registered: "3",
        floor_confidence: "確認",
        sold_unit_price: 12000,
        failed_open_unit_price: null,
        monthly_rent: null,
        rent_per_sqm_month: null,
        gross_yield: 0.09,
        yield_is_estimated: true,
        bid_count: 4,
        building_area: 80,
        current_price: 960000,
        record: {
          商品ID: "zc1",
          完整標題: "純資產商鋪",
          拍賣結果: "拍成",
          拍賣價格: 960000,
          建築面積: 80,
          產權登記樓層: "3",
          樓層確認度: "確認",
          詳細地址: "楊家坪步行街",
          行政區: "九龍坡區",
        },
      },
      {
        item_id: "sf1",
        title: "司法一樓",
        status: "流標",
        source_type: "sf",
        source_label: "司法拍賣",
        district: "渝北區",
        address: "金開大道",
        agency: "乙拍賣",
        lease_status: "未知",
        is_rental_listing: false,
        floor_group: "一樓",
        is_first_floor: true,
        floor_registered: "1",
        floor_confidence: "確認",
        monthly_rent: 0,
        rent_per_sqm_month: 0,
        gross_yield: 0,
        building_area: 40,
        record: {
          商品ID: "sf1",
          拍賣結果: "流標",
          產權登記樓層: "1",
          樓層確認度: "確認",
          建築面積: 40,
          詳細地址: "金開大道",
        },
      },
    ],
  });

  assert.equal(site.meta.v2.default_source_type, "zc");
  assert.equal(site.meta.v2.coverage_notice, "覆蓋說明");
  assert.equal(site.metrics.zc.overall.total, 1);
  assert.equal(site.metrics.sf.overall.sold, 0);
  assert.equal(site.metrics.all.overall.total, 2);

  const zc = site.items.find((item) => item.id === "zc1");
  const sf = site.items.find((item) => item.id === "sf1");
  assert.equal(zc.source_type, "zc");
  assert.equal(zc.address, "楊家坪步行街");
  assert.equal(zc.district, "九龍坡區");
  assert.equal(zc.agency, "甲拍賣");
  assert.equal(zc.monthly_rent, null);
  assert.equal(zc.rent_per_sqm_month, null);
  assert.equal(zc.gross_yield, 0.09);
  assert.equal(zc.yield_is_estimated, true);
  assert.equal(zc.floor_label.includes("一樓"), false);
  assert.equal(sf.floor_label, "一樓");
  assert.equal(sf.floor_registered, "1");
  assert.equal(sf.monthly_rent, null);
  assert.equal(sf.rent_per_sqm_month, null);
  assert.equal(site.details.zc1.source_type, "zc");
  assert.equal(site.details.zc1.address, "楊家坪步行街");

  assert.equal(moneyOrDash(null), "—");
  assert.equal(moneyOrDash(0), "—");
  assert.equal(perSqm(null), "—");
  assert.equal(rentLine(zc), "9.0% 推算");
  assert.equal(rentLine(sf), "—");
  assert.equal(rentLine(sf).includes("0"), false);
  assert.equal(yieldText(0.09), "9.0%");
  assert.equal(yieldText(null), "—");
  assert.equal(rateText(0.25), "25.0%");

  assert.deepEqual(sourceItems(site.items, "zc").map((item) => item.id), ["zc1"]);
  assert.equal(filterItems(site.items, { q: "楊家坪" }).length, 1);
  assert.equal(filterItems(site.items, { agency: "乙拍賣", lease: "未知", floor: "一樓" })[0].id, "sf1");
  assert.equal(filterItems(sourceItems(site.items, "zc"), { district: "渝北區" }).length, 0);
  const quad = [
    { district: "渝北區", asset_type: "商鋪", floor_group: "1樓", lease_status: "有租約", label: "渝北區 × 商鋪 × 1樓 × 有租約" },
    { district: "渝北區", asset_type: "辦公", floor_group: "非1樓", lease_status: "無租約" },
    { district: "巴南區", asset_type: "商鋪", floor_group: "樓層未明", lease_status: "未知" },
  ];
  assert.equal(filterQuad(quad, { district: "渝北區", assetType: "商鋪", floor: "1樓", lease: "有租約" }).length, 1);
  assert.equal(filterQuad(quad, { floor: "樓層未明" })[0].district, "巴南區");
  assert.equal(filterItems([{ floor_group: "1樓", lease_status: "有租約", search: "" }], { floor: "1樓", lease: "有租約" }).length, 1);
});
