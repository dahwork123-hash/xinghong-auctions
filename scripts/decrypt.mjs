import { readFile } from "node:fs/promises";
import { decryptJson } from "../js/crypto.js";

const args = process.argv.slice(2);
const stats = args.includes("--stats");
const file = args.find((arg) => !arg.startsWith("--"));
const password = process.env.XINGHONG_AUCTION_PASSWORD ?? "";

if (!file) {
  console.error("用法：XINGHONG_AUCTION_PASSWORD=… node scripts/decrypt.mjs [--stats] data/auctions.enc.json");
  process.exit(1);
}
if (!password) {
  console.error("請設定環境變數 XINGHONG_AUCTION_PASSWORD。不要把密碼寫進檔案或提交訊息。");
  process.exit(1);
}

let plain;
try {
  plain = await decryptJson(JSON.parse(await readFile(file, "utf8")), password);
} catch {
  console.error("無法解密（密碼不對，或檔案不是這個格式）。");
  process.exit(2);
}

if (!stats) {
  process.stdout.write(JSON.stringify(plain) + "\n");
  process.exit(0);
}

const items = Array.isArray(plain.items) ? plain.items : [];
const counts = {};
for (const item of items) counts[item.status] = (counts[item.status] || 0) + 1;
console.log("items", items.length);
console.log("status", JSON.stringify(counts));
console.log("anomaly", items.filter((item) => item.anomaly).length);
console.log("investigate", items.filter((item) => item.investigate).length);
console.log("relist groups", Array.isArray(plain.relist) ? plain.relist.length : 0);
