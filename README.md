# 星鴻拍賣資料庫

重慶阿里拍賣商業用房資料庫，是一個靜態網站，放在 GitHub Pages。登入後預設看純資產交易，可切換司法拍賣（渝北對照）或全部合併。畫面分三區：區域 × 資產類型 × 樓層 × 租約、拍賣公司、參考資料庫。

網站：<https://dahwork123-hash.github.io/xinghong-auctions/>

儲存庫：<https://github.com/dahwork123-hash/xinghong-auctions>

若網站顯示 404，到這個儲存庫的 Settings → Pages，Build and deployment 的 Source 選 **GitHub Actions**，再到 Actions 把「Deploy GitHub Pages」重新跑一次。

## 登入

打開網站會先看到「請輸入通行密碼」。密碼只在瀏覽器裡用來解密，不會寫進這個儲存庫，也不要寫進提交訊息。

通行密碼由管理員以密鑰 `XINGHONG_AUCTION_PASSWORD` 保管。右上角「登出」會清掉這個分頁記住的密碼。

## 資料是加密的

`data/auctions.enc.json` 不是明文。儲存庫和 Git 歷史裡都沒有 `auctions.json`、`site.json`，也沒有從它們整理出來的明文。

每個檔案是一個 JSON 信封：

| 欄位 | 意義 |
| --- | --- |
| `format` | `xinghong-auction-enc-v1` |
| `kdf` / `hash` | PBKDF2、SHA-256 |
| `iterations` | PBKDF2 迭代次數 |
| `cipher` | AES-GCM（256 位元金鑰） |
| `salt` | Base64，16 bytes |
| `iv` | Base64，12 bytes |
| `ciphertext` | Base64。WebCrypto 的 AES-GCM 輸出，認證標籤接在密文後面 |

金鑰由通行密碼以 PBKDF2-HMAC-SHA-256 衍生。沒有 additional authenticated data。每次加密都會換新的 salt 和 IV。

## 換一批資料

新檔沿用 `auctions.json` 的形狀：最外層有 `generated_at`、`district`、`scope`、`records`。把密碼放在環境變數，不要寫進指令列參數：

```bash
export XINGHONG_AUCTION_PASSWORD='通行密碼'
node scripts/refresh.mjs /path/to/auctions.json
```

腳本在記憶體裡整理列表、詳細頁、統計、待調查和疑似重拍，寫出 `data/auctions.enc.json`，並立刻解密核對筆數。它不會把明文複製進這個儲存庫。

接著只提交加密檔並推送：

```bash
git add data/auctions.enc.json
git commit -m "更新拍賣加密資料"
git push
```

本機要看統計可以解密，輸出不要提交：

```bash
node scripts/decrypt.mjs --stats data/auctions.enc.json
node scripts/decrypt.mjs data/auctions.enc.json > /tmp/auctions.plain.json
```

有一份本地明文時可以跑測試。沒有明文時，資料測試會略過，加密格式測試仍會跑：

```bash
AUCTIONS_JSON=/path/to/auctions.json npm test
```

## 顯示規則

- 成交單價只統計拍成。流標價格不進平均、中位數或分位數。
- 樣本未滿 5 筆，統計頁會提示不宜當成行情。
- 產權登記樓層正好是 1，才標「一樓」。房號推算的樓層標「推算」，確認一樓和推算一樓分開統計。
- 單價低於每平方米 50 元，或建築面積達到 2 萬平方米，標成資料異常，不進單價。編號 `1082098229536` 的面積 4,339,980 是價格，不是平方米。
- 缺值留空，不填 0。
