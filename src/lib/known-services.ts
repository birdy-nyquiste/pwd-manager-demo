// Local lookup table for common services. It runs in the browser, so tagging
// a well-known service never sends its name or domain anywhere.
import type { Suggestion } from "./tags";

type Entry = { domains: string[]; names: string[]; s: Suggestion };

const e = (
  domains: string[],
  names: string[],
  service: string,
  risk: string,
  money: string[],
  region: "domestic" | "international",
): Entry => ({ domains, names, s: { service: [service], risk: [risk], money, region: [region] } });

// Region is written relative to a home region of China; see suggestLocal().
const ENTRIES: Entry[] = [
  // Email & identity (root)
  e(["gmail.com", "google.com", "accounts.google.com"], ["gmail", "google"], "email_identity", "root", ["card_on_file"], "international"),
  e(["icloud.com", "apple.com", "appleid.apple.com"], ["apple id", "icloud", "apple"], "email_identity", "root", ["card_on_file"], "international"),
  e(["outlook.com", "live.com", "microsoft.com", "hotmail.com"], ["outlook", "microsoft", "hotmail"], "email_identity", "root", ["card_on_file"], "international"),
  e(["qq.com", "mail.qq.com"], ["qq邮箱", "qq mail", "qq"], "email_identity", "root", ["none"], "domestic"),
  e(["163.com", "126.com"], ["网易邮箱", "163邮箱", "126邮箱"], "email_identity", "root", ["none"], "domestic"),
  e(["proton.me", "protonmail.com"], ["proton"], "email_identity", "root", ["none"], "international"),
  e(["1password.com"], ["1password"], "email_identity", "root", ["recurring"], "international"),
  e(["bitwarden.com"], ["bitwarden"], "email_identity", "root", ["none"], "international"),
  // Banking
  e(["icbc.com.cn"], ["工商银行", "icbc"], "banking", "high", ["balance"], "domestic"),
  e(["cmbchina.com"], ["招商银行", "招行", "cmb"], "banking", "high", ["balance"], "domestic"),
  e(["ccb.com"], ["建设银行", "建行"], "banking", "high", ["balance"], "domestic"),
  e(["boc.cn"], ["中国银行", "中行"], "banking", "high", ["balance"], "domestic"),
  e(["abchina.com"], ["农业银行", "农行"], "banking", "high", ["balance"], "domestic"),
  e(["bankcomm.com"], ["交通银行"], "banking", "high", ["balance"], "domestic"),
  e(["chase.com"], ["chase"], "banking", "high", ["balance"], "international"),
  e(["bankofamerica.com"], ["bank of america"], "banking", "high", ["balance"], "international"),
  e(["hsbc.com", "hsbc.com.hk"], ["hsbc", "汇丰"], "banking", "high", ["balance"], "international"),
  e(["wise.com"], ["wise"], "banking", "high", ["balance"], "international"),
  // Payments
  e(["alipay.com"], ["支付宝", "alipay"], "payments", "high", ["balance", "card_on_file"], "domestic"),
  e(["pay.weixin.qq.com"], ["微信支付"], "payments", "high", ["balance", "card_on_file"], "domestic"),
  e(["paypal.com"], ["paypal"], "payments", "high", ["balance", "card_on_file"], "international"),
  e(["unionpay.com", "95516.com"], ["云闪付", "银联"], "payments", "high", ["card_on_file"], "domestic"),
  // Investing
  e(["futuhk.com", "futunn.com"], ["富途", "futu", "moomoo"], "investing", "high", ["balance"], "domestic"),
  e(["tigerbrokers.com", "itigerup.com"], ["老虎证券", "tiger brokers"], "investing", "high", ["balance"], "domestic"),
  e(["interactivebrokers.com"], ["interactive brokers", "ibkr"], "investing", "high", ["balance"], "international"),
  e(["robinhood.com"], ["robinhood"], "investing", "high", ["balance"], "international"),
  e(["coinbase.com"], ["coinbase"], "investing", "high", ["balance"], "international"),
  e(["binance.com"], ["binance", "币安"], "investing", "high", ["balance"], "international"),
  e(["eastmoney.com"], ["东方财富"], "investing", "high", ["balance"], "domestic"),
  // Social
  e(["weixin.qq.com", "wechat.com"], ["微信", "wechat"], "social", "root", ["balance", "card_on_file"], "domestic"),
  e(["weibo.com"], ["微博", "weibo"], "social", "medium", ["none"], "domestic"),
  e(["xiaohongshu.com"], ["小红书", "rednote"], "social", "medium", ["none"], "domestic"),
  e(["douyin.com"], ["抖音", "douyin"], "social", "medium", ["balance"], "domestic"),
  e(["zhihu.com"], ["知乎", "zhihu"], "social", "medium", ["none"], "domestic"),
  e(["x.com", "twitter.com"], ["twitter", "x"], "social", "medium", ["none"], "international"),
  e(["instagram.com"], ["instagram"], "social", "medium", ["none"], "international"),
  e(["facebook.com"], ["facebook"], "social", "medium", ["none"], "international"),
  e(["whatsapp.com"], ["whatsapp"], "social", "medium", ["none"], "international"),
  e(["telegram.org"], ["telegram"], "social", "medium", ["none"], "international"),
  e(["linkedin.com"], ["linkedin", "领英"], "social", "medium", ["none"], "international"),
  e(["reddit.com"], ["reddit"], "social", "low", ["none"], "international"),
  e(["discord.com"], ["discord"], "social", "medium", ["none"], "international"),
  // Shopping
  e(["taobao.com", "tmall.com"], ["淘宝", "天猫", "taobao"], "shopping", "medium", ["card_on_file"], "domestic"),
  e(["jd.com"], ["京东", "jd"], "shopping", "medium", ["card_on_file"], "domestic"),
  e(["pinduoduo.com", "yangkeduo.com"], ["拼多多", "pinduoduo"], "shopping", "medium", ["card_on_file"], "domestic"),
  e(["amazon.com", "amazon.cn", "amazon.co.jp"], ["amazon", "亚马逊"], "shopping", "medium", ["card_on_file"], "international"),
  e(["ebay.com"], ["ebay"], "shopping", "medium", ["card_on_file"], "international"),
  e(["xianyu.com", "goofish.com"], ["闲鱼"], "shopping", "medium", ["balance"], "domestic"),
  // Food & drink
  e(["meituan.com"], ["美团", "meituan"], "food_drink", "medium", ["card_on_file"], "domestic"),
  e(["ele.me"], ["饿了么", "eleme"], "food_drink", "medium", ["card_on_file"], "domestic"),
  e(["dianping.com"], ["大众点评"], "food_drink", "low", ["none"], "domestic"),
  e(["starbucks.com", "starbucks.com.cn"], ["starbucks", "星巴克"], "food_drink", "low", ["balance"], "international"),
  e(["luckincoffee.com"], ["瑞幸", "luckin"], "food_drink", "low", ["card_on_file"], "domestic"),
  e(["heytea.com"], ["喜茶", "heytea"], "food_drink", "low", ["none"], "domestic"),
  e(["ubereats.com"], ["uber eats"], "food_drink", "medium", ["card_on_file"], "international"),
  e(["doordash.com"], ["doordash"], "food_drink", "medium", ["card_on_file"], "international"),
  // Travel
  e(["ctrip.com", "trip.com"], ["携程", "ctrip", "trip.com"], "travel", "medium", ["card_on_file"], "domestic"),
  e(["12306.cn"], ["12306", "铁路12306"], "travel", "medium", ["none"], "domestic"),
  e(["didiglobal.com", "xiaojukeji.com"], ["滴滴", "didi"], "travel", "medium", ["card_on_file"], "domestic"),
  e(["uber.com"], ["uber"], "travel", "medium", ["card_on_file"], "international"),
  e(["airbnb.com"], ["airbnb", "爱彼迎"], "travel", "medium", ["card_on_file"], "international"),
  e(["booking.com"], ["booking"], "travel", "medium", ["card_on_file"], "international"),
  e(["amap.com"], ["高德", "amap"], "travel", "low", ["none"], "domestic"),
  // Entertainment
  e(["netflix.com"], ["netflix", "网飞"], "entertainment", "low", ["card_on_file", "recurring"], "international"),
  e(["spotify.com"], ["spotify"], "entertainment", "low", ["card_on_file", "recurring"], "international"),
  e(["youtube.com"], ["youtube"], "entertainment", "low", ["recurring"], "international"),
  e(["bilibili.com"], ["哔哩哔哩", "b站", "bilibili"], "entertainment", "low", ["recurring"], "domestic"),
  e(["iqiyi.com"], ["爱奇艺", "iqiyi"], "entertainment", "low", ["recurring"], "domestic"),
  e(["v.qq.com"], ["腾讯视频"], "entertainment", "low", ["recurring"], "domestic"),
  e(["youku.com"], ["优酷"], "entertainment", "low", ["recurring"], "domestic"),
  e(["music.163.com"], ["网易云音乐"], "entertainment", "low", ["recurring"], "domestic"),
  e(["y.qq.com"], ["qq音乐"], "entertainment", "low", ["recurring"], "domestic"),
  e(["disneyplus.com"], ["disney+", "disney plus"], "entertainment", "low", ["card_on_file", "recurring"], "international"),
  // Gaming
  e(["steampowered.com", "steamcommunity.com"], ["steam"], "gaming", "medium", ["balance", "card_on_file"], "international"),
  e(["epicgames.com"], ["epic games"], "gaming", "medium", ["card_on_file"], "international"),
  e(["playstation.com"], ["playstation", "psn"], "gaming", "medium", ["card_on_file", "recurring"], "international"),
  e(["nintendo.com"], ["nintendo", "任天堂"], "gaming", "medium", ["card_on_file"], "international"),
  e(["mihoyo.com", "hoyoverse.com"], ["米哈游", "mihoyo", "hoyoverse"], "gaming", "medium", ["card_on_file"], "domestic"),
  // Work & productivity
  e(["notion.so", "notion.com"], ["notion"], "work", "medium", ["recurring"], "international"),
  e(["slack.com"], ["slack"], "work", "medium", ["none"], "international"),
  e(["feishu.cn", "larksuite.com"], ["飞书", "lark"], "work", "medium", ["none"], "domestic"),
  e(["dingtalk.com"], ["钉钉", "dingtalk"], "work", "medium", ["none"], "domestic"),
  e(["zoom.us"], ["zoom"], "work", "low", ["recurring"], "international"),
  e(["dropbox.com"], ["dropbox"], "work", "medium", ["recurring"], "international"),
  e(["claude.ai", "anthropic.com"], ["claude", "anthropic"], "work", "medium", ["card_on_file", "recurring"], "international"),
  e(["openai.com", "chatgpt.com"], ["chatgpt", "openai"], "work", "medium", ["card_on_file", "recurring"], "international"),
  // Developer & cloud
  e(["github.com"], ["github"], "developer", "high", ["card_on_file"], "international"),
  e(["gitlab.com"], ["gitlab"], "developer", "high", ["none"], "international"),
  e(["vercel.com"], ["vercel"], "developer", "high", ["card_on_file", "recurring"], "international"),
  e(["aws.amazon.com"], ["aws", "amazon web services"], "developer", "high", ["card_on_file", "recurring"], "international"),
  e(["cloud.google.com"], ["google cloud", "gcp"], "developer", "high", ["card_on_file", "recurring"], "international"),
  e(["aliyun.com", "alibabacloud.com"], ["阿里云", "aliyun"], "developer", "high", ["card_on_file", "recurring"], "domestic"),
  e(["cloud.tencent.com"], ["腾讯云"], "developer", "high", ["card_on_file", "recurring"], "domestic"),
  e(["cloudflare.com"], ["cloudflare"], "developer", "high", ["card_on_file"], "international"),
  // Telecom & utilities
  e(["10086.cn"], ["中国移动", "china mobile"], "telecom_utilities", "root", ["recurring"], "domestic"),
  e(["10010.com", "chinaunicom.com"], ["中国联通"], "telecom_utilities", "root", ["recurring"], "domestic"),
  e(["189.cn"], ["中国电信"], "telecom_utilities", "root", ["recurring"], "domestic"),
  // Government
  e(["gov.cn"], ["个人所得税", "个税", "社保", "公积金", "政务"], "government", "high", ["none"], "domestic"),
  e(["irs.gov"], ["irs"], "government", "high", ["none"], "international"),
  // Health
  e(["keep.com", "gotokeep.com"], ["keep"], "health", "low", ["recurring"], "domestic"),
  e(["strava.com"], ["strava"], "health", "low", ["recurring"], "international"),
  e(["jd.com/health", "jdh.com"], ["京东健康"], "health", "medium", ["card_on_file"], "domestic"),
  // Education
  e(["coursera.org"], ["coursera"], "education", "low", ["recurring"], "international"),
  e(["duolingo.com"], ["duolingo", "多邻国"], "education", "low", ["recurring"], "international"),
  e(["icourse163.org"], ["中国大学mooc"], "education", "low", ["none"], "domestic"),
];

/**
 * Look up a service by domain first (exact or parent domain), then by name.
 * Regions in the table assume a home country of China, so they are only
 * returned when `homeIsChina` is true; otherwise region is left to AI or the user.
 */
export function suggestLocal(name: string, domain: string, homeIsChina: boolean): Suggestion | null {
  const n = name.trim().toLowerCase();
  let hit: Entry | undefined;
  if (domain) {
    hit = ENTRIES.find((x) => x.domains.some((d) => domain === d || domain.endsWith(`.${d}`)));
  }
  if (!hit && n) {
    hit = ENTRIES.find((x) => x.names.some((k) => n === k || (k.length >= 2 && n.includes(k))));
  }
  if (!hit && n) {
    // Generic keyword fallbacks for names that only describe the type.
    if (/银行|bank/.test(n)) return { service: ["banking"], risk: ["high"], money: ["balance"] };
    if (/证券|基金|broker|securities/.test(n)) return { service: ["investing"], risk: ["high"], money: ["balance"] };
    if (/保险|insurance/.test(n)) return { service: ["insurance"], risk: ["high"], money: ["recurring"] };
  }
  if (!hit) return null;
  const s: Suggestion = { ...hit.s };
  if (!homeIsChina) delete s.region;
  return s;
}
