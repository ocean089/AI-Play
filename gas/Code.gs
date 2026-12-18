/**
 * AiPlay 跨網段中繼伺服器（TURN）帳密發放
 *
 * 用 Cloudflare 的 TURN 服務（每月免費 1000 GB）。
 * 這支程式向 Cloudflare 換一組「暫時」的帳密給網頁使用，真正的金鑰只存在這裡，不會出現在網頁上。
 *
 * 設定步驟：
 * 1. 專案設定（齒輪）→ 指令碼屬性 → 新增兩個屬性：
 *      CF_TURN_KEY_ID     = Cloudflare TURN 金鑰的 Key ID
 *      CF_TURN_API_TOKEN  = Cloudflare TURN 金鑰的 API Token
 * 2. 部署 → 新增部署作業 → 類型選「網頁應用程式」
 *      執行身分：我
 *      誰可以存取：所有人
 * 3. 把部署後的網址（https://script.google.com/macros/s/.../exec）貼到 index.html 的 TURN_API。
 */

const TTL_SECONDS = 48 * 60 * 60;   // 帳密有效 48 小時（Cloudflare 上限）
const CACHE_SECONDS = 6 * 60 * 60;  // 同一組帳密重複使用 6 小時，避免每次都去跟 Cloudflare 要

function doGet() {
  const cache = CacheService.getScriptCache();
  let body = cache.get('ice');
  if (!body) {
    body = JSON.stringify({ iceServers: fetchIceServers_() });
    cache.put('ice', body, CACHE_SECONDS);
  }
  return ContentService.createTextOutput(body).setMimeType(ContentService.MimeType.JSON);
}

function fetchIceServers_() {
  const props = PropertiesService.getScriptProperties();
  const keyId = props.getProperty('CF_TURN_KEY_ID');
  const token = props.getProperty('CF_TURN_API_TOKEN');
  if (!keyId || !token) throw new Error('請先在指令碼屬性設定 CF_TURN_KEY_ID 和 CF_TURN_API_TOKEN');

  const res = UrlFetchApp.fetch(
    'https://rtc.live.cloudflare.com/v1/turn/keys/' + keyId + '/credentials/generate-ice-servers',
    {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + token },
      payload: JSON.stringify({ ttl: TTL_SECONDS }),
      muteHttpExceptions: true
    }
  );
  if (res.getResponseCode() >= 300) throw new Error('Cloudflare 回應錯誤：' + res.getContentText());

  const data = JSON.parse(res.getContentText());
  const list = Array.isArray(data.iceServers) ? data.iceServers : [data.iceServers];
  // 拿掉 :53 埠（瀏覽器常會擋），其他保留：含 UDP、TCP 與 443 的 TLS，學校防火牆比較容易通過
  return list.map(function (s) {
    const urls = [].concat(s.urls).filter(function (u) { return !/:53(\?|$)/.test(u); });
    return { urls: urls, username: s.username, credential: s.credential };
  });
}

/** 在編輯器按「執行」測試：看得到 turn: 開頭的網址就成功了 */
function testIce() {
  Logger.log(JSON.stringify(fetchIceServers_(), null, 2));
}
