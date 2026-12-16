#!/usr/bin/env node
// Rebuild data/auctions.enc.json from an auctions.json file.
//
//   XINGHONG_AUCTION_PASSWORD=… node scripts/refresh.mjs /path/to/auctions.json
//
// The password is read only from the environment. Plaintext is not written.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decryptJson, encryptJson, FORMAT } from "../js/crypto.js";
import { buildSite } from "./site-data.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const input = process.argv[2];
const password = process.env.XINGHONG_AUCTION_PASSWORD ?? "";
const out = path.join(root, "data", "auctions.enc.json");

if (!input || !password) {
  console.error("用法：XINGHONG_AUCTION_PASSWORD=… node scripts/refresh.mjs /path/to/auctions.json");
  console.error("密碼只從環境變數讀。不要把密碼或明文寫進檔案、提交訊息。");
  process.exit(1);
}

const raw = JSON.parse(await readFile(input, "utf8"));
const site = buildSite(raw);
const blob = await encryptJson(site, password);
if (blob.format !== FORMAT) throw new Error("bad envelope");
const text = JSON.stringify(blob);
if (text.includes('"records"') || text.includes('"items"') || text.includes('"details"')) {
  throw new Error("refusing to write plaintext");
}
await mkdir(path.dirname(out), { recursive: true });
await writeFile(out, text + "\n");

const check = await decryptJson(JSON.parse(await readFile(out, "utf8")), password);
if (check.meta.record_count !== site.meta.record_count || !Array.isArray(check.items)) {
  console.error("加密後核對失敗。");
  process.exit(2);
}

console.log(`已加密 ${site.meta.record_count} 筆 → data/auctions.enc.json`);
console.log(`拍成 ${site.meta.sold_count}，流標 ${site.meta.failed_count}，資料異常 ${site.meta.anomaly_count}`);
console.log(`待調查 ${site.meta.investigate_count}，疑似重拍 ${site.meta.relist_group_count} 組`);
console.log("接著提交加密檔並推送。不要提交 auctions.json 或 site.json。");
