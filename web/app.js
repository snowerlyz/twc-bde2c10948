/* 台股羅盤 前端（不需任何外部套件） */
"use strict";

// ====================================================================== 小工具
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const HZ = ["short", "mid", "long"];
const HZ_NAME = ["短期", "中期", "長期"];
const HZ_SPAN = ["約 1 週・5 個交易日", "約 1 個月・20 個交易日", "約 3 個月・60 個交易日"];
const HZ_SHORT = ["1 週", "1 個月", "3 個月"];
const hzTag = (i) => `${HZ_NAME[i]}<small class="hzt">${HZ_SHORT[i]}</small>`;
const hzFull = (i) => `${HZ_NAME[i]}（${HZ_SHORT[i]}）`;
function relInfo(r) {
  if (r == null) return { t: "—", c: "p-mid" };
  if (r >= 0.7) return { t: "高", c: "p-good" };
  if (r >= 0.4) return { t: "中", c: "p-mid" };
  return { t: "低", c: "p-bad" };
}
const HZ_DAYS = ["一週", "一個月", "三個月"];
const store = {
  get(k, d) { try { const v = localStorage.getItem("twc." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("twc." + k, JSON.stringify(v)); } catch { } },
};

function fmtPx(x) {
  if (x == null) return "—";
  const a = Math.abs(x);
  return x.toLocaleString("zh-TW", { minimumFractionDigits: a >= 1000 ? 0 : a >= 100 ? 1 : 2, maximumFractionDigits: a >= 1000 ? 0 : a >= 100 ? 1 : 2 });
}
function fmtPct(x, d = 2, sign = true) {
  if (x == null || isNaN(x)) return "—";
  const v = (x * 100).toFixed(d);
  return (sign && x > 0 ? "+" : "") + v + "%";
}
function fmtInt(x) {
  if (x == null) return "—";
  const a = Math.abs(x);
  if (a >= 1e8) return (x / 1e8).toFixed(1) + " 億";
  if (a >= 1e4) return (x / 1e4).toFixed(a >= 1e5 ? 0 : 1) + " 萬";
  return Math.round(x).toLocaleString("zh-TW");
}
function cls(x) { return x > 0 ? "up" : x < 0 ? "down" : "flat"; }
function arrow(x) { return x > 0 ? "▲" : x < 0 ? "▼" : ""; }
function chgHtml(x, d = 2) {
  if (x == null) return '<span class="flat">—</span>';
  return `<span class="${cls(x)}">${arrow(x)}${fmtPct(Math.abs(x), d, false)}</span>`;
}
function dayStr(d) { return d ? `${+d.slice(4, 6)}/${+d.slice(6, 8)}` : ""; }
function dayFull(d) { return d ? `${d.slice(0, 4)}/${d.slice(4, 6)}/${d.slice(6, 8)}` : ""; }
function labelOf(s) {
  if (s == null) return "資料不足";
  if (s >= 75) return "強烈看多"; if (s >= 60) return "偏多"; if (s > 40) return "中立"; if (s > 25) return "偏空"; return "強烈看空";
}
function pillClass(s) {
  if (s == null) return "p-mid";
  if (s >= 75) return "p-up2"; if (s >= 60) return "p-up1"; if (s > 40) return "p-mid"; if (s > 25) return "p-dn1"; return "p-dn2";
}
function pill(s, title) {
  return `<span class="pill ${pillClass(s)}" title="${esc(title || labelOf(s))}">${s == null ? "—" : Math.round(s)}</span>`;
}
function sbar(s) {
  if (s == null) return '<div class="sbar"><div class="track"></div><span class="v muted">—</span></div>';
  const v = Math.max(0, Math.min(100, s));
  const left = v >= 50 ? 50 : v, width = Math.abs(v - 50);
  return `<div class="sbar" title="${labelOf(s)}"><div class="track"><div class="fill ${v >= 50 ? "u" : "d"}" style="left:${left}%;width:${width}%"></div></div><span class="v">${Math.round(s)}</span></div>`;
}

// 名詞解釋
const GLOSS = {
  score: "分數 0～100，50 分代表看不出方向；越高越可能漲，越低越可能跌。75 分以上＝強烈看多，25 分以下＝強烈看空。分數綜合約 35 項指標：股價走勢、法人買賣、公司營收獲利、新聞消息，再加上大盤與美股等國際行情。短期看 1 週、中期看 1 個月、長期看 3 個月。",
  rel: "可信度＝最近分數準不準。每天會拿過去的分數和後來真正的漲跌對答案：最近常猜對，可信度就高；最近常猜錯，可信度就低，個股分數會自動往 50 靠攏；大盤分數則改以「過去一年大盤實際上漲的比例」為主。等它重新變準，可信度會自己回升。",
  tune: "模型每天收盤後會自我檢討：試好幾種做法（例如各項指標的比重要不要、要多快跟著最近表現調整），用過去一年的資料各模擬一遍，看哪一種猜得最準，就改用那一種。",
  recrule: "評價怎麼來：每天收盤後，先逐檔估計「跑贏大盤機率」，再看最近 60 個已揭曉交易日，機率最高（最低）30%、20%、10%、5%、2% 的股票之後跑贏（跑輸）加權指數的比例。有 60% 以上的就用最寬的那一種；沒有就用最準的一種，但至少要 55%，這些股票標「建議買／建議賣」。連 55% 都達不到時，不標建議，改把機率最高（最低）的一批標「相對看好／相對看淡」，並寫明準確度。成交太少或處置股一律中立。同樣的規則套在過去每一天（只用當時已知的資料），公開照做的實際成績。",
  link: "連動：用過去約 200 個交易日統計，國外市場前一晚的漲跌，和這個類股隔天漲跌的關係。「連動高」代表常常同方向一起動；數字是平均關係，個別日子可能完全不同。",
  news: "收集鉅亨網、Yahoo 股市的財經新聞，和公司在公開資訊觀測站發布的重大訊息，依標題用字判斷偏好消息（利多）還是壞消息（利空）。這是用關鍵字粗略判斷，可能看錯，重要消息請點開原文確認。",
  glob: "台股常跟著國外走：美國股市（特別是半導體類股）、台積電在美國的股價、美元匯率、美國利率。這些已經算進大盤分數。美股是前一晚的收盤價。",
  upprob: "依這檔股票自己的條件，用過去約 250 個交易日的實際結果估算，這段期間後上漲的機率。是過去的統計，不是保證。",
  beatprob: "跑贏大盤機率：依這檔股票自己的條件（綜合分數、和加權指數連動多高、近 3 個月比加權指數強或弱、成交金額），用過去約 250 個交易日的實際結果估算，這段期間後漲幅超過加權指數的機率。每檔各自計算，不是同一組共用一個數字。加權指數由台積電等大型股主導，過去兩年一般股票 3 個月後跑贏它的只有約 3 成，所以多數股票低於 50% 是正常的；拿來和「一般股票」比較，高出越多越好。",
  range: "過去分數差不多的股票，大部分（中間 6 成）的實際漲跌落在這個範圍。",
  rec: "推薦度：權證本身划不划算（價格、買賣價差、剩幾天到期、每天耗損多少、槓桿大小），加上股票本身看漲還是看跌，綜合打分。",
  quality: "權證條件分數（0～100）：只看這檔權證本身划不划算，不管股票會漲會跌。",
  money: "價內外：正數＝現在就有價值（價內），負數＝股價還要再漲（或跌）一段才有價值（價外）。稍微價外到剛好價平，通常最划算。",
  lev: "槓桿：股票漲 1%，這檔權證大約漲幾 %。",
  iv: "權證價格反推出的「預期波動」。跟股票實際的波動相比，越接近或越低，代表權證賣得越便宜。",
  spread: "買價和賣價差多少。越小越好；差太多，代表一買一賣就先虧在價差上。",
  theta: "什麼都沒變的情況下，權證每天光是時間經過就會少掉的價值。",
  days: "距離最後交易日還有幾天。少於 45 天時，權證價值掉得很快。",
  basis: "期貨價格減掉現貨（加權指數）。期貨比現貨高（正價差）通常代表市場比較樂觀，低（逆價差）比較保守；快到結算日時會趨近於零。",
  foi: "外資在台指期押多還是押空的淨口數。正數＝押漲，負數＝押跌；最近的變化方向比數字大小更重要。",
  pc: "選擇權裡「賭跌」的部位 ÷「賭漲」的部位。在台灣，這個比值偏高時，常被解讀為下方支撐較強。",
  dtscore: "當沖分數：依今天收盤後的資料，估計下一個交易日「開盤買、收盤賣」能賺錢的機會。",
  brief: "今日盤勢：開盤前的一句話預測與建議。方向來自隔夜美股（台積電 ADR 與費城半導體的平均漲跌）：2005 年起每天只用當時已知的資料估計台股當天收紅的機率，實測猜對約 6 成多，比一律猜漲準。再加上大跌風險等級，依事先定好的規則給建議。下午收盤後美股還沒開，所以只會先顯示風險，早上 7:35 左右才更新方向。這是統計參考，不是投資建議。",
  situ: "國內外情勢：國際（美股恐慌指數、美債利率、美元、油價、費城半導體、依國際新聞計算的地緣政治風險與美國經濟政策不確定指數）、國內（國發會景氣燈號、新台幣、台灣的地緣政治風險）與政治經濟新聞的主題熱度。每一項和過去一年（新聞指數是三年）比較，偏高或偏低時依常理標示偏有利或偏不利。2005 年以來的檢驗顯示這些情勢對之後大盤漲跌的預測力很弱，所以只用來了解背景，不拿來猜方向。",
  risk: "大跌風險：估計加權指數「5 個交易日內最低收盤比今天低 4% 以上」與「下個交易日跌 2% 以上」的機率。依據是加權指數 2000 年以來的每日收盤：近一個月波動、波動是否突然變大、離近 3 個月高點多遠、離季線多遠、最近幾天的漲跌；早上 7:35 美股收盤後，再加上隔夜的台積電 ADR 與費城半導體。每天只用當時已知的資料重新估計（walk-forward）。等級是今天的機率在過去二十年中的位置：後 50% 低、50%～75% 正常、75%～90% 偏高、前 10% 高。這是在估「風險有多大」，不是預測「會不會跌」：高風險的日子隔天平均漲跌接近 0，只是上下震盪變大；突然的消息（例如國際突發事件）在發生前通常看不出來。",
  events: "法規與重大消息：金管會、證交所、行政院的救市與交易規則（例如限空令、融資維持率），以及會帶動整個市場的重大消息（例如黃仁勳請辭、回任）。事件內容由每天盤後調校時依新聞整理，附上來源；「最近幾天的相關新聞」是自動從新聞標題找出來的，可能還沒整理進來。歷次限空令之後加權指數的走勢，用 2000 年起的加權指數日線自己計算（只有 5 次，每次原因不同，只當參考）。評價是用過去的價格、籌碼、財報算的，看不懂消息本身；重大消息帶動的行情裡，短期評價特別容易失準，所以會在這裡提醒。",
  crash: "大跌之後：加權指數最近 60 個交易日內出現「5 個交易日跌 10% 以上」或「20 個交易日跌 20% 以上」的急跌時才顯示。歷史數字來自 9 個市場（台灣、美國 S&P 500、那斯達克、日經、恆生、韓國、費城半導體、德國、英國）1927 年以來的日線：找出同級急跌，不同市場 45 天內同時發生算同一波，依「急跌前一年漲幅是否 30% 以上」分組，看之後一年怎麼走，並比較抱住、賣出等站回均線再買、賣一半、新資金一次買或分批的結果。定義與比較方式都在看結果前決定。指數不含股利、現金不計利息。這是歷史統計，不是預測，也不構成投資建議。",
  mktfc: "大盤預測：上漲機率由大盤模型的讀數和「歷史上漲比例」依模型最近準不準混合而來；歷史上漲比例以最近一年為主，再向加權指數二十多年來的長期比例收斂（只看最近一年會被大多頭或大空頭帶偏）。點數範圍：把過去二十多年每一段同樣長度的漲跌，依當時的波動大小換算成同一把尺，再乘上目前的波動大小，並調整到和上漲機率一致；「8 成機會落在」代表 10 次約有 8 次會在這個範圍內。期間內高點、低點看的是這段期間收盤價的最高與最低。都是統計推估，不保證。",
  paperpos: "未實現損益＝現在用現價賣掉、扣掉手續費和證交稅之後，比買進成本（含買進手續費）多或少多少。停損／停利：成交價碰到你設定的價格，就自動以當下的買一價送出賣單（之後一樣要排隊才成交）。",
  timing: "買賣時機的依據：把最近 250 個已揭曉交易日、排名前 5%（賣出看後 5%）的股票拿來比較四種做法——隔天開盤買或收盤前買 × 到期那天開盤賣或收盤賣——扣掉手續費和稅之後誰的平均報酬比較好。台股常見「開高走低」，所以多半是收盤前買、開盤賣比較好；每天都會用最新結果重算。另外也測過「回檔掛低價買」「固定停損停利」「移動停損」「評價變差就賣」，兩年回測平均都比單純持有到期差（停損停利會砍掉後來大漲的股票），所以沒有當成預設。",
  dtshape: "隔天走勢型態：依隔天的日 K（開盤→最高／最低→收盤）分成一路走高、一路走低、先漲後跌（衝高拉回）、先跌後漲（探底回升）、區間震盪五種。模型用今天收盤後已知的條件估每一種型態的機率，再用最近 100 個交易日、模型當時的預測對答案：只有某型態「預測到時真的出現」的比例，比一般情況高 10 個百分點以上、而且是 1.4 倍以上，才會對這個型態下預測；其他一律寫「沒把握，不預測」。只有日 K 資料、沒有分鐘資料，所以「先漲後跌」只代表全天高點明顯高於收盤，不保證高點一定在早盤。",
  dtrange: "高點／低點範圍：以隔天開盤價為基準，最高價大概會比開盤高多少、最低價大概會比開盤低多少。中間的數字是一半機會會超過的位置，括號是 8 成機會會落在的範圍；主要依據是這檔近 10 天的平均振幅，和過去 120 天條件相近股票的實際結果。下面附「約 X 元」是假設隔天平盤開出、用今天收盤價換算的，開盤若跳空要跟著調整。做多可把高點中間值當停利參考、低點範圍當停損參考（做空反過來）。",
  dtwin: "勝算＝扣掉手續費和稅之後，真的賺錢的機會。依這檔股票自己的各項當沖條件，用過去 60 個交易日、所有股票隔天的實際結果逐檔估算（每檔各自計算）。超過 50% 而且平均是賺的，才算有優勢。",
  dttp: "過去條件差不多的股票，隔天從開盤算起通常最多漲（跌）到哪裡，可以當停利參考。",
  dtsl: "過去條件差不多的股票，隔天從開盤算起通常最多反向走到哪裡，可以當停損參考。",
  oi: "未平倉：市場上還沒了結的期貨口數。價格上漲、未平倉也增加，代表有新資金進場。",
  prem: "折溢價＝ETF 市價比它實際持股價值（淨值）貴或便宜多少。溢價 1% 代表花 101 元買到價值 100 元的東西；溢價通常會慢慢回到 0，所以溢價大時買進比較吃虧。數字是證交所收盤時的預估淨值換算，只做提醒、不影響評價。",
};
function help(k) { return `<button class="help" type="button" data-help="${k}" aria-label="說明">?</button>`; }
document.addEventListener("click", (e) => {
  if (e.target.closest(".pop a")) { $$(".pop").forEach((p) => p.remove()); return; }
  if (e.target.closest(".pop")) return;
  const b = e.target.closest("[data-help],[data-term]");
  $$(".pop").forEach((p) => p.remove());
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const p = document.createElement("div");
  p.className = "pop";
  if (b.dataset.term) {
    const t = TERM[b.dataset.term];
    if (!t) return;
    p.classList.add("tpop");
    const site = (TERM._ch[t.id] || {}).kind === "site";
    p.innerHTML = `<span class="tp-k ${site ? "site" : ""}">${site ? "台股羅盤用法" : "股市知識"}</span><b>${esc(t.n)}</b><p class="tp-s">${esc(t.s)}</p>${t.b ? `<p>${esc(t.b)}</p>` : ""}<a href="${site ? "#/help/" : "#/learn/"}${t.id}">${site ? "到使用說明看完整 →" : "到投資小教室看例子 →"}</a>`;
  } else p.textContent = GLOSS[b.dataset.help] || "";
  document.body.appendChild(p);
  const r = b.getBoundingClientRect();
  const w = Math.min(300, innerWidth - 24);
  p.style.width = w + "px";
  p.style.left = Math.max(12, Math.min(innerWidth - w - 12, r.left + scrollX - w / 2)) + "px";
  p.style.top = (r.bottom + scrollY + 8) + "px";
});

// ====================================================================== 名詞自動加說明（投資小教室 web/learn.js）
const TERM = {}, TERM_RE = (() => {
  const words = [];
  TERM._ch = {};
  for (const ch of (window.LEARN || [])) for (const t of ch.terms) { t.ch = ch.id; TERM[t.id] = t; TERM._ch[t.id] = ch; for (const a of t.a || []) words.push([a, t.id]); }
  words.sort((x, y) => y[0].length - x[0].length);
  TERM._by = Object.fromEntries(words);
  return words.length ? new RegExp(words.map(([w]) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g") : null;
})();
const TERM_SKIP = "a,button,summary,input,textarea,select,h1,th,svg,.rt,.pill,.rk,.seg,.list,.term,.tick,.ticker,.kv b,.num,.lv-skip";
function termify(root) {
  if (!TERM_RE || !root) return;
  const used = new Map();
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => !n.nodeValue.trim() || !n.parentElement || n.parentElement.closest(TERM_SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  const nodes = [];
  while (tw.nextNode()) nodes.push(tw.currentNode);
  for (const n of nodes) {
    const box = n.parentElement.closest(".pop") ? null : (n.parentElement.closest(".card,section,details") || root);
    if (!box) continue;
    let set = used.get(box); if (!set) { set = new Set(); used.set(box, set); }
    if (set.size >= 6) continue;
    const txt = n.nodeValue; TERM_RE.lastIndex = 0;
    let m, last = 0, frag = null;
    while ((m = TERM_RE.exec(txt))) {
      const id = TERM._by[m[0]];
      if (set.has(id) || set.size >= 6) continue;
      set.add(id);
      frag = frag || document.createDocumentFragment();
      frag.appendChild(document.createTextNode(txt.slice(last, m.index)));
      const sp = document.createElement("span"); sp.className = "term"; sp.dataset.term = id; sp.tabIndex = 0; sp.textContent = m[0];
      frag.appendChild(sp); last = m.index + m[0].length;
    }
    if (frag) { frag.appendChild(document.createTextNode(txt.slice(last))); n.replaceWith(frag); }
  }
}
// ====================================================================== 投資小教室（股市知識）／使用說明（網站用法）共用的名詞元件
function learnTerm(t, done) {
  const btn = done ? `<button class="btn sm" type="button" data-learned="${t.id}">${done.has(t.id) ? "已經懂了 ✓（點一下取消）" : "我看懂了"}</button>` : "";
  return `<details class="lterm" id="t-${t.id}" data-q="${esc([t.n, t.s, t.b || "", (t.a || []).join(" ")].join(" "))}"><summary>${done ? `<span class="lck ${done.has(t.id) ? "on" : ""}" aria-hidden="true">✓</span>` : '<span class="lck site" aria-hidden="true">i</span>'}<b>${esc(t.n)}</b><span class="ls">${esc(t.s)}</span></summary>
    <div class="lbody">${t.b ? `<p>${esc(t.b)}</p>` : ""}${t.e ? `<p class="lex"><b>例子</b>${esc(t.e)}</p>` : ""}${t.w ? `<p class="note">在網站哪裡看到：<a href="${t.w[1]}">${esc(t.w[0])}</a></p>` : ""}${btn}</div></details>`;
}
function vLearn(tok, arg) {
  const L = (window.LEARN || []).filter((c) => c.kind !== "site"), done = new Set(store.get("learned", []) || []);
  const total = L.reduce((a, c) => a + c.terms.length, 0);
  const term = (t) => learnTerm(t, done);
  view.innerHTML = `<div class="learn"><h1 class="grad">投資小教室</h1>
  <p class="lead">這裡只講<b>股票本身的知識</b>，不管你用什麼看盤軟體都適用。完全不懂也沒關係：照順序讀 ${L.length} 課，每課大約 5 分鐘，每個名詞都有「一句話重點、白話說明、例子」。<br><span class="note">台股羅盤的評價、準確度、機器人怎麼看，放在<a href="#/help">使用說明</a>。</span></p>
  <section class="card section lhead"><div class="lprog"><span>學習進度</span><b class="num" id="lcount">${done.size} / ${total}</b><div class="lbar"><i id="lbar" style="width:${total ? done.size / total * 100 : 0}%"></i></div></div>
    <input class="lsearch" id="lq" type="search" placeholder="找名詞，例如：融資、跑贏大盤、限空令" autocomplete="off">
    <div class="lchips">${L.map((c, k) => `<a href="#/learn/${c.id}" data-ch="${c.id}">${k + 1}. ${esc(c.t.replace(/^第 \d 課　/, ""))}</a>`).join("")}</div></section>
  ${L.map((c) => `<section class="card section lchap" id="${c.id}"><div class="card-h"><h2>${esc(c.t)}</h2><span class="note lcc" data-c="${c.id}">${c.terms.filter((t) => done.has(t.id)).length} / ${c.terms.length}</span></div>
    <p class="note lgoal">學完你會：${esc(c.goal)}</p>${c.terms.map(term).join("")}</section>`).join("")}
  <p class="lempty note" id="lempty" hidden>找不到這個名詞。可以換個說法，或到<a href="#/help">使用說明</a>看看。</p>
  ${disclaimer}</div>`;
  const upd = () => {
    const d = new Set(store.get("learned", []) || []);
    $("#lcount").textContent = `${d.size} / ${total}`; $("#lbar").style.width = (total ? d.size / total * 100 : 0) + "%";
    L.forEach((c) => { const e = $(`.lcc[data-c="${c.id}"]`); if (e) e.textContent = `${c.terms.filter((t) => d.has(t.id)).length} / ${c.terms.length}`; });
  };
  $(".learn", view).addEventListener("click", (e) => {
    const b = e.target.closest("[data-learned]");
    if (b) {
      const d = new Set(store.get("learned", []) || []), id = b.dataset.learned;
      d.has(id) ? d.delete(id) : d.add(id); store.set("learned", [...d]);
      b.textContent = d.has(id) ? "已經懂了 ✓（點一下取消）" : "我看懂了";
      $(`#t-${id} .lck`).classList.toggle("on", d.has(id)); upd();
      return;
    }
    const a = e.target.closest("[data-ch]");
    if (a) { e.preventDefault(); const el = $("#" + a.dataset.ch); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); }
  });
  $("#lq").addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    let any = false;
    $$(".lchap").forEach((sec) => {
      let n = 0;
      $$(".lterm", sec).forEach((d) => { const hit = !q || d.dataset.q.toLowerCase().includes(q); d.hidden = !hit; if (hit) n++; d.open = !!q && hit && n <= 3; });
      sec.hidden = !n; if (n) any = true;
    });
    $("#lempty").hidden = any;
  });
  if (arg) {
    const t = TERM[arg], el = t ? $("#t-" + arg) : $("#" + arg);
    if (el) { if (t) el.open = true; setTimeout(() => el.scrollIntoView({ block: "start" }), 30); }
  }
}

// ====================================================================== 圖示
const ICON = {
  home: '<path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z"/><path d="m14.5 9.5-1.6 4.3-4.4 1.7 1.6-4.4 4.4-1.6Z"/>',
  list: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  warrant: '<path d="M4 18 9 12l4 3 7-9"/><path d="M15 6h5v5"/>',
  fut: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z"/>',
  model: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18"/><path d="M16 14.5h2"/><path d="M6 6l9-3 1 3"/>',
  arena: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0Z"/><path d="M7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3"/>',
  robot: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01M9.5 17h5"/><circle cx="12" cy="3.5" r="1"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
  news: '<path d="M4 5h13v14H6a2 2 0 0 1-2-2V5Z"/><path d="M17 9h3v8a2 2 0 0 1-2 2"/><path d="M7 9h7M7 13h7M7 16h4"/>',
  sector: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/>',
  report: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h7M9 8h3"/>',
  picks: '<path d="M12 3v18M5 10l7-7 7 7"/><path d="M5 21h14" opacity=".5"/>',
  etf: '<path d="M4 8h16l-1.5 12h-13Z"/><path d="M8 8a4 4 0 0 1 8 0"/><path d="M9 13h6M10 16.5h4"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
  learn: '<path d="M4 5.5C4 4.7 4.7 4 5.5 4H11v16H5.5c-.8 0-1.5-.7-1.5-1.5Z"/><path d="M20 5.5c0-.8-.7-1.5-1.5-1.5H13v16h5.5c.8 0 1.5-.7 1.5-1.5Z"/><path d="M7 8h2M15 8h2M7 11h2M15 11h2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
};
const svgI = (k, fill) => `<svg viewBox="0 0 24 24" fill="${fill ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;

const NAV = [
  ["#/", "今日評價", "home"], ["#/picks", "評價清單", "picks"], ["#/etf", "ETF 評價", "etf"], ["#/stocks", "全部股票", "list"], ["#/watch", "自選", "star"],
  ["#/robot", "機器人模擬", "robot"], ["#/arena", "人格競賽", "arena"], ["#/paper", "模擬交易", "wallet"], ["#/learn", "投資小教室", "learn"],
  null,
  ["#/report", "盤後報告", "report"], ["#/sectors", "類股", "sector"], ["#/global", "國際股市", "globe"],
  ["#/daytrade", "當沖", "bolt"], ["#/warrants", "權證", "warrant"],
  ["#/futures", "期貨", "fut"], ["#/check", "實測對答案", "target"], ["#/model", "分數怎麼算", "model"], ["#/help", "使用說明", "help"],
];
$("#nav").innerHTML = NAV.map((x) => x ? `<a href="${x[0]}" data-r="${x[0]}">${svgI(x[2])}<span>${x[1]}</span></a>` : '<div class="navsep">更多資訊</div>').join("");
const TABS = [["#/", "評價", "home"], ["#/picks", "清單", "picks"], ["#/stocks", "全部", "list"], ["#/watch", "自選", "star"], ["#/menu", "更多", "more"]];
$("#tabbar").innerHTML = TABS.map(([h, t, i]) => `<a href="${h}" data-r="${h}">${svgI(i)}<span>${t}</span></a>`).join("");

// ====================================================================== 資料
const cache = {};
async function api(path, { fresh = false } = {}) {
  if (!fresh && cache[path]) return cache[path];
  const r = await fetch("api/" + path, { cache: "no-store" });
  if (!r.ok) throw new Error(r.status === 404 ? "notfound" : "HTTP " + r.status);
  const j = await r.json();
  cache[path] = j;
  return j;
}
function clearCache() { for (const k in cache) delete cache[k]; }

const S = {
  hz: store.get("hz", 1),
  latest: null,
  byCode: {},
  watch: [],
  status: null,
};
async function loadLatest(fresh) {
  try {
    S.latest = await api("latest", { fresh });
    S.byCode = {};
    for (const r of S.latest.stocks) S.byCode[r.c] = r;
  } catch (e) { S.latest = null; }
}
async function loadWatch() { if (S.status && S.status.static) { S.watch = store.get("watch", []); return; } try { S.watch = await api("watchlist", { fresh: true }); } catch { S.watch = store.get("watch", []); } }
async function saveWatch() {
  store.set("watch", S.watch);
  if (S.status && S.status.static) return;
  try { await fetch("api/watchlist", { method: "POST", body: JSON.stringify(S.watch) }); } catch { }
}
function toggleWatch(code) {
  const i = S.watch.indexOf(code);
  if (i >= 0) S.watch.splice(i, 1); else S.watch.unshift(code);
  saveWatch();
  $$(`.star[data-star="${code}"]`).forEach((b) => b.classList.toggle("on", S.watch.includes(code)));
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-star]");
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  toggleWatch(b.dataset.star);
});
const starBtn = (c) => `<button class="star ${S.watch.includes(c) ? "on" : ""}" data-star="${c}" title="加入／移除自選" aria-label="加入自選">${svgI("star", S.watch.includes(c))}</button>`;

// ====================================================================== 投資期間切換
function renderSeg() {
  $("#hzseg").innerHTML = HZ_NAME.map((n, i) => `<button role="tab" aria-selected="${i === S.hz}" class="${i === S.hz ? "on" : ""}" data-hz="${i}" title="${HZ_SPAN[i]}">${hzTag(i)}</button>`).join("");
}
$("#hzseg").addEventListener("click", (e) => {
  const b = e.target.closest("[data-hz]");
  if (!b) return;
  setHz(+b.dataset.hz);
});
function setHz(i) { S.hz = i; store.set("hz", i); renderSeg(); route(); }

// ====================================================================== 羅盤儀表
let dialSeq = 0;
// 儀表：黃銅外框＋深色玻璃錶面＋LED 刻度（由 50 往分數方向點亮）＋立體指針
function mixHex(a, b, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const x = p(a), y = p(b);
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("");
}
function ledColor(v) {
  const G = "#2fe39a", N = "#8f9bb3", R = "#ff4f5e";
  const t = Math.min(1, Math.abs(v - 50) / 22);
  return v <= 50 ? mixHex(N, G, t) : mixHex(N, R, t);
}
function dial(score, { size = "md", animate = true } = {}) {
  const id = "dl" + (++dialSeq);
  const C = 120, RF = 98, RL = 84;
  const pt = (deg, r) => { const a = deg * Math.PI / 180; return [C + r * Math.sin(a), C - r * Math.cos(a)]; };
  const angOf = (v) => -120 + v * 2.4;
  const s = score == null ? 50 : Math.max(0, Math.min(100, score));
  const ang = angOf(s);
  const anim = animate && !FX.reduce;
  const startAng = anim ? angOf(50) : ang;
  const txt = score == null ? "—" : Math.round(score);
  // LED 刻度
  let leds = "";
  const N = 49;
  for (let i = 0; i < N; i++) {
    const v = i / (N - 1) * 100;
    const lit = score != null && ((v >= 50 && v <= s + 0.01) || (v <= 50 && v >= s - 0.01));
    const col = ledColor(v);
    const delay = anim ? Math.abs(v - 50) * 14 : 0;
    leds += `<rect x="${C - 2.3}" y="${C - RL - 7}" width="4.6" height="14" rx="2" fill="${col}" transform="rotate(${angOf(v).toFixed(2)} ${C} ${C})"
      class="led ${lit ? "on" : ""}" style="${lit ? `--d:${delay}ms;` : ""}" ${lit ? `filter="url(#${id}glow)"` : ""}/>`;
  }
  // 錶面刻度與數字
  let ticks = "";
  for (let v = 0; v <= 100; v += 5) {
    const major = v % 25 === 0;
    const [x1, y1] = pt(angOf(v), RL - 13), [x2, y2] = pt(angOf(v), RL - (major ? 22 : 17));
    ticks += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#cfd8ea" stroke-opacity="${major ? .75 : .3}" stroke-width="${major ? 1.6 : 1}" stroke-linecap="round"/>`;
    if (major) {
      const [tx, ty] = pt(angOf(v), RL - 32);
      ticks += `<text x="${tx.toFixed(1)}" y="${(ty + 3.5).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="#aeb9cf" fill-opacity=".8" font-family="var(--font-num)">${v}</text>`;
    }
  }
  const [lx, ly] = pt(angOf(0), RL - 4), [rx, ry] = pt(angOf(100), RL - 4);
  const svg = `<svg class="dial gauge" viewBox="0 0 240 240" role="img" aria-label="分數 ${txt}，${labelOf(score)}">
  <defs>
    <linearGradient id="${id}bz" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff3d1"/><stop offset=".22" stop-color="#d7ad5e"/><stop offset=".5" stop-color="#6e5222"/>
      <stop offset=".72" stop-color="#c79a4a"/><stop offset="1" stop-color="#3c2b10"/></linearGradient>
    <linearGradient id="${id}bz2" x1="1" y1="1" x2="0" y2="0">
      <stop offset="0" stop-color="#f6e2b0"/><stop offset=".45" stop-color="#7a5b25"/><stop offset="1" stop-color="#2a1e0a"/></linearGradient>
    <filter id="${id}brush" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency=".02 1.6" numOctaves="1" seed="7" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .22 0" result="w"/>
      <feComposite in="w" in2="SourceGraphic" operator="in" result="wt"/>
      <feBlend in="SourceGraphic" in2="wt" mode="soft-light"/></filter>
    <radialGradient id="${id}face" cx=".5" cy=".38" r=".62">
      <stop offset="0" stop-color="#22304f"/><stop offset=".55" stop-color="#0e1527"/><stop offset="1" stop-color="#04070e"/></radialGradient>
    <radialGradient id="${id}vig" cx=".5" cy=".5" r=".5">
      <stop offset=".78" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".75"/></radialGradient>
    <linearGradient id="${id}glass" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".55" stop-color="#fff" stop-opacity=".02"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <linearGradient id="${id}ndl" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#fff4d6"/><stop offset=".48" stop-color="#f0c66d"/><stop offset=".52" stop-color="#b8862f"/><stop offset="1" stop-color="#7a5719"/></linearGradient>
    <radialGradient id="${id}hub" cx=".35" cy=".3" r=".8">
      <stop offset="0" stop-color="#fff7df"/><stop offset=".35" stop-color="#d9b05f"/><stop offset=".8" stop-color="#6b4d1c"/><stop offset="1" stop-color="#2d1f08"/></radialGradient>
    <linearGradient id="${id}num" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#b9c4da"/></linearGradient>
    <filter id="${id}glow" x="-200%" y="-50%" width="500%" height="200%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="${id}sh" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="2.5" dy="4" stdDeviation="2.6" flood-color="#000" flood-opacity=".7"/></filter>
    <filter id="${id}inner" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="3"/></filter>
  </defs>
  <circle cx="${C}" cy="${C}" r="117" fill="#000" opacity=".45" filter="url(#${id}inner)"/>
  <circle cx="${C}" cy="${C}" r="114" fill="url(#${id}bz)" filter="url(#${id}brush)"/>
  <circle cx="${C}" cy="${C}" r="106" fill="url(#${id}bz2)"/>
  <circle cx="${C}" cy="${C}" r="${RF + 2}" fill="#05070c"/>
  <circle cx="${C}" cy="${C}" r="${RF}" fill="url(#${id}face)"/>
  <circle cx="${C}" cy="${C}" r="${RF}" fill="url(#${id}vig)"/>
  <circle cx="${C}" cy="${C}" r="${RF - 3}" fill="none" stroke="#000" stroke-opacity=".6" stroke-width="5" filter="url(#${id}inner)"/>
  <g class="leds">${leds}</g>
  ${ticks}
  <text x="${lx.toFixed(1)}" y="${(ly + 16).toFixed(1)}" text-anchor="middle" font-size="10" fill="#2fe39a" fill-opacity=".85" font-weight="700">看空</text>
  <text x="${rx.toFixed(1)}" y="${(ry + 16).toFixed(1)}" text-anchor="middle" font-size="10" fill="#ff6b77" fill-opacity=".9" font-weight="700">看多</text>
  <text class="score" x="${C}" y="${C + 58}" text-anchor="middle" font-size="${size === "lg" ? 40 : 38}" fill="url(#${id}num)" style="paint-order:stroke" stroke="#000" stroke-opacity=".35" stroke-width="3"
    ${score != null ? `data-count="${Math.round(score)}" data-from="50"` : ""}>${txt}</text>
  <g class="needle" id="${id}" style="transform-origin:${C}px ${C}px;transform:rotate(${startAng}deg)">
    <g filter="url(#${id}sh)">
      <path d="M${C - 1.2} ${C - 76} L${C + 1.2} ${C - 76} L${C + 5.5} ${C} L${C + 4} ${C + 18} L${C - 4} ${C + 18} L${C - 5.5} ${C} Z" fill="url(#${id}ndl)"/>
    </g>
    <path d="M${C} ${C - 76} L${C} ${C + 18}" stroke="#fff" stroke-opacity=".35" stroke-width=".6"/>
  </g>
  <circle cx="${C}" cy="${C}" r="11" fill="url(#${id}hub)" filter="url(#${id}sh)"/>
  <circle cx="${C}" cy="${C}" r="4.2" fill="#1a1205" stroke="#f6dfa6" stroke-opacity=".6" stroke-width=".8"/>
  <path d="M${C - 92} ${C - 18} A ${RF} ${RF} 0 0 1 ${C + 92} ${C - 18} Q ${C} ${C - 46} ${C - 92} ${C - 18} Z" fill="url(#${id}glass)" pointer-events="none"/>
</svg>`;
  if (anim) requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => { const g = document.getElementById(id); if (g) g.style.transform = `rotate(${ang}deg)`; }, 60)));
  return svg;
}

// ====================================================================== 圖表
function tipAt(box, html, x, y) {
  let t = $(".tip", box);
  if (!t) { t = document.createElement("div"); t.className = "tip"; box.appendChild(t); }
  t.innerHTML = html;
  t.classList.remove("hide");
  const bw = box.clientWidth, tw = t.offsetWidth;
  t.style.left = Math.max(0, Math.min(bw - tw, x + 14 > bw - tw ? x - tw - 14 : x + 14)) + "px";
  t.style.top = Math.max(0, y - 10) + "px";
}
function hideTip(box) { const t = $(".tip", box); if (t) t.classList.add("hide"); }
function niceTicks(lo, hi, n = 4) {
  const span = hi - lo || 1, step0 = span / n, mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) || mag * 10;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}
function ma(arr, n) { const out = []; let s = 0; for (let i = 0; i < arr.length; i++) { s += arr[i]; if (i >= n) s -= arr[i - n]; out.push(i >= n - 1 ? s / n : null); } return out; }

function candleChart(box, hist, n) {
  const W = Math.max(300, box.clientWidth), H1 = W < 600 ? 220 : 300, H2 = 70, PAD_R = 54, PAD_T = 8, GAP = 14;
  const all = hist;
  const closes = all.map((r) => r[4]);
  const m20 = ma(closes, 20), m60 = ma(closes, 60);
  const start = Math.max(0, all.length - n);
  const d = all.slice(start), a20 = m20.slice(start), a60 = m60.slice(start);
  if (!d.length) { box.innerHTML = '<p class="note">沒有價格資料</p>'; return; }
  const lo = Math.min(...d.map((r) => r[3] ?? r[4]), ...a60.filter((x) => x != null)), hi = Math.max(...d.map((r) => r[2] ?? r[4]), ...a60.filter((x) => x != null));
  const pw = W - PAD_R, step = pw / d.length, bw = Math.max(1, Math.min(10, step * 0.62));
  const y = (v) => PAD_T + (hi - v) / (hi - lo || 1) * (H1 - PAD_T - 6);
  const vmax = Math.max(...d.map((r) => r[5] || 0)) || 1;
  const yv = (v) => H1 + GAP + H2 - (v / vmax) * H2;
  const xi = (i) => i * step + step / 2;
  let g = "";
  for (const t of niceTicks(lo, hi, 4)) g += `<line x1="0" x2="${pw}" y1="${y(t)}" y2="${y(t)}"/><text x="${W - 4}" y="${y(t) + 4}" text-anchor="end">${fmtPx(t)}</text>`;
  let xl = "", lastM = "";
  d.forEach((r, i) => { const m = r[0].slice(4, 6); if (m !== lastM && i > 2) xl += `<text x="${xi(i)}" y="${H1 + GAP + H2 + 14}" text-anchor="middle">${+m}月</text>`; lastM = m; });
  let c = "", v = "";
  d.forEach((r, i) => {
    const [, o, h, l, cl, vol] = r;
    const up = cl >= (o ?? cl);
    const col = up ? "var(--up)" : "var(--down)";
    const x = xi(i);
    if (h != null && l != null) c += `<line x1="${x}" x2="${x}" y1="${y(h)}" y2="${y(l)}" stroke="${col}" stroke-width="1"/>`;
    const yo = y(o ?? cl), yc = y(cl);
    c += `<rect x="${x - bw / 2}" y="${Math.min(yo, yc)}" width="${bw}" height="${Math.max(1, Math.abs(yo - yc))}" fill="${col}" rx="${bw > 4 ? 1 : 0}"/>`;
    v += `<rect x="${x - bw / 2}" y="${yv(vol || 0)}" width="${bw}" height="${H1 + GAP + H2 - yv(vol || 0)}" fill="${col}" opacity=".45"/>`;
  });
  const line = (arr, col) => { let p = ""; arr.forEach((val, i) => { if (val != null) p += (p ? "L" : "M") + xi(i).toFixed(1) + " " + y(val).toFixed(1); }); return p ? `<path d="${p}" fill="none" stroke="${col}" stroke-width="2"/>` : ""; };
  const Ht = H1 + GAP + H2 + 20;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${Ht}" width="${W}" height="${Ht}" role="img" aria-label="股價走勢圖">
    <g class="grid axis">${g}</g>${c}${line(a20, "var(--brass)")}${line(a60, "var(--blue)")}
    <line x1="0" x2="${pw}" y1="${H1 + GAP + H2}" y2="${H1 + GAP + H2}" stroke="var(--line)"/>${v}
    <g class="axis">${xl}<text x="${W - 4}" y="${H1 + GAP + 10}" text-anchor="end">成交量</text></g>
    <line class="xh" x1="0" x2="0" y1="0" y2="${H1 + GAP + H2}" stroke="var(--ink-2)" stroke-dasharray="3 3" opacity="0"/>
    <rect x="0" y="0" width="${pw}" height="${H1 + GAP + H2}" fill="transparent" class="hit"/></svg>
    <div class="legend"><span><i style="background:var(--brass)"></i>月線（20 日均價）</span><span><i style="background:var(--blue)"></i>季線（60 日均價）</span><span>紅K＝收盤高於開盤，綠K＝收盤低於開盤</span></div>`;
  const svg = $("svg", box), xh = $(".xh", box);
  const move = (ev) => {
    const r = svg.getBoundingClientRect();
    const px = (ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left;
    const i = Math.max(0, Math.min(d.length - 1, Math.floor(px / (r.width / W) / step)));
    const row = d[i], prev = d[i - 1] || all[start + i - 1];
    xh.setAttribute("x1", xi(i)); xh.setAttribute("x2", xi(i)); xh.setAttribute("opacity", 1);
    const ch = prev ? row[4] / prev[4] - 1 : null;
    tipAt(box, `${dayFull(row[0])}<br>收 <b>${fmtPx(row[4])}</b> ${ch != null ? chgHtml(ch).replace(/class="(up|down)"/, 'style="color:inherit"') : ""}<br>開 ${fmtPx(row[1])}　高 ${fmtPx(row[2])}　低 ${fmtPx(row[3])}<br>量 ${fmtInt(row[5])} 張${a20[i] ? `<br>月線 ${fmtPx(a20[i])}` : ""}${a60[i] ? `　季線 ${fmtPx(a60[i])}` : ""}`, xi(i) * r.width / W, 10);
  };
  const hit = $(".hit", box);
  hit.addEventListener("mousemove", move); hit.addEventListener("touchmove", move, { passive: true });
  hit.addEventListener("mouseleave", () => { xh.setAttribute("opacity", 0); hideTip(box); });
}

function lineChart(box, labels, ys, { color = "var(--blue)", fmt = (v) => v, height = 170, zero = false, ref = null, refLabel = "" } = {}) {
  const W = Math.max(260, box.clientWidth), H = height, PR = 52, PT = 8, PB = 22;
  const vals = ys.filter((v) => v != null);
  if (vals.length < 2) { box.innerHTML = '<p class="note">資料累積中</p>'; return; }
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  if (ref != null) { lo = Math.min(lo, ref); hi = Math.max(hi, ref); }
  const pad = (hi - lo) * 0.08 || 1; lo -= pad; hi += pad;
  const pw = W - PR, n = ys.length;
  const x = (i) => n === 1 ? pw / 2 : i / (n - 1) * pw;
  const y = (v) => PT + (hi - v) / (hi - lo) * (H - PT - PB);
  let g = "";
  for (const t of niceTicks(lo, hi, 3)) g += `<line x1="0" x2="${pw}" y1="${y(t)}" y2="${y(t)}"/><text x="${W - 4}" y="${y(t) + 4}" text-anchor="end">${fmt(t)}</text>`;
  let p = "";
  ys.forEach((v, i) => { if (v != null) p += (p ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1); });
  let xl = "";
  const every = Math.max(1, Math.round(n / 5));
  labels.forEach((l, i) => { if (i % every === 0) xl += `<text x="${x(i)}" y="${H - 4}" text-anchor="middle">${dayStr(l) || l}</text>`; });
  const refL = ref != null ? `<line x1="0" x2="${pw}" y1="${y(ref)}" y2="${y(ref)}" stroke="var(--ink-2)" stroke-dasharray="4 4"/><text x="4" y="${y(ref) - 5}" font-size="11" fill="var(--ink-2)">${esc(refLabel)}</text>` : "";
  const gid = "lg" + Math.random().toString(36).slice(2, 8);
  const first = ys.findIndex((v) => v != null), lastI = ys.length - 1 - [...ys].reverse().findIndex((v) => v != null);
  const area = p ? `${p}L${x(lastI).toFixed(1)} ${H - PB}L${x(first).toFixed(1)} ${H - PB}Z` : "";
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><defs><linearGradient id="${gid}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".28"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
    <g class="grid axis">${g}${xl}</g>${refL}
    <path d="${area}" fill="url(#${gid})"/>
    <path d="${p}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>
    <circle class="dot" r="5" fill="${color}" stroke="var(--surface)" stroke-width="2" opacity="0"/>
    <rect class="hit" x="0" y="0" width="${pw}" height="${H}" fill="transparent"/></svg>`;
  const svg = $("svg", box), dot = $(".dot", box);
  const move = (ev) => {
    const r = svg.getBoundingClientRect();
    const px = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left) * W / r.width;
    let i = Math.round(px / pw * (n - 1)); i = Math.max(0, Math.min(n - 1, i));
    if (ys[i] == null) return;
    dot.setAttribute("cx", x(i)); dot.setAttribute("cy", y(ys[i])); dot.setAttribute("opacity", 1);
    tipAt(box, `${dayFull(labels[i]) || labels[i]}<br><b>${fmt(ys[i])}</b>`, x(i) * r.width / W, y(ys[i]) * r.height / H - 30);
  };
  const hit = $(".hit", box);
  hit.addEventListener("mousemove", move); hit.addEventListener("touchmove", move, { passive: true });
  hit.addEventListener("mouseleave", () => { dot.setAttribute("opacity", 0); hideTip(box); });
}

function barChart(box, labels, ys, { fmt = fmtInt, height = 110, unit = "" } = {}) {
  const W = Math.max(240, box.clientWidth), H = height, PR = 48, PT = 6, PB = 18;
  const vals = ys.filter((v) => v != null);
  if (!vals.length) { box.innerHTML = '<p class="note">尚無資料</p>'; return; }
  const m = Math.max(1, ...vals.map(Math.abs));
  const pw = W - PR, n = ys.length, step = pw / n, bw = Math.max(2, step - 2);
  const y0 = PT + (H - PT - PB) / 2, sc = (H - PT - PB) / 2 / m;
  let b = "";
  ys.forEach((v, i) => {
    if (v == null) return;
    const h = Math.max(1, Math.abs(v) * sc);
    b += `<rect x="${i * step + 1}" y="${v >= 0 ? y0 - h : y0}" width="${bw}" height="${h}" rx="2" fill="${v >= 0 ? "var(--up)" : "var(--down)"}"/>`;
  });
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><g class="axis grid">
    <line x1="0" x2="${pw}" y1="${y0}" y2="${y0}"/><text x="${W - 4}" y="${PT + 9}" text-anchor="end">${fmt(m)}</text><text x="${W - 4}" y="${H - PB}" text-anchor="end">-${fmt(m)}</text>
    <text x="0" y="${H - 4}">${dayStr(labels[0])}</text><text x="${pw}" y="${H - 4}" text-anchor="end">${dayStr(labels[n - 1])}</text></g>${b}
    <rect class="hit" x="0" y="0" width="${pw}" height="${H}" fill="transparent"/></svg>`;
  const svg = $("svg", box);
  const move = (ev) => {
    const r = svg.getBoundingClientRect();
    const px = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left) * W / r.width;
    const i = Math.max(0, Math.min(n - 1, Math.floor(px / step)));
    if (ys[i] == null) return;
    tipAt(box, `${dayFull(labels[i])}<br><b>${ys[i] > 0 ? "買超" : ys[i] < 0 ? "賣超" : "持平"} ${fmt(Math.abs(ys[i]))}${unit}</b>`, i * step * r.width / W, 0);
  };
  const hit = $(".hit", box);
  hit.addEventListener("mousemove", move); hit.addEventListener("touchmove", move, { passive: true });
  hit.addEventListener("mouseleave", () => hideTip(box));
}

// ====================================================================== 評價（建議買／中立／建議賣）
const RA = { B: ["建議買", "rb"], b: ["相對看好", "rbw"], S: ["建議賣", "rs"], s: ["相對看淡", "rsw"], N: ["中立", "rn"] };
const sideHit = (a, side) => side === "B" ? (a === "B" || a === "b") : side === "S" ? (a === "S" || a === "s") : a === side;
const raHas = (r, side) => r.ra.split("").some((a) => sideHit(a, side));
const raOf = (r, i) => (r && r.ra ? r.ra[i] : null);
const raVal = (a) => ({ B: 1, b: 0.5, s: -0.5, S: -1 }[a] || 0);
function rTag(a, { big = false, title = "" } = {}) {
  if (!a) return `<span class="rt rx" title="${esc(title || "沒有評價（ETF 或資料不足）")}">—</span>`;
  const [t, c] = RA[a];
  return `<span class="rt ${c}${big ? " big" : ""}" title="${esc(title || t)}">${t}</span>`;
}
function raTitle(r, i) {
  const s = r.s ? r.s[i] : null, a = raOf(r, i);
  let t = `${HZ_NAME[i]}（${HZ_SPAN[i]}）：${a ? RA[a][0] : "沒有評價"}`;
  if (s != null) t += `，分數 ${Math.round(s)}`;
  if (r.rn) t += `（${r.rn}）`;
  return t;
}
// 準確度把關（照評價操作後跑贏／跑輸大盤的比例；臨界值見 recs.acc_rule）
function gateLine(x, R) {
  const g = (x && x.gate) || {};
  const P = (v) => v == null ? "—" : Math.round(v * 100) + "%";
  // 隨便挑的比例：同一段時間所有成交足夠的股票跑贏（買方）／跑輸（賣方）加權指數的比例；準確度要和它比才知道有沒有本事
  const bs = (z, sd) => z.base == null ? "" : `<span class="muted small">同期隨便挑 ${P(z.base)}</span>`;
  const one = (sd, nm, wnm) => {
    const z = g[sd];
    if (!z || !z.mode) return `<div class="gl"><span class="gn">${nm}</span><span class="muted">資料不足，暫不評價</span></div>`;
    if (z.mode === "相對") return `<div class="gl"><span class="gn">${wnm}</span><b class="num">${P(z.trail)}</b><span class="gs bad">${z.status === "沒贏過隨便挑" || (z.trail != null && z.trail >= 0.55) ? "沒有比隨便挑高 5 個百分點，不列建議" : "未達 55%，不列建議"}</span>${bs(z, sd)}</div>`;
    const c = z.status === "合格" ? "ok" : z.status === "警示" ? "warn" : z.status === "不合格" ? "bad" : "na";
    return `<div class="gl"><span class="gn">${nm}</span><b class="num">${P(z.rate)}</b><span class="gs ${c}">${z.status}</span>${z.today != null ? `<span class="muted small">今天到期 ${P(z.today)}（${z.today_n} 檔）</span>` : ""}${bs(z, sd)}</div>`;
  };
  return `<div class="gate">${one("buy", "建議買", "相對看好")}${one("sell", "建議賣", "相對看淡")}</div>`;
}
function probLine(x) {
  const p = x && x.prob;
  if (!p) return "";
  return `<p class="note" style="margin:4px 0 0">跑贏大盤機率：一般股票 ${pctTxt(p.base)}；過去 ${p.days} 天機率最高的 1/10 實際跑贏 ${pctTxt(p.top10)}；今天最高 ${pctTxt(p.max_today)}。</p>`;
}
function probTable(RC) {
  const P = HZ.map((h) => ((RC.h[h] || {}).prob));
  if (!P.some(Boolean)) return "";
  const labels = [["0", "低於 30%"], ["0.3", "30%～40%"], ["0.4", "40%～50%"], ["0.5", "50% 以上"]];
  const cell = (p, lo) => { const b = p && (p.bins || []).find((x) => String(x.lo) === lo); return b ? `${pctTxt(b.real)}<br><span class="muted small">預測 ${pctTxt(b.pred)}・${b.n} 檔次</span>` : '<span class="muted small">—</span>'; };
  return `<h3 style="margin:16px 0 6px">跑贏大盤機率準不準${help("beatprob")}</h3>
    <p class="note" style="margin:0 0 8px">把過去每天估的機率（只用當時已知的資料）分組，看實際跑贏加權指數的比例。實際比例和預測越接近，機率越可信。</p>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>當時估的機率</th>${HZ.map((h, i) => `<th>${HZ_NAME[i]}實際跑贏</th>`).join("")}</tr></thead><tbody>
    ${labels.map(([lo, t]) => `<tr><td><b>${t}</b></td>${P.map((p) => `<td>${cell(p, lo)}</td>`).join("")}</tr>`).join("")}
    <tr><td><b>一般股票</b></td>${P.map((p) => `<td>${p ? pctTxt(p.base) : "—"}</td>`).join("")}</tr></tbody></table></div>`;
}
function gateRule(R) {
  const r = (R && R.acc_rule) || { pass: 0.6, fail: 0.55, days: 60 };
  return `準確度＝照評價操作後，之後跑贏（建議買）或跑輸（建議賣）<b>加權指數</b>的比例，用最近 ${r.days} 個已揭曉交易日、照「當時」規則的實際成績；有前瞻實測時取兩者較低者。${Math.round(r.pass * 100)}% 以上合格，${Math.round(r.fail * 100)}%～${Math.round(r.pass * 100)}% 警示。系統每天逐檔估計跑贏大盤機率，自動挑篩選的嚴格度（機率最高的 30% 到 2%），找不到 ${Math.round(r.fail * 100)}% 以上的就不列「建議」，改把機率最高（最低）的一批標成「相對看好／相對看淡」並寫出準確度。`;
}
// 排序強度：幾個期間一致 → 預期差距 → 該期間分數（建議買分數越高越前、建議賣越低越前）
function raKey(r, side, hi) {
  const m = hi != null ? hi : raMain(r), sc = (r.s || [])[m] ?? 50;
  const strong = r.ra.split("").filter((a) => a === side).length, weak = r.ra.split("").filter((a) => a === side.toLowerCase()).length;
  const n = hi != null ? (r.ra[hi] === side ? 2 : 1) : strong * 2 + weak;
  const pb = (r.rb || [])[m];
  if (pb != null) return n * 10 + (side === "B" ? pb : 1 - pb) + (side === "B" ? sc : 100 - sc) / 1e6;
  return n * 10 + Math.abs((r.rx || [])[m] || 0) + (side === "B" ? sc : 100 - sc) / 1e4;
}
// 主要期間：建議買／賣中預期差距最大的期間
function raMain(r) {
  let best = -1, bv = 0;
  (r.ra || "").split("").forEach((a, i) => { if (a !== "N") { const v = Math.abs((r.rx || [])[i] || 0) / [0.005, 0.015, 0.03][i]; if (v > bv || best < 0) { best = i; bv = v; } } });
  return best;
}

// ====================================================================== 共用列
function stockRow(r, { mode = "one" } = {}) {
  if (!r) return "";
  const rt = "";
  const nm = `<div class="nm"><b>${esc(r.n)}${rt}</b><span>${r.c}　${esc(r.m)}${r.ind ? "・" + esc(r.ind) : ""}</span><span class="pxm small"> ${fmtPx(r.px)} ${chgHtml(r.chg)}</span></div>`;
  if (mode === "three") {
    return `<a class="row s3" href="#/stock/${r.c}">${nm}<div class="px">${fmtPx(r.px)}</div><div class="ch">${chgHtml(r.chg)}</div>
      ${HZ.map((h, i) => `<div style="text-align:center">${rTag(raOf(r, i), { title: raTitle(r, i) })}</div>`).join("")}${starBtn(r.c)}</a>`;
  }
  return `<a class="row" href="#/stock/${r.c}">${nm}<div class="px">${fmtPx(r.px)}</div><div class="ch">${chgHtml(r.chg)}</div><div class="sb">${sbar(r.s[S.hz])}</div><div class="pm">${rTag(raOf(r, S.hz), { title: raTitle(r, S.hz) })}</div></a>`;
}
function rowsHead3(sortKey, dir) {
  const b = (k, t) => `<button data-sort="${k}" class="${sortKey === k ? "on" : ""}">${t}${sortKey === k ? (dir > 0 ? " ↑" : " ↓") : ""}</button>`;
  return `<div class="row head s3"><div>${b("name", "股票")}</div><div class="hpx" style="text-align:right">${b("px", "股價")}</div><div class="hpx" style="text-align:right">${b("chg", "漲跌")}</div>
    ${HZ_NAME.map((n, i) => `<div style="text-align:center">${b("s" + i, hzTag(i))}</div>`).join("")}<div></div></div>`;
}

// ====================================================================== 路由
const view = $("#view");
// ---- RWD：手機上把寬表格轉成小卡、可滑動區塊加淡出提示
function cardTables(root) {
  (root || view).querySelectorAll(".tbl-wrap > table.tbl:not(.tune):not(.gtbl):not(.nocard)").forEach((t) => {
    const rows = t.tBodies[0] ? t.tBodies[0].rows : [];
    if (t.dataset.cd !== String(rows.length)) {
      t.dataset.cd = rows.length;
      const ths = [...t.querySelectorAll("thead th")].map((th) => {
        const c = th.cloneNode(true);
        c.querySelectorAll(".help").forEach((x) => x.remove());
        c.querySelectorAll("small.hzt").forEach((x) => { x.textContent = "（" + x.textContent.trim() + "）"; });
        return c.textContent.replace(/\s+/g, " ").trim();
      });
      for (const tr of rows) [...tr.children].forEach((td, i) => { if (i && ths[i] && !td.hasAttribute("data-l")) td.setAttribute("data-l", ths[i]); });
    }
    // 手機一律用小卡；平板、筆電只有在表格放不下時才改小卡
    const wrap = t.parentElement;
    t.classList.remove("cards"); wrap.classList.remove("cdw");
    const need = innerWidth <= 640 || (wrap.clientWidth > 0 && t.scrollWidth > wrap.clientWidth + 2);
    t.classList.toggle("cards", need); wrap.classList.toggle("cdw", need);
  });
}
function markOverflow(root) {
  (root || view).querySelectorAll(".seg, .tbl-wrap").forEach((el) => {
    const o = el.scrollWidth > el.clientWidth + 2;
    el.classList.toggle("ovf", o);
    el.classList.toggle("end", o && el.scrollLeft + el.clientWidth >= el.scrollWidth - 4);
    if (o && !el.dataset.ovl) { el.dataset.ovl = 1; el.addEventListener("scroll", () => el.classList.toggle("end", el.scrollLeft + el.clientWidth >= el.scrollWidth - 4), { passive: true }); }
  });
}
let rwdT = 0;
const rwdRun = () => { cancelAnimationFrame(rwdT); rwdT = requestAnimationFrame(() => { cardTables(); markOverflow(document); }); };
new MutationObserver(rwdRun).observe(view, { childList: true, subtree: true });
addEventListener("resize", rwdRun);
let routeToken = 0;
async function route() {
  const tok = ++routeToken;
  const hash = location.hash || "#/";
  $$("[data-r]").forEach((a) => {
    const r = a.dataset.r;
    a.classList.toggle("on", r === "#/" ? hash === "#/" : hash.startsWith(r));
  });
  $$(".pop").forEach((p) => p.remove());
  const [, page, arg] = hash.match(/^#\/?([^/]*)\/?(.*)$/) || [];
  if (!S.latest && !["help", "learn"].includes(page)) { renderOnboarding(); return; }
  try {
    if (!page) await vHome(tok);
    else if (page === "stocks") await vStocks(tok);
    else if (page === "stock") await vStock(tok, decodeURIComponent(arg));
    else if (page === "warrants") await vWarrants(tok, decodeURIComponent(arg || ""));
    else if (page === "futures") await vFutures(tok);
    else if (page === "daytrade") await vDayTrade(tok);
    else if (page === "watch") await vWatch(tok);
    else if (page === "model") await vModel(tok);
    else if (page === "check") await vCheck(tok);
    else if (page === "report") await vReport(tok);
    else if (page === "picks") await vPicks(tok);
    else if (page === "etf") await vEtf(tok);
    else if (page === "sectors") await vSectors(tok);
    else if (page === "sector") await vSector(tok, decodeURIComponent(arg));
    else if (page === "global") await vGlobal(tok);
    else if (page === "menu") vMenu();
    else if (page === "robot") await vRobot(tok);
    else if (page === "arena") await vArena(tok);
    else if (page === "paper") await vPaper(tok, decodeURIComponent(arg || ""));
    else if (page === "help") await vHelp(tok, decodeURIComponent(arg || ""));
    else if (page === "learn") vLearn(tok, decodeURIComponent(arg || ""));
    else await vHome(tok);
  } catch (e) {
    console.error(e);
    if (tok === routeToken) view.innerHTML = `<div class="card empty"><h2>這一頁暫時無法顯示</h2><p>${esc(e.message === "notfound" ? "找不到這檔股票的分析，可能是剛上市、已下市，或平常幾乎沒人買賣。" : "讀取資料時發生問題：" + e.message)}</p><a class="btn" href="#/">回到總覽</a></div>`;
  }
  if (tok === routeToken) { FX.enhance(view); if (page !== "learn") termify(view); if (!location.hash.startsWith("#/stock/") && !((page === "learn" || page === "help") && arg)) scrollTo(0, 0); }
}
addEventListener("hashchange", route);

const disclaimer = `<p class="disclaimer">本工具用證交所、櫃買中心、期交所的公開資料自動計算。分數和機率是根據過去的統計，不保證未來一定如此，也不是投資建議；買賣前請自己判斷，並控制好風險。</p>`;

// ====================================================================== 總覽
async function vHome(tok) {
  const L = S.latest, M = L.market, hz = HZ[S.hz], mh = M.horizons[hz];
  const liquid = L.stocks.filter((r) => !r.etf && r.val >= 0.3 && r.s[S.hz] != null);
  const top = [...liquid].sort((a, b) => b.s[S.hz] - a.s[S.hz]).slice(0, 10);
  const bot = [...liquid].sort((a, b) => a.s[S.hz] - b.s[S.hz]).slice(0, 10);
  const facts = [];
  if (M.up != null) facts.push(`今天上市股票 ${M.up} 家上漲、${M.down} 家下跌`);
  if (M.foi != null) facts.push(`外資在期貨上押${M.foi >= 0 ? "漲" : "跌"} ${fmtInt(Math.abs(M.foi))} 口${M.foi5 != null ? `，近 5 天又加碼押${M.foi5 >= 0 ? "漲" : "跌"} ${fmtInt(Math.abs(M.foi5))} 口` : ""}`);
  if (mh.pos.length) facts.push(`有利大盤：${mh.pos.join("、")}`);
  if (mh.neg.length) facts.push(`不利大盤：${mh.neg.join("、")}`);
  if (mh.similar_n) facts.push(`過去一年出現過 ${mh.similar_n} 次類似的盤勢，${HZ_DAYS[S.hz]}後大盤有 ${mh.similar_up} 次上漲，平均${mh.similar_avg >= 0 ? "漲" : "跌"} ${Math.abs(mh.similar_avg).toFixed(1)}%`);
  const mod = L.model[hz];
  const ind = L.industries || [];
  const w = S.watch.map((c) => S.byCode[c]).filter(Boolean).slice(0, 6);
  let picks = [], RP = null, RC = null;
  try { picks = (await api("warrant_picks")).picks.slice(0, 5); } catch { }
  try { RC = await api("recs"); } catch { }
  try { RP = await api("report"); } catch { }
  let MD = null, LV = null, SI = null;
  try { MD = await api("model"); } catch { }
  try { SI = await api("situ"); } catch { }
  try { LV = await api("live"); } catch { }
  if (tok !== routeToken) return;
  const rated = L.stocks.filter((r) => r.ra && !r.etf);
  const cnt = HZ.map((h, i) => { const c = { B: 0, b: 0, S: 0, s: 0 }; rated.forEach((r) => { const a = r.ra[i]; if (a in c) c[a]++; }); return c; });
  const cntTxt = (c, side) => { const k = side, w = side.toLowerCase(); return c[k] ? `<span class="rt ${RA[k][1]}">${RA[k][0]}</span> <b class="num">${c[k]}</b>` : `<span class="rt ${RA[w][1]}">${RA[w][0]}</span> <b class="num">${c[w]}</b>`; };
  const E = M.events || {}, evOn = (E.events || []).filter((e) => e.active);
  const RK = M.risk, CR = M.crash && M.crash.active && M.crash.study && M.crash.study.grp ? M.crash : null;
  const P0 = (v) => v == null ? "—" : Math.round(v * 100) + "%";
  view.innerHTML = `
  <h1 class="grad">今天的評價</h1>
  <p class="lead">${dayFull(L.day)} 收盤後更新。先看「今天重點」，想知道更多再往下點開。看到<span class="term term-demo">虛線的字</span>點一下就有解釋，也可以到<a href="#/learn">投資小教室</a>學股票基本知識、到<a href="#/help">使用說明</a>看這個網站怎麼用。</p>
  ${todayCard(L, RC, cnt, SI, evOn)}
  ${taiexCard(M)}
  ${guideCard(RC, cnt)}
  <section class="card section"><div class="card-h"><h2>三個期間的評價與準確度</h2>${help("recrule")}<a class="more" href="#/check">過去成績</a></div><div class="grid g3 rsum">${HZ.map((h, i) => {
    const x = (RC && RC.h[h]) || {}, on = x.active && x.sides && x.sides.length;
    return `<div class="rs1"><h3>${HZ_NAME[i]}<small>${HZ_SPAN[i]}</small></h3>
      <p class="rcnt">${cntTxt(cnt[i], "B")}　${cntTxt(cnt[i], "S")}</p>
      ${gateLine(x, RC)}
      <p class="note">大盤${esc(M.horizons[h].label)}</p></div>`;
  }).join("")}</div><details class="fold"><summary class="note">準確度怎麼算？</summary><p class="note" style="margin:6px 0 0">${gateRule(RC)}</p></details></section>
  <section class="card flush section"><div class="card-h" style="padding:16px 22px 4px"><div class="seg fill" id="hside"><button data-s="B" class="on">建議買／相對看好</button><button data-s="S">建議賣／相對看淡</button>${w.length ? '<button data-s="W">我的自選</button>' : ""}</div><a class="more" href="#/picks">看全部</a></div>
    <ul class="note legend"><li>${rTag("B")}<span>過去照做多半跑贏大盤</span></li><li>${rTag("b")}<span>比大多數股票好，但還沒達標</span></li><li>${rTag("S")}<span>過去照做多半跑輸大盤</span></li><li>${rTag("s")}<span>比大多數股票差，但還沒達標</span></li><li><span>點股票可以看理由與準確度</span></li></ul>
    <div class="list" id="hlist"></div></section>
  ${mktCard(L, MD)}
  <h2 class="grp-h">市場狀況<small>點開看細節</small></h2>
  ${foldCard("brief", "今日盤勢", "", SI && SI.brief && SI.brief.sentence, briefCard(SI))}
  ${RK && RK.level ? foldCard("risk", "大盤大跌風險", `<span class="rk ${RISK_TONE[RK.level]}">${RK.level}</span>`, `一週內跌 4% 以上的機率 ${P0(RK.w5.p)}（平常約 ${P0(RK.w5.base)}）`, riskCard(RK, LV)) : ""}
  ${CR ? foldCard("crash", "大跌之後怎麼辦", '<span class="rk rk3">急跌中</span>', `比 ${dayStr(CR.state.peak_day)} 的高點低 ${Math.abs(CR.state.dd * 100).toFixed(0)}%；歷史上類似的急跌，一年後 ${P0(CR.study.grp.up250)} 的時候比較高`, crashCard(M.crash)) : ""}
  ${evOn.length ? foldCard("events", "法規與重大消息", E.caution ? '<span class="rk rk2">影響中</span>' : "", `${evOn.length} 件還在影響：${evOn.slice(0, 2).map((e) => e.title).join("、")}${evOn.length > 2 ? "…" : ""}`, eventsCard(E)) : ""}
  ${SI && ((SI.intl || []).length || (SI.dom || []).length) ? foldCard("situ", "國內外情勢", "", SI.summary, situCard(SI)) : ""}
  <details class="card more-info section"><summary>大盤、國際股市、新聞、產業與權證</summary>
  <section class="card hero glow"><span class="glow-ring"></span>
    <div class="dial-wrap">${dial(mh.score, { size: "lg" })}<div class="verdict">大盤${mh.label}</div>${mh.rel != null ? `<a class="relnote" href="#/check">可信度 <span class="pill ${relInfo(mh.rel).c}">${relInfo(mh.rel).t}</span></a>${help("rel")}` : ""}</div>
    <div class="hero-side">
      <div class="idx"><span class="muted">加權指數</span><span class="big" data-count="${M.taiex}" data-dec="2">${fmtPx(M.taiex)}</span><span class="chg">${chgHtml(M.taiex_chg)}</span></div>
      <div class="hz3">${HZ.map((h, i) => `<button class="hzbox ${i === S.hz ? "on" : ""}" data-hz2="${i}"><div class="t">${HZ_NAME[i]}<span class="hsp">${HZ_SPAN[i].replace("・", "<br>")}</span></div><div class="v" data-count="${Math.round(M.horizons[h].score)}" data-from="50">${Math.round(M.horizons[h].score)}</div><div class="l">${M.horizons[h].label}</div></button>`).join("")}</div>
      <ul class="facts">${facts.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>
    </div>
  </section>
  ${RP ? `<a class="card checklink section" href="#/report">${svgI("report")}<span><b>盤後報告：${esc(RP.title)}</b><span class="note">${esc(((RP.blocks.find((b) => b.h === "法人動向") || {}).lines || [""])[0])}</span></span><span class="more">看完整報告</span></a>` : ""}
  ${M.global && M.global.rows && M.global.rows.length || M.news ? `<div class="grid g2 section">${globalCard(M.global)}${newsCard(M.news)}</div>` : ""}
  <div class="grid g2 section">
    <section class="card flush"><div class="card-h" style="padding:18px 22px 4px"><h2>未來 ${HZ_SHORT[S.hz]}最看好的 10 檔</h2>${help("score")}<a class="more" href="#/stocks">看全部股票</a></div><div class="list">${top.map((r) => stockRow(r)).join("")}</div></section>
    <section class="card flush"><div class="card-h" style="padding:18px 22px 4px"><h2>未來 ${HZ_SHORT[S.hz]}最不看好的 10 檔</h2><a class="more" href="#/stocks?asc">看全部股票</a></div><div class="list">${bot.map((r) => stockRow(r)).join("")}</div></section>
  </div>
  <div class="grid g2 section">
    <section class="card"><div class="card-h"><h2>哪些產業比較強</h2><span class="note">產業內股票的平均分數（未來 ${HZ_SHORT[S.hz]}）</span><a class="more" href="#/sectors">看類股分析</a></div>
      <div class="bars" id="indbars">${indBars(ind, 12)}</div>
      ${ind.length > 12 ? `<button class="btn" style="margin-top:12px" id="indall">顯示全部 ${ind.length} 個產業</button>` : ""}</section>
    <section class="card"><a class="checklink" href="#/check">${svgI("target")}<span><b>分數準不準？</b><span class="note">每天拿以前的分數和真正的漲跌對答案，模型也會依結果自我調整</span></span><span class="pill ${relInfo(mod && mod.rel).c} sm">可信度 ${relInfo(mod && mod.rel).t}</span></a>
      <div class="card-h" style="margin-top:18px"><h2>今日權證精選</h2>${help("rec")}<a class="more" href="#/warrants">看更多</a></div>
      ${picks.length ? `<div class="list" style="margin:0 -22px">${picks.map((p) => `<a class="row" href="#/warrants/${p.u}"><div class="nm"><b>${esc(p.n)}</b><span>${p.c}・標的 ${esc(p.un)}・${p.t === "C" ? "認購" : "認售"}</span></div><div class="px">${fmtPx(p.P)}</div><div class="ch"><span class="q ${p.rec >= 70 ? "hi" : "md"}">${Math.round(p.rec)}</span></div><div class="sb small muted">${esc(p.why[0] || "")}</div></a>`).join("")}</div>` : '<p class="note">權證資料準備中。</p>'}
    </section>
  </div>
  <p class="note section" style="text-align:center"><a href="#/check" style="color:var(--brass)">實測對答案</a>　·　<a href="#/model" style="color:var(--brass)">分數怎麼算</a>　·　<a href="#/help" style="color:var(--brass)">使用說明</a></p>
  </details>
  ${disclaimer}`;
  const hdraw = (side) => {
    let arr;
    if (side === "W") arr = w;
    else {
      arr = rated.filter((r) => raHas(r, side));
      arr.sort((a, b) => raKey(b, side) - raKey(a, side));
    }
    $("#hlist").innerHTML = arr.length ? rowsHead3("", 0) + arr.slice(0, 15).map((r) => stockRow(r, { mode: "three" })).join("") +
      (arr.length > 15 ? `<div style="padding:12px 22px"><a class="btn" href="#/picks">看全部 ${arr.length} 檔</a></div>` : "")
      : `<div class="empty"><p>${side === "W" ? "還沒有自選股。" : "今天沒有符合條件的股票（多半是成交量太小）。"}</p></div>`;
    $$("#hside button").forEach((b) => b.classList.toggle("on", b.dataset.s === side));
    FX.enhance($("#hlist"));
  };
  $("#hside").addEventListener("click", (e) => { const b = e.target.closest("[data-s]"); if (b) hdraw(b.dataset.s); });
  hdraw("B");
  wireHome(M);
  $$("[data-hz2]").forEach((b) => b.addEventListener("click", () => setHz(+b.dataset.hz2)));
  const ia = $("#indall");
  if (ia) ia.addEventListener("click", () => { $("#indbars").innerHTML = indBars(ind, 999); ia.remove(); });
}
// 給新手的一句話：今天該怎麼用這些評價（依上方選的期間）
function guideCard(RC, cnt) {
  const i = S.hz, h = HZ[i], x = (RC && RC.h[h]) || {}, g = x.gate || {}, c = cnt[i];
  const P = (v) => v == null ? null : Math.round(v * 100) + "%";
  const b = g.buy || {}, sl = g.sell || {};
  const ten = (v) => v == null ? "" : `（10 次裡大約 ${Math.round(v * 10)} 次）`;
  let buy;
  if (c.B) buy = `今天有 <b>${c.B} 檔「建議買」</b>。過去照這樣買，${HZ_DAYS[i]}後有 <b>${P(b.rate) || "—"}</b> 的時候比大盤好${ten(b.rate)}。還是要分散買、想好跌到哪裡要賣。`;
  else if (c.b) buy = `今天<b>沒有</b>「建議買」。列出的 ${c.b} 檔「相對看好」只是比其他股票好一點：過去這樣挑，${HZ_DAYS[i]}後只有 <b>${P(b.trail) || "—"}</b> 比大盤好${ten(b.trail)}。<b>先放進自選觀察就好</b>，不要只因為它在清單上就買。`;
  else buy = "今天沒有看好的股票。";
  let sell;
  if (c.S) sell = `今天有 <b>${c.S} 檔「建議賣」</b>：過去有 <b>${P(sl.rate) || "—"}</b> 的時候，它們${HZ_DAYS[i]}後真的比大盤差。手上有的話可以考慮賣掉，至少不要再買；沒有就先別買。`;
  else if (c.s) sell = `「相對看淡」${c.s} 檔：比其他股票差一點，但還不到「建議賣」，手上有的話多留意就好。`;
  else sell = "今天沒有特別不看好的股票。";
  const open = !store.get("guideDone", false);
  return `<details class="card section guide xguide" ${open ? "open" : ""}><summary><h2>第一次看？三步驟看懂（${HZ_NAME[i]}，約 ${HZ_SHORT[i]}）</h2><span class="xf-c">${open ? "收起" : "展開"}</span></summary>
    <ol class="steps">
      <li><span><b>想買股票：</b>${buy}</span></li>
      <li><span><b>手上已經有股票：</b>在最上面的搜尋框打代號或名稱，看它是不是「建議賣」。${sell}</span></li>
      <li><span><b>打算放多久？</b>放一週左右選「短期」、一個月選「中期」、三個月選「長期」（最上面可以切換）。</span></li>
    </ol>
    <p class="note">「大盤」＝加權指數，台積電等大公司占很大比重。「比大盤好」＝漲得比它多，或跌得比它少；所以大盤大跌時，看好的股票也可能跟著跌。</p>
    <p class="gbtns"><button class="btn sm" type="button" id="guideDone">我看懂了，先收起來</button><a class="btn sm ghost" href="#/learn">到投資小教室從頭學</a></p></details>`;
}
// 今天重點：把最重要的 4 件事用一句話講完，細節在下面點開
const RISK_DO_SHORT = {
  "低": "照常操作，每一筆都先想好跌到哪裡要賣。",
  "正常": "照常操作，每一筆都先想好跌到哪裡要賣。",
  "偏高": "新買進分 2～3 次買，不要一次買滿；先想好跌到哪裡要賣。",
  "高": "手上的股票可以減少一些（例如減一半）、不追漲、不借錢買股票。",
};
function todayCard(L, RC, cnt, SI, evOn) {
  const M = L.market, i = S.hz, c = cnt[i], R = M.risk || {}, CR = M.crash && M.crash.active;
  const fs = ((M.horizons.short || {}).fc) || null;
  const pts = (v) => Math.round(v).toLocaleString("en-US");
  const dir = fs ? (fs.p_up >= 0.6 ? "偏向上漲" : fs.p_up <= 0.4 ? "偏向下跌" : "漲跌機會差不多") : "";
  const rows = [];
  rows.push(["大盤", `加權指數 <b class="num">${pts(M.taiex)}</b> ${chgHtml(M.taiex_chg)}。${R.level ? `大跌風險<b class="rkw ${RISK_TONE[R.level]}">${R.level}</b>。` : ""}${fs ? `接下來一週${dir}（上漲機率 ${pctTxt(fs.p_up)}）。` : ""}`, R.level ? "risk" : null]);
  rows.push(["怎麼做", `${CR ? "已經急跌：<b>不要一次全部賣光</b>，也不要一次全部買進。" : ""}${RISK_DO_SHORT[R.level] || RISK_DO_SHORT["正常"]}`, CR ? "crash" : (R.level ? "risk" : null)]);
  const sp = (k, n) => `<span class="rt ${RA[k][1]}">${RA[k][0]}</span> <b class="num">${n}</b> 檔`;
  rows.push([`評價（${HZ_NAME[i]}）`, `${c.B ? sp("B", c.B) : sp("b", c.b)}　${c.S ? sp("S", c.S) : sp("s", c.s)}${!c.B ? `<br><span class="note">今天沒有達標的「建議買」，看好名單只能當參考。</span>` : ""}`, "list"]);
  if (evOn && evOn.length) rows.push(["大事", `${evOn.slice(0, 2).map((e) => esc(e.title)).join("；")}${evOn.length > 2 ? `，還有 ${evOn.length - 2} 件` : ""}。`, "events"]);
  return `<section class="card section today"><h2>今天重點</h2>
    <ul class="tdl">${rows.map(([k, v, id]) => `<li><span class="tdk">${k}</span><span class="tdv">${v}</span>${id ? `<button class="tdm" type="button" data-open="${id}">細節</button>` : ""}</li>`).join("")}</ul></section>`;
}
// 大盤走勢圖（加權指數，最近半年；可切 1／3／6 個月；虛線是 20 日均線）
function taiexCard(M) {
  const ser = M.series || {};
  if (!(ser.taiex || []).length) return "";
  const n = store.get("txN", 60);
  return `<section class="card section txcard"><div class="card-h"><h2>大盤走勢（加權指數）</h2>
    <div class="seg sm" id="txseg">${[[20, "1 個月"], [60, "3 個月"], [120, "6 個月"]].map(([k, t]) => `<button data-n="${k}" class="${k === n ? "on" : ""}">${t}</button>`).join("")}</div></div>
    <p class="txsum" id="txsum"></p>
    <div class="chart" id="txchart"></div>
    <p class="note"><span class="lg-line"></span>每天收盤　<span class="lg-dash"></span>20 日均線（過去一個月的平均）。線在均線上面代表最近偏強，在下面代表偏弱。</p></section>`;
}
function drawTaiex(M, n) {
  const pt = (v) => Math.round(v).toLocaleString("en-US");
  const ser = M.series || {}, box = $("#txchart");
  if (!box) return;
  const all = ser.taiex || [], days = ser.days || [];
  const ma20 = ma(all, 20);
  const k = Math.min(n, all.length), ys = all.slice(-k), ls = days.slice(-k), mm = ma20.slice(-k);
  const W = Math.max(260, box.clientWidth), H = 200, PR = 56, PT = 10, PB = 22;
  const vals = [...ys, ...mm.filter((v) => v != null)];
  let lo = Math.min(...vals), hi = Math.max(...vals); const pad = (hi - lo) * 0.08 || 1; lo -= pad; hi += pad;
  const pw = W - PR, x = (i) => i / Math.max(1, k - 1) * pw, y = (v) => PT + (hi - v) / (hi - lo) * (H - PT - PB);
  const path = (arr) => { let p = ""; arr.forEach((v, i) => { if (v != null) p += (p ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1); }); return p; };
  let g = ""; for (const t of niceTicks(lo, hi, 3)) g += `<line x1="0" x2="${pw}" y1="${y(t)}" y2="${y(t)}"/><text x="${W - 4}" y="${y(t) + 4}" text-anchor="end">${fmtInt(t)}</text>`;
  let xl = ""; const every = Math.max(1, Math.round(k / 5)); ls.forEach((l, i) => { if (i % every === 0) xl += `<text x="${x(i)}" y="${H - 4}" text-anchor="middle">${dayStr(l)}</text>`; });
  const up = ys[ys.length - 1] >= ys[0], col = up ? "var(--up)" : "var(--down)";
  const hiI = ys.indexOf(Math.max(...ys)), loI = ys.indexOf(Math.min(...ys));
  const p = path(ys), area = `${p}L${x(k - 1).toFixed(1)} ${H - PB}L0 ${H - PB}Z`;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><defs><linearGradient id="txg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".22"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>
    <g class="grid axis">${g}${xl}</g><path d="${area}" fill="url(#txg)"/>
    <path d="${path(mm)}" fill="none" stroke="var(--brass)" stroke-width="1.5" stroke-dasharray="5 4"/>
    <path d="${p}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round"/>
    <circle cx="${x(hiI)}" cy="${y(ys[hiI])}" r="3.5" fill="${col}"/><text class="txlab" x="${Math.min(pw - 4, Math.max(4, x(hiI)))}" y="${y(ys[hiI]) - 7}" text-anchor="${x(hiI) > pw * 0.8 ? "end" : x(hiI) < pw * 0.2 ? "start" : "middle"}">最高 ${pt(ys[hiI])}</text>
    <circle cx="${x(loI)}" cy="${y(ys[loI])}" r="3.5" fill="${col}"/><text class="txlab" x="${Math.min(pw - 4, Math.max(4, x(loI)))}" y="${y(ys[loI]) + 15}" text-anchor="${x(loI) > pw * 0.8 ? "end" : x(loI) < pw * 0.2 ? "start" : "middle"}">最低 ${pt(ys[loI])}</text>
    <circle class="dot" r="5" fill="${col}" stroke="var(--surface)" stroke-width="2" opacity="0"/><rect class="hit" x="0" y="0" width="${pw}" height="${H}" fill="transparent"/></svg>`;
  const svg = $("svg", box), dot = $(".dot", box), hit = $(".hit", box);
  const move = (ev) => {
    const r = svg.getBoundingClientRect(); const px = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left) * W / r.width;
    const i = Math.max(0, Math.min(k - 1, Math.round(px / pw * (k - 1))));
    dot.setAttribute("cx", x(i)); dot.setAttribute("cy", y(ys[i])); dot.setAttribute("opacity", 1);
    const ch = i > 0 ? ys[i] / ys[i - 1] - 1 : null;
    tipAt(box, `${dayFull(ls[i])}<br><b>${fmtPx(ys[i])}</b>${ch != null ? ` <span class="${cls(ch)}">${ch > 0 ? "+" : ""}${(ch * 100).toFixed(1)}%</span>` : ""}${mm[i] != null ? `<br><span class="note">20 日均線 ${pt(mm[i])}</span>` : ""}`, x(i) * r.width / W, y(ys[i]) * r.height / H - 30);
  };
  hit.addEventListener("mousemove", move); hit.addEventListener("touchmove", move, { passive: true });
  hit.addEventListener("mouseleave", () => { dot.setAttribute("opacity", 0); hideTip(box); });
  const chg = ys[ys.length - 1] / ys[0] - 1, last = ys[ys.length - 1], m = mm[mm.length - 1];
  const t = { 20: "1 個月", 60: "3 個月", 120: "6 個月" }[n] || "";
  $("#txsum").innerHTML = `最近 ${t}：從 ${pt(ys[0])} 到 <b>${pt(last)}</b>，<span class="${cls(chg)}">${chg > 0 ? "漲" : "跌"} ${Math.abs(chg * 100).toFixed(1)}%</span>。${m != null ? `現在在 20 日均線${last >= m ? "<b>上面</b>（最近偏強）" : "<b>下面</b>（最近偏弱）"}。` : ""}`;
}
// 把卡片收成一行：標題＋一句重點，點開看完整內容（內容不刪減）
function foldCard(id, title, badge, gist, inner) {
  if (!inner) return "";
  const open = (store.get("fold", {}) || {})[id];
  return `<details class="card section xfold" id="f-${id}" ${open ? "open" : ""}><summary><span class="xf-t">${title}</span>${badge || ""}<span class="xf-g">${esc(gist || "")}</span><span class="xf-c">看細節</span></summary><div class="xf-b">${inner}</div></details>`;
}
function wireHome(M) {
  drawTaiex(M, store.get("txN", 60));
  onResize(() => drawTaiex(M, store.get("txN", 60)));
  const sg = $("#txseg");
  if (sg) sg.addEventListener("click", (e) => { const b = e.target.closest("[data-n]"); if (!b) return; store.set("txN", +b.dataset.n); $$("#txseg button").forEach((x) => x.classList.toggle("on", x === b)); drawTaiex(M, +b.dataset.n); });
  $$("[data-open]").forEach((b) => b.addEventListener("click", () => {
    const id = b.dataset.open;
    const el = id === "list" ? $("#hside") : $("#f-" + id);
    if (!el) return;
    if (el.tagName === "DETAILS") el.open = true;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  }));
  $$("details.xfold").forEach((d) => d.addEventListener("toggle", () => { const f = store.get("fold", {}) || {}; f[d.id.slice(2)] = d.open; store.set("fold", f); }));
  const gd = $("#guideDone"), gc = $("details.xguide");
  if (gd) gd.addEventListener("click", () => { store.set("guideDone", true); gc.open = false; });
  if (gc) gc.addEventListener("toggle", () => { const c = $(".xf-c", gc); if (c) c.textContent = gc.open ? "收起" : "展開"; });
}
function indBars(ind, n) {
  const arr = [...ind].sort((a, b) => b.s[S.hz] - a.s[S.hz]).slice(0, n);
  return arr.map((x) => {
    const s = x.s[S.hz], half = Math.min(50, Math.abs(s - 50) * 2), left = s >= 50 ? 50 : 50 - half, width = half;
    return `<div class="b"><span class="nm" title="${esc(x.ind)}（${x.n} 檔）">${esc(x.ind)}</span><div class="sbar"><div class="track"><div class="fill ${s >= 50 ? "u" : "d"}" style="left:${left}%;width:${width}%"></div></div></div><span class="v">${Math.round(s)}</span></div>`;
  }).join("");
}

// ====================================================================== 選股
let stockState = { sort: "s", dir: -1, mk: "", ind: "", type: "stock", minval: 0.1, limit: 100, q: "" };
async function vStocks(tok) {
  if (location.hash.includes("asc")) { stockState.sort = "s"; stockState.dir = 1; history.replaceState(null, "", "#/stocks"); }
  const L = S.latest;
  const inds = [...new Set(L.stocks.map((r) => r.ind).filter(Boolean))].sort();
  view.innerHTML = `<h1>全部股票</h1><p class="lead">每檔股票分別給出短期（1 週）、中期（1 個月）、長期（3 個月）的「建議買／中立／建議賣」。點欄位名稱可以排序（建議買排最前面），游標停在評價上可看分數，點星號可以加入自選。</p>
    <div class="filters">
      <input type="text" id="fq" placeholder="篩選名稱或代號" value="${esc(stockState.q)}" aria-label="篩選">
      <select id="fmk" aria-label="市場"><option value="">上市＋上櫃</option><option>上市</option><option>上櫃</option></select>
      <select id="ftype" aria-label="類型"><option value="stock">只看股票</option><option value="etf">只看 ETF</option><option value="all">股票＋ETF</option></select>
      <select id="find" aria-label="產業"><option value="">全部產業</option>${inds.map((i) => `<option>${esc(i)}</option>`).join("")}</select>
      <select id="fval" aria-label="成交金額"><option value="0">不限成交量</option><option value="0.1">每天成交 1000 萬以上</option><option value="1">每天成交 1 億以上</option><option value="5">每天成交 5 億以上</option></select>
    </div>
    <section class="card flush"><div class="list" id="slist"></div></section>${disclaimer}`;
  $("#fmk").value = stockState.mk; $("#ftype").value = stockState.type; $("#find").value = stockState.ind; $("#fval").value = String(stockState.minval);
  const upd = () => {
    stockState.q = $("#fq").value.trim(); stockState.mk = $("#fmk").value; stockState.type = $("#ftype").value;
    stockState.ind = $("#find").value; stockState.minval = +$("#fval").value; stockState.limit = 100; drawStocks();
  };
  ["#fq"].forEach((s) => $(s).addEventListener("input", upd));
  ["#fmk", "#ftype", "#find", "#fval"].forEach((s) => $(s).addEventListener("change", upd));
  drawStocks();
}
function drawStocks() {
  const st = stockState, q = st.q.toLowerCase();
  let arr = S.latest.stocks.filter((r) =>
    (!st.mk || r.m === st.mk) && (st.type === "all" || (st.type === "etf") === r.etf) && (!st.ind || r.ind === st.ind) &&
    (r.val || 0) >= st.minval && (!q || r.c.includes(q) || r.n.toLowerCase().includes(q)));
  const key = st.sort === "s" ? "s" + S.hz : st.sort;
  const get = (r) => { if (key === "name") return r.c; if (key === "px") return r.px; if (key === "chg") return r.chg; const i = +key.slice(1); return r.s[i] == null ? null : raVal(raOf(r, i)) * 1000 + r.s[i]; };
  arr.sort((a, b) => { const x = get(a), y = get(b); if (x == null) return 1; if (y == null) return -1; return (x > y ? 1 : x < y ? -1 : 0) * st.dir; });
  const box = $("#slist");
  box.innerHTML = rowsHead3(key, st.dir) + arr.slice(0, st.limit).map((r) => stockRow(r, { mode: "three" })).join("") +
    (arr.length > st.limit ? `<div style="padding:14px 22px"><button class="btn" id="more">再顯示 100 檔（共 ${arr.length} 檔）</button></div>` : "") +
    (arr.length ? "" : '<div class="empty"><p>沒有符合條件的股票，試著放寬篩選。</p></div>');
  $$("[data-sort]", box).forEach((b) => b.addEventListener("click", (e) => {
    e.preventDefault();
    const k = b.dataset.sort;
    if ((st.sort === "s" ? "s" + S.hz : st.sort) === k) st.dir = -st.dir; else { st.sort = k; st.dir = k === "name" ? 1 : -1; }
    drawStocks();
  }));
  const m = $("#more", box);
  if (m) m.addEventListener("click", () => { st.limit += 100; drawStocks(); });
}

// ====================================================================== 個股
async function vStock(tok, code) {
  const d = await api("stock/" + code);
  const RC = await api("recs").catch(() => null);
  if (tok !== routeToken) return;
  const r = S.byCode[code] || {};
  const last = d.hist[d.hist.length - 1] || [];
  const prev = d.hist[d.hist.length - 2];
  const chg = r.chg ?? (prev ? last[4] / prev[4] - 1 : null);
  const hzs = HZ.map((h) => d.h[h]);
  const base = HZ.map((h) => S.latest.model?.[h]?.base_hit ?? null);
  const cur = hzs[S.hz];
  const f = d.fund || {};
  const fv = d.factors || {};
  const chips = d.chips || [];
  const sum = (k, n) => chips.slice(-n).reduce((a, c) => a + (c[k] || 0), 0);
  const mbNow = chips.length ? chips[chips.length - 1][4] : null, mb20 = chips.length > 20 ? chips[chips.length - 21][4] : null;
  view.innerHTML = `
  <div class="sh">
    <div class="sht"><h1 style="margin-bottom:2px">${esc(d.n)} <span class="num muted" style="font-size:22px">${d.c}</span></h1>
      <div class="muted small">${esc(d.m)}${d.ind ? "・" + esc(d.ind) : ""}・${dayFull(d.day)} 收盤
      ${d.news && d.news.disp ? `<span class="tag alert2" title="${esc(d.news.disp)}">處置股</span>` : d.news && d.news.warn ? `<span class="tag alert1" title="${esc(d.news.warn)}">注意股</span>` : ""}</div></div>
    <div class="px" data-count="${last[4]}" data-dec="${last[4] >= 1000 ? 0 : last[4] >= 100 ? 1 : 2}">${fmtPx(last[4])}</div><div class="chg">${chgHtml(chg)}</div>
    <div class="shb">${starBtn(code).replace('class="star', 'class="btn star').replace("</button>", "<span>自選</span></button>")}
      ${Array.isArray(d.dt) && d.dt[0] != null ? `<a class="btn" href="#/daytrade" title="下一個交易日當沖、扣掉手續費和稅後賺錢的機會">當沖勝算　多 <b class="num">${Math.round(d.dt[0])}%</b>　空 <b class="num">${Math.round(d.dt[1])}%</b></a>` : ""}
      ${d.warrants ? `<a class="btn" href="#/warrants/${code}">相關權證 ${d.warrants.n_call + d.warrants.n_put} 檔</a>` : ""}
      ${S.status && S.status.static ? "" : `<a class="btn" href="#/paper/${code}">模擬下單</a>`}</div>
  </div>
  ${ratingCard(d, r, r.etf ? etfRC(RC) : RC)}
  ${r.etf ? etfInfoCard(r, RC) : ""}
  <details class="card more-info section"><summary>分數、上漲機會與理由（${HZ_NAME[S.hz]}）</summary>
  <div class="grid g3 section">
    ${hzs.map((h, i) => `<section class="card hzcard ${i === S.hz ? "cur" : ""}">
      <div class="card-h" style="margin:0"><h2>${HZ_NAME[i]}</h2><span class="note">${HZ_SPAN[i]}</span>${i === 0 ? help("score") : ""}</div>
      <div class="hzbody"><div class="hzd">${dial(h ? h.score : null, { animate: i === S.hz })}
      <div class="hzl">${h ? h.label : "資料不足"}</div></div><div class="hzs">
      ${h && h.up != null ? `<div class="stat">上漲機會 <b>${(h.up * 100).toFixed(0)}%</b>${i === 0 ? help("upprob") : ""}${base[i] != null ? `<span class="note">（一般股票 ${(base[i] * 100).toFixed(0)}%）</span>` : ""}</div>
      <div class="stat">常見漲跌 <b class="${cls(h.lo)}">${fmtPct(h.lo, 1)}</b> ～ <b class="${cls(h.hi)}">${fmtPct(h.hi, 1)}</b>${i === 0 ? help("range") : ""}</div>` : '<div class="stat muted">過去資料還不夠，暫時無法估計機率</div>'}
    </div></div></section>`).join("")}
  </div>
  ${cur ? `<section class="card section"><div class="card-h"><h2>為什麼是 ${Math.round(cur.score)} 分？</h2><span class="note">影響最大的幾個原因（未來 ${HZ_SHORT[S.hz]}）</span></div>
    <div class="why"><div class="plus"><h3>加分（偏多的理由）</h3><ul>${cur.pos.length ? cur.pos.map((t) => `<li><i>＋</i>${esc(t)}</li>`).join("") : '<li class="muted">沒有明顯的加分理由</li>'}</ul></div>
    <div class="minus"><h3>扣分（偏空的理由）</h3><ul>${cur.neg.length ? cur.neg.map((t) => `<li><i>－</i>${esc(t)}</li>`).join("") : '<li class="muted">沒有明顯的扣分理由</li>'}</ul></div></div>
    <p class="note" style="margin:14px 0 0">分數主要看這檔股票和其他股票比起來條件好不好（占 3/4），再加上大盤氣氛（占 1/4）。它目前的條件贏過全市場 ${Math.round(cur.pct * 100)}% 的股票。${cur.n ? `上漲機會是根據過去 ${fmtInt(cur.n)} 個分數差不多的例子統計出來的。` : ""}${(S.latest.model?.[HZ[S.hz]]?.rel ?? 1) < 0.4 ? "這個期間的分數最近不太準，所以先調得比較保守（靠近 50 分）。" : ""}</p></section>` : ""}
  </details>
  <section class="card section"><div class="card-h"><h2>股價走勢</h2><div class="seg" id="rng" style="margin-left:auto"><button data-n="60">3 個月</button><button data-n="120" class="on">6 個月</button><button data-n="250">1 年</button></div></div>
    <div class="chart" id="kchart"></div></section>
  ${d.news ? `<details class="card more-info section"${d.news.disp || d.news.warn ? " open" : ""}><summary>相關新聞與公告</summary>${stockNewsCard(d.news)}</details>` : ""}
  <details class="card more-info section"><summary>法人動向與基本面</summary>
  <div class="grid g2 section">
    <section class="card"><div class="card-h"><h2>法人與散戶動向</h2><span class="note">近 20 個交易日，單位：張</span></div>
      <div class="kv" style="margin-bottom:14px">
        <div><span>外資近 5 天</span><b class="${cls(sum(1, 5))}">${fmtInt(sum(1, 5))}</b></div>
        <div><span>投信近 5 天</span><b class="${cls(sum(2, 5))}">${fmtInt(sum(2, 5))}</b></div>
        <div><span>自營商近 5 天</span><b class="${cls(sum(3, 5))}">${fmtInt(sum(3, 5))}</b></div>
        <div><span>融資（散戶借錢買）</span><b>${fmtInt(mbNow)}</b>${mbNow != null && mb20 ? `<span class="${cls(mbNow - mb20)}">20 日 ${mbNow >= mb20 ? "+" : ""}${fmtInt(mbNow - mb20)}</span>` : ""}</div>
      </div>
      <h3>外資每天買進（紅）或賣出（綠）</h3><div class="chart" id="cfi"></div>
      <h3 style="margin-top:10px">投信每天買進（紅）或賣出（綠）</h3><div class="chart" id="cit"></div>
    </section>
    <section class="card"><div class="card-h"><h2>公司賺不賺錢（基本面）</h2><span class="note">${f.rev_ym ? "營收 " + f.rev_ym.slice(0, 3) + "/" + f.rev_ym.slice(3) : ""}${f.q ? "・財報 " + f.q : ""}</span></div>
      <div class="kv">
        <div><span>本益比（越低越便宜）</span><b>${f.pe ? f.pe.toFixed(1) + " 倍" : "—"}</b></div>
        <div><span>股價淨值比</span><b>${f.pb ? f.pb.toFixed(2) + " 倍" : "—"}</b></div>
        <div><span>殖利率（股利÷股價）</span><b>${f.yld != null ? f.yld.toFixed(2) + "%" : "—"}</b></div>
        <div><span>上月營收比去年同月</span><b class="${cls(f.rev_yoy)}">${f.rev_yoy != null ? fmtPct(f.rev_yoy / 100, 1) : "—"}</b></div>
        <div><span>今年累計營收比去年</span><b class="${cls(f.rev_cum_yoy)}">${f.rev_cum_yoy != null ? fmtPct(f.rev_cum_yoy / 100, 1) : "—"}</b></div>
        <div><span>毛利率</span><b>${f.gm != null ? f.gm.toFixed(1) + "%" : "—"}</b></div>
        <div><span>本業利潤率</span><b>${f.om != null ? f.om.toFixed(1) + "%" : "—"}</b></div>
        <div><span>每股盈餘 EPS（${f.eps_q || "累計"}）</span><b>${f.eps != null ? f.eps.toFixed(2) : "—"}</b></div>
      </div>
      ${d.fut ? `<div class="card-h" style="margin-top:18px"><h2>個股期貨</h2>${help("basis")}</div>
        <div class="kv"><div><span>${esc(d.fut.c)} 近月</span><b>${fmtPx(d.fut.close)}</b></div><div><span>期現價差</span><b class="${cls(d.fut.basis)}">${fmtPct(d.fut.basis)}</b></div>
        <div><span>成交量</span><b>${fmtInt(d.fut.vol)} 口</b></div><div><span>未平倉</span><b>${fmtInt(d.fut.oi)} 口</b></div></div>` : ""}
      ${d.warrants ? `<div class="card-h" style="margin-top:18px"><h2>比較划算的權證</h2>${help("quality")}<a class="more" href="#/warrants/${code}">全部 ${d.warrants.n_call + d.warrants.n_put} 檔</a></div>
        ${miniWarrants(d.warrants)}` : ""}
    </section>
  </div></details>${disclaimer}`;
  const draw = (n) => candleChart($("#kchart"), d.hist, n);
  let curN = 120;
  draw(curN);
  $("#rng").addEventListener("click", (e) => {
    const b = e.target.closest("[data-n]"); if (!b) return;
    $$("#rng button").forEach((x) => x.classList.toggle("on", x === b)); curN = +b.dataset.n; draw(curN);
  });
  const c20 = chips.slice(-20);
  barChart($("#cfi"), c20.map((c) => c[0]), c20.map((c) => c[1]), { unit: " 張" });
  barChart($("#cit"), c20.map((c) => c[0]), c20.map((c) => c[2]), { unit: " 張" });
  onResize(() => { if (location.hash === "#/stock/" + code) { draw(curN); barChart($("#cfi"), c20.map((c) => c[0]), c20.map((c) => c[1]), { unit: " 張" }); barChart($("#cit"), c20.map((c) => c[0]), c20.map((c) => c[2]), { unit: " 張" }); } });
}
function miniWarrants(w) {
  const pick = [...(w.calls || []).slice(0, 2), ...(w.puts || []).slice(0, 2)];
  if (!pick.length) return '<p class="note">沒有可評估的權證。</p>';
  return `<div class="list" style="margin:0 -22px">${pick.map((p) => `<a class="row" href="#/warrants/${p.u}"><div class="nm"><b>${esc(p.n)}</b><span>${p.c}・${p.t === "C" ? "認購" : "認售"}・剩 ${p.days} 天</span></div><div class="px">${fmtPx(p.P)}</div><div class="ch"><span class="q ${p.q >= 75 ? "hi" : p.q >= 55 ? "md" : "lo"}">${Math.round(p.q)}</span></div><div class="sb small muted">${esc(p.why[0])}</div></a>`).join("")}</div>`;
}

let resizeFn = null, resizeT = null;
function onResize(fn) { resizeFn = fn; }
addEventListener("resize", () => { clearTimeout(resizeT); resizeT = setTimeout(() => resizeFn && resizeFn(), 200); });

// ====================================================================== 權證
async function vWarrants(tok, u) {
  if (u) return vWarrantsOf(tok, u);
  const wp = await api("warrant_picks").catch(() => null);
  if (tok !== routeToken) return;
  if (!wp) { view.innerHTML = `<h1>權證</h1><div class="card empty"><h2>權證資料準備中</h2><p>下次更新資料後就會出現。</p></div>`; return; }
  view.innerHTML = `<h1>權證</h1>
  <p class="lead">先選一檔股票，再挑划算的權證。看漲買「認購」、看跌買「認售」。推薦度同時看兩件事：權證本身划不划算，以及股票本身看漲還是看跌。</p>
  <div class="filters"><input type="text" id="wu" placeholder="輸入股票代號或名稱，例如 2330" style="min-width:260px" aria-label="搜尋標的"></div>
  <div id="wulist"></div>
  <section class="card flush section"><div class="card-h" style="padding:18px 22px 4px"><h2>今日精選</h2>${help("rec")}<span class="note">每檔股票只挑一檔最划算的；只列今天有成交、條件 60 分以上、而且看漲看跌方向和股票分數一致的</span></div>
    ${warrantTable(wp.picks, true)}</section>${disclaimer}`;
  const draw = () => {
    const q = $("#wu").value.trim().toLowerCase();
    const list = (wp.underlyings || []).filter((x) => !q || x.u.toLowerCase().includes(q) || (x.n || "").toLowerCase().includes(q)).slice(0, q ? 30 : 12);
    $("#wulist").innerHTML = `<div class="filters">${list.map((x) => `<a class="btn" href="#/warrants/${x.u}">${esc(x.n)} <span class="muted num">${x.u}</span> <span class="tag">${x.nc + x.np} 檔</span></a>`).join("")}${q && !list.length ? '<span class="note">找不到這個標的的權證</span>' : ""}</div>`;
  };
  $("#wu").addEventListener("input", draw);
  draw();
}
function warrantTable(rows, showU) {
  if (!rows || !rows.length) return '<div class="empty"><p>目前沒有符合條件的權證。</p></div>';
  return `<div class="tbl-wrap"><table class="tbl"><thead><tr>
    <th>權證</th>${showU ? "<th>股票分數</th>" : ""}<th>推薦度${help("rec")}</th><th>條件分數${help("quality")}</th><th>價格</th><th>價內外${help("money")}</th><th>剩幾天到期${help("days")}</th>
    <th>槓桿${help("lev")}</th><th>貴不貴（權證／股票波動）${help("iv")}</th><th>買賣價差${help("spread")}</th><th>每天耗損${help("theta")}</th><th style="text-align:left">白話說明</th></tr></thead><tbody>
    ${rows.map((p) => `<tr><td><b>${esc(p.n)}</b><br><span class="muted small">${p.c}・${p.t === "C" ? "認購" : "認售"}${showU ? "・" + esc(p.un) : ""}</span></td>
      ${showU ? `<td>${p.us ? pill(p.us[1], "股票中期（1 個月）分數") : "—"}</td>` : ""}
      <td><span class="q ${p.rec >= 70 ? "hi" : p.rec >= 50 ? "md" : "lo"}">${Math.round(p.rec)}</span></td>
      <td>${Math.round(p.q)}</td><td>${fmtPx(p.P)}</td><td class="${p.money >= 0 ? "" : "muted"}">${p.money >= 0 ? "價內 " : "價外 "}${(Math.abs(p.money) * 100).toFixed(1)}%</td>
      <td>${p.days}</td><td>${p.lev != null ? p.lev.toFixed(1) + " 倍" : "—"}</td>
      <td data-l="權證／股票波動">${p.iv != null ? (p.iv * 100).toFixed(0) + "%" : "—"} / ${p.hv != null ? (p.hv * 100).toFixed(0) + "%" : "—"}</td>
      <td>${p.spread != null ? (p.spread * 100).toFixed(1) + "%" : "無報價"}</td><td>${p.theta != null ? (p.theta * 100).toFixed(2) + "%" : "—"}</td>
      <td class="txt">${esc(p.why.join("；"))}</td></tr>`).join("")}</tbody></table></div>`;
}
let wTab = "C";
async function vWarrantsOf(tok, u) {
  const w = await api("warrants/" + u);
  if (tok !== routeToken) return;
  const r = S.byCode[u];
  const name = r ? r.n : u === "IX0001" ? "臺股指數" : u;
  const sc = r ? r.s : u === "IX0001" ? HZ.map((h) => S.latest.market.horizons[h].score) : null;
  const sMid = sc ? sc[S.hz] : null;
  const advice = sMid == null ? "" : sMid >= 60 ? `這檔股票未來 ${HZ_SHORT[S.hz]}是 ${Math.round(sMid)} 分（${labelOf(sMid)}），看漲，比較適合買認購權證。` : sMid <= 40 ? `這檔股票未來 ${HZ_SHORT[S.hz]}是 ${Math.round(sMid)} 分（${labelOf(sMid)}），看跌，比較適合買認售權證。` : `這檔股票未來 ${HZ_SHORT[S.hz]}是 ${Math.round(sMid)} 分，看不出明顯方向，建議先觀望，或只考慮條件特別好的權證。`;
  if (sMid != null && sMid <= 40) wTab = "P"; else if (sMid != null && sMid >= 60) wTab = "C";
  view.innerHTML = `<p><a class="note" href="#/warrants">← 回到權證</a></p>
    <div class="sh"><div><h1 style="margin-bottom:2px">${esc(name)} 的權證</h1><div class="muted small">認購 ${w.n_call} 檔、認售 ${w.n_put} 檔，依條件由好到差列出前 40 檔</div></div>
      ${sc ? `<div style="display:flex;gap:8px;align-items:center">${sc.map((s, i) => `<span class="small muted">${HZ_NAME[i]}</span>${pill(s)}`).join("")}</div>` : ""}
      ${r ? `<a class="btn" href="#/stock/${u}" style="margin-left:auto">看這檔股票的分析</a>` : ""}</div>
    ${advice ? `<div class="warnbox">${esc(advice)}</div>` : ""}
    <div class="section"><div class="seg" id="wtab"><button data-t="C">認購（看漲）</button><button data-t="P">認售（看跌）</button></div></div>
    <section class="card flush section" id="wtbl"></section>${disclaimer}`;
  const draw = () => {
    $$("#wtab button").forEach((b) => b.classList.toggle("on", b.dataset.t === wTab));
    $("#wtbl").innerHTML = warrantTable(wTab === "C" ? w.calls : w.puts, false);
  };
  $("#wtab").addEventListener("click", (e) => { const b = e.target.closest("[data-t]"); if (b) { wTab = b.dataset.t; draw(); } });
  draw();
}

// ====================================================================== 期貨
async function vFutures(tok) {
  const F = await api("futures");
  if (tok !== routeToken) return;
  const M = S.latest.market, hz = HZ[S.hz], mh = M.horizons[hz], ser = M.series || {};
  const tx = F.index.find((x) => x.c === "TX");
  const basisPts = tx && M.taiex ? tx.close - M.taiex : null;
  view.innerHTML = `<h1>期貨</h1><p class="lead">台指期就是押大盤會漲還是會跌，所以直接用大盤分數判斷方向。下面另外列出外資在期貨上押多押空、期貨和現貨的價差等，幫你看市場氣氛。個股期貨則看那檔股票本身的分數。</p>
  <section class="card hero glow"><span class="glow-ring"></span>
    <div class="dial-wrap">${dial(mh.score, { size: "lg" })}<div class="verdict">台指期${mh.label}</div><div class="note">未來 ${HZ_SHORT[S.hz]}</div></div>
    <div class="hero-side">
      <div class="idx"><span class="muted">臺股期貨 ${tx ? tx.month.slice(0, 4) + "/" + tx.month.slice(4) : ""}</span><span class="big" ${tx ? `data-count="${tx.close}"` : ""}>${tx ? fmtPx(tx.close) : "—"}</span><span class="chg">${chgHtml(tx && tx.chg)}</span></div>
      <div class="kv" style="margin-top:14px">
        <div><span>期貨比現貨${help("basis")}</span><b class="${cls(basisPts)}">${basisPts != null ? (basisPts >= 0 ? "高 " : "低 ") + Math.abs(basisPts).toFixed(0) + " 點" : "—"}</b></div>
        <div><span>外資押漲／押跌${help("foi")}</span><b class="${cls(M.foi)}">${M.foi != null ? (M.foi >= 0 ? "押漲 " : "押跌 ") + fmtInt(Math.abs(M.foi)) + " 口" : "—"}</b></div>
        <div><span>外資近 5 天加碼</span><b class="${cls(M.foi5)}">${M.foi5 != null ? (M.foi5 >= 0 ? "+" : "") + fmtInt(M.foi5) + " 口" : "—"}</b></div>
        <div><span>選擇權看跌／看漲比${help("pc")}</span><b>${M.pc != null ? M.pc.toFixed(1) + "%" : "—"}</b></div>
      </div>
      <ul class="facts">${mh.pos.length ? `<li>有利大盤：${esc(mh.pos.join("、"))}</li>` : ""}${mh.neg.length ? `<li>不利大盤：${esc(mh.neg.join("、"))}</li>` : ""}</ul>
    </div>
  </section>
  <div class="grid g3 section">
    <section class="card"><div class="card-h"><h2>外資在期貨上押漲（正）或押跌（負）</h2><span class="note">口</span></div><div class="chart" id="cfoi"></div></section>
    <section class="card"><div class="card-h"><h2>加權指數</h2></div><div class="chart" id="ctx"></div></section>
    <section class="card"><div class="card-h"><h2>選擇權看跌／看漲比</h2><span class="note">%</span></div><div class="chart" id="cpc"></div></section>
  </div>
  <section class="card flush section"><div class="card-h" style="padding:18px 22px 4px"><h2>指數期貨</h2></div>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>商品</th><th>月份</th><th>收盤</th><th>漲跌</th><th>成交量</th><th>未平倉${help("oi")}</th></tr></thead><tbody>
    ${F.index.map((x) => `<tr><td><b>${esc(x.n)}</b></td><td>${x.month.slice(0, 4)}/${x.month.slice(4)}</td><td>${fmtPx(x.close)}</td><td>${chgHtml(x.chg)}</td><td>${fmtInt(x.vol)}</td><td>${fmtInt(x.oi)}</td></tr>`).join("")}</tbody></table></div></section>
  <section class="card flush section"><div class="card-h" style="padding:18px 22px 4px"><h2>個股期貨</h2><span class="note">依成交量排序；分數是那檔股票本身的分數</span></div>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>標的</th><th>期貨價</th><th>現貨價</th><th>期貨比現貨${help("basis")}</th><th>成交量</th><th>未平倉增減${help("oi")}</th>${HZ.map((_, i) => `<th>${hzTag(i)}</th>`).join("")}</tr></thead><tbody>
    ${F.stock.slice(0, 80).map((x) => `<tr style="cursor:pointer" onclick="location.hash='#/stock/${x.stock}'"><td><b>${esc(x.n)}</b> <span class="muted small">${x.stock}・${x.c}</span></td><td>${fmtPx(x.close)}</td><td>${fmtPx(x.spot)}</td>
      <td class="${cls(x.basis)}">${fmtPct(x.basis)}</td><td>${fmtInt(x.vol)}</td><td class="${cls(x.oi_chg)}">${x.oi_chg != null ? (x.oi_chg >= 0 ? "+" : "") + fmtInt(x.oi_chg) : "—"}</td>
      ${(x.s || [null, null, null]).map((s) => `<td>${pill(s)}</td>`).join("")}</tr>`).join("") || '<tr><td colspan="9">暫無資料</td></tr>'}</tbody></table></div></section>${disclaimer}`;
  const draw = () => {
    lineChart($("#cfoi"), ser.days || [], ser.foi || [], { color: "var(--blue)", fmt: (v) => fmtInt(v), zero: true });
    lineChart($("#ctx"), ser.days || [], ser.taiex || [], { color: "var(--ink-2)", fmt: (v) => fmtPx(v) });
    lineChart($("#cpc"), ser.days || [], ser.pc || [], { color: "var(--brass)", fmt: (v) => v.toFixed(0), ref: 100, refLabel: "100" });
  };
  draw(); onResize(() => location.hash === "#/futures" && draw());
}

// ====================================================================== 當沖
let dtSide = null;
function dtPill(win, side) {
  if (win == null) return "p-mid";
  if (win >= 0.55) return side === "long" ? "p-up2" : "p-dn2";
  if (win > 0.5) return side === "long" ? "p-up1" : "p-dn1";
  return "p-mid";
}
let dtShapeOnly = false;
function dtIntraCard(IT) {
  const rows = IT.names.map((n) => { const r = IT.rule[n] || {}; return `<tr><td><b>${esc(n)}</b></td><td>${pctTxt(r.base)}</td><td>${r.th != null ? `<span class="up">會預測</span>` : '<span class="muted">不預測</span>'}</td><td>${r.th != null ? `${pctTxt(r.prec)}<br><span class="muted small">機率 ${pctTxt(r.th)} 以上・約 ${r.per_day} 檔／天</span>` : '<span class="muted small">達不到把握標準</span>'}</td></tr>`; }).join("");
  return `<details class="card more-info section"><summary>隔天走勢怎麼預測、準不準</summary>
    <p style="margin:0 0 10px">依隔天的日 K 分成五種型態。模型每 5 天用過去 120 個交易日重新學一次，再用最近 ${IT.days} 個交易日、模型「當時」的預測對答案，只有明顯比瞎猜準的型態才會預測。${help("dtshape")}</p>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>型態</th><th>一般情況出現比例</th><th>目前</th><th>預測到時真的出現</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${S.liveShape && S.liveShape.n ? `<p class="note" style="margin:10px 0 0">前瞻實測（真正事前存下的預測）：已到期 ${S.liveShape.n} 筆，${pctTxt(S.liveShape.hit)} 真的出現預測的型態。</p>` : ""}
    <p class="note" style="margin:10px 0 0">高點／低點範圍：過去 ${IT.days} 天，「8 成範圍」實際涵蓋了 ${pctTxt(IT.cov_up)} 的高點、${pctTxt(IT.cov_dn)} 的低點。${help("dtrange")}</p></details>`;
}
async function vDayTrade(tok) {
  const d = await api("daytrade").catch(() => null);
  try { const lv = await api("live"); S.liveShape = lv && lv.dt && lv.dt.shape; } catch { }
  if (tok !== routeToken) return;
  if (!d) { view.innerHTML = `<h1>當沖</h1><div class="card empty"><h2>當沖分析準備中</h2><p>下次資料更新後就會出現。</p></div>`; return; }
  const M = d.model, L = M.long, Sx = M.short;
  const sideOk = (x) => x && x.avg > 0 && x.win > 0.5;
  if (!dtSide) dtSide = d.long_ok !== d.short_ok ? (d.long_ok > d.short_ok ? "long" : "short") : (sideOk(M.short) && !sideOk(M.long) ? "short" : "long");
  const pctS = (x) => (x * 100).toFixed(1) + "%";
  const sv = (x) => x == null ? "—" : `<span class="${cls(x)}">${x > 0 ? "+" : ""}${(x * 100).toFixed(2)}%</span>`;
  const IT = M.intraday;
  const statLine = (x, name) => x ? `${name}扣掉成本後 <b class="num">${pctS(x.win)}</b> 的機會賺錢，平均每筆 ${sv(x.avg)}` : `${name}：資料不足`;
  view.innerHTML = `<h1 class="grad">當沖</h1>
  <p class="lead">依 ${dayFull(d.day)} 收盤資料，估計<b>下一個交易日</b>「開盤買進、收盤前賣出」（或反過來先賣後買）能賺錢的機會。勝算已經扣掉手續費（6 折）和當沖證交稅，一買一賣約 ${(d.cost * 100).toFixed(2)}%。只看每天成交 1 億元以上、股價 10 元以上的股票，共 ${d.universe} 檔。</p>
  <a class="card checklink" href="#/check">${svgI("target")}<span><b>過去成績：先買後賣${sideOk(L) ? "有優勢" : "目前沒有優勢"}、先賣後買${sideOk(Sx) ? "有優勢" : "目前沒有優勢"}</b><span class="note">照分數先買後賣，${statLine(L, "")}；先賣後買，${statLine(Sx, "")}。詳細請看「實測對答案」。</span></span></a>
  <div class="section filters"><div class="seg" id="dtab"><button data-s="long">做多（先買後賣）</button><button data-s="short">做空（先賣後買）</button></div>
    ${IT ? `<label class="chk"><input type="checkbox" id="dtshonly"${dtShapeOnly ? " checked" : ""}> 只看有走勢預測的</label>` : ""}</div>
  ${IT ? dtIntraCard(IT) : ""}
  <div id="dtwarn"></div>
  <section class="card flush section" id="dtlist"></section>
  <div class="section">
    <section class="card"><h3>目前最看重的指標</h3><p class="note" style="margin:2px 0 8px">紅色＝數字越高越適合先買後賣，綠色＝數字越高越適合先賣後買；越長影響越大</p><div class="bars" id="dtfw"></div></section>
  </div>
  <p class="disclaimer">當沖風險非常高：手續費和稅會吃掉大部分利潤，盤中漲跌也可能遠超過停損參考。勝算是過去的統計，不保證明天一定如此，也不是投資建議。請先確認已開通當沖資格，並嚴格控制買賣的金額。</p>`;
  const draw = () => {
    $$("#dtab button").forEach((b) => b.classList.toggle("on", b.dataset.s === dtSide));
    const rows = d[dtSide] || [];
    const okN = rows.filter((r) => r.ok).length;
    const sideStat = dtSide === "long" ? L : Sx;
    $("#dtwarn").innerHTML = okN ? `<div class="warnbox section">今天有 <b>${okN}</b> 檔標示「推薦」：過去條件差不多的股票，扣掉成本後賺錢的機會超過一半，而且平均是賺的。其他只供觀察。</div>` :
      `<div class="warnbox section">這個方向今天<b>沒有</b>推薦的股票：過去條件差不多的股票，扣掉成本後平均還是虧錢${sideOk(sideStat) ? "" : "，整體來看這個方向目前也沒有優勢"}。下面的名單只供觀察，不建議照做。</div>`;
    const shown = IT && dtShapeOnly ? rows.filter((r) => r.sh) : rows;
    const rg = (x, sign, px) => {
      if (!x) return "—";
      const f = (v) => sign + (v * 100).toFixed(1) + "%", pp = (v) => fmtPx(px * (1 + (sign === "+" ? v : -v)));
      const band = x[0] < 0.001 ? `8 成在 ${f(x[2])} 以內` : `8 成在 ${f(x[0])}～${f(x[2])}`;
      return `<b>${f(x[1])}</b> <span class="muted small">（中間值）</span><br><span class="muted small">${band}${px ? `<br>約 ${pp(x[0])}～${pp(x[2])} 元` : ""}</span>`;
    };
    const shCell = (r) => r.sh ? `<span class="tag shp sh${IT.names.indexOf(r.sh.k)}">${esc(r.sh.k)}</span><br><span class="muted small">機率 ${pctTxt(r.sh.p)}；過去類似預測 ${pctTxt(r.sh.prec)} 真的這樣（一般 ${pctTxt(r.sh.base)}）${(r.sh.why || []).length ? `<br>依據：${esc(r.sh.why.join("；"))}` : ""}</span>` : (IT ? '<span class="muted small">沒把握，不預測</span>' : "—");
    $("#dtlist").innerHTML = shown.length ? `<div class="tbl-wrap"><table class="tbl dttbl"><thead><tr><th>股票</th><th>收盤</th><th>勝算${help("dtwin")}</th><th>平均每筆</th>${IT ? `<th style="text-align:left">隔天走勢${help("dtshape")}</th><th>高點（比開盤）${help("dtrange")}</th><th>低點（比開盤）</th>` : `<th>停利參考${help("dttp")}</th><th>停損參考${help("dtsl")}</th>`}<th>每天平均震盪</th><th>每天成交</th><th style="text-align:left">理由</th></tr></thead><tbody>
      ${shown.map((r) => `<tr style="cursor:pointer" onclick="location.hash='#/stock/${r.c}'"><td><b>${esc(r.n)}</b> ${r.al ? '<span class="tag alert1">注意股</span> ' : ""}${r.ok ? `<span class="pill ${dtSide === "long" ? "p-up2" : "p-dn2"}" style="height:20px;min-width:0;font-size:12px">推薦</span>` : ""}<br><span class="muted small">${r.c}・${esc(r.m)}</span></td>
        <td>${fmtPx(r.px)}<br>${chgHtml(r.chg)}</td>
        <td><span class="pill ${dtPill(r.win, dtSide)}" title="扣成本後勝率">${(r.win * 100).toFixed(1)}%</span></td><td>${sv(r.avg)}</td>
        ${IT ? `<td class="txt">${shCell(r)}</td><td>${rg(r.up, "+", r.px)}</td><td>${rg(r.dn, "−", r.px)}</td>` : `<td>${r.tp != null ? (dtSide === "long" ? "+" : "−") + Math.abs(r.tp * 100).toFixed(1) + "%" : "—"}</td>
        <td>${r.sl != null ? (dtSide === "long" ? "−" : "+") + Math.abs(r.sl * 100).toFixed(1) + "%" : "—"}</td>`}
        <td>${r.atr != null ? (r.atr * 100).toFixed(1) + "%" : "—"}</td><td>${r.val != null ? r.val.toFixed(1) + " 億" : "—"}</td>
        <td class="txt">${esc((r.why || []).join("；"))}</td></tr>`).join("")}</tbody></table></div>` : `<div class="empty"><p>${IT && dtShapeOnly ? "這個方向今天沒有能預測走勢型態的股票（模型沒把握的一律不預測）。" : "今天沒有可評估的標的。"}</p></div>`;
    FX.enhance($("#dtlist"));
    const fs = (M.factors || []).slice(0, 10), mx = Math.max(...fs.map((f) => Math.abs(f.w)), 1e-6);
    $("#dtfw").innerHTML = fs.map((f) => `<div class="b" title="最近 IC ${f.ic}"><span class="nm">${esc(f.name)}</span><div class="sbar"><div class="track"><div class="fill ${f.w >= 0 ? "u" : "d"}" style="left:${f.w >= 0 ? 50 : 50 - Math.abs(f.w) / mx * 50}%;width:${Math.abs(f.w) / mx * 50}%"></div></div></div><span class="v small"></span></div>`).join("");
  };
  $("#dtab").addEventListener("click", (e) => { const b = e.target.closest("[data-s]"); if (b) { dtSide = b.dataset.s; draw(); } });
  const cb = $("#dtshonly"); if (cb) cb.addEventListener("change", () => { dtShapeOnly = cb.checked; draw(); });
  draw();
  onResize(() => location.hash === "#/daytrade" && draw());
}

// ====================================================================== 自選
async function vWatch(tok) {
  await loadWatch();
  if (tok !== routeToken) return;
  const rows = S.watch.map((c) => S.byCode[c]).filter(Boolean);
  view.innerHTML = `<h1>我的自選</h1><p class="lead">在任何股票旁點星號就能加入。${S.status && S.status.static ? "雲端版的自選存在這支手機（或這個瀏覽器）裡。" : "自選清單存在你的電腦上，電腦和手機開啟時看到的是同一份。"}</p>
    ${rows.length ? `<section class="card flush"><div class="list">${rowsHead3("", 0)}${rows.map((r) => stockRow(r, { mode: "three" })).join("")}</div></section>` :
      `<div class="card empty"><h2>還沒有自選股</h2><p>用上方搜尋找到股票後，點「自選」星號加入，就能在這裡一次看到它們的分數。</p><a class="btn primary" href="#/stocks">去選股</a></div>`}${disclaimer}`;
}

// ====================================================================== 分數怎麼算
async function vModel(tok) {
  const m = await api("model");
  let tu = null;
  try { tu = await api("tuning"); } catch { }
  if (tok !== routeToken) return;
  view.innerHTML = `<h1>分數怎麼算</h1>
  <p class="lead">分數由約 35 項指標組成，每項指標占的比重不一樣。下面列出每個期間影響最大的指標：<b>紅色</b>代表數字越高越加分，<b>綠色</b>代表數字越高越扣分，長條越長影響越大。比重怎麼決定、準不準，請看 <a href="#/check" style="color:var(--brass)">實測對答案</a>。資料期間 ${dayFull(m.first_day)}～${dayFull(m.last_day)}，共 ${m.days} 個交易日。</p>
  ${HZ.map((h, i) => `<section class="card section"><div class="card-h"><h2>${HZ_NAME[i]}：預測未來 ${HZ_SHORT[i]}</h2><span class="note">目前做法：${esc(((tu && tu.main) || {})[h]?.name || "預設做法")}</span></div>
      <div class="bars fw2" id="fw${i}"></div></section>`).join("")}
  <p class="disclaimer">比重每天收盤後依實測結果自動更新。累積的資料越多，越可信。</p>`;
  const draw = () => HZ.forEach((h, i) => {
    const x = m.horizons[h];
    const fs = (x.factors || []).slice(0, 16), mx = Math.max(...fs.map((f) => Math.abs(f.w)), 1e-6);
    $("#fw" + i).innerHTML = fs.map((f) => `<div class="b" title="${esc(f.group)}類指標；最近 ${accLabel(f.ic).t}"><span class="nm">${esc(f.name)}</span><div class="sbar"><div class="track"><div class="fill ${f.w >= 0 ? "u" : "d"}" style="left:${f.w >= 0 ? 50 : 50 - Math.abs(f.w) / mx * 50}%;width:${Math.abs(f.w) / mx * 50}%"></div></div></div><span class="v small">${f.group}</span></div>`).join("");
  });
  draw(); onResize(() => location.hash === "#/model" && draw());
}
function calibChart(box, cal, base) {
  const W = Math.max(240, box.clientWidth), H = 150, PB = 20, PT = 8, PR = 40;
  const vals = (cal || []).map((c) => c ? c.up : null);
  if (!vals.some((v) => v != null)) { box.innerHTML = '<p class="note">資料累積中</p>'; return; }
  const lo = Math.max(0, Math.min(base ?? 0.5, ...vals.filter((v) => v != null)) - 0.05), hi = Math.min(1, Math.max(base ?? 0.5, ...vals.filter((v) => v != null)) + 0.05);
  const pw = W - PR, step = pw / 10, y = (v) => PT + (hi - v) / (hi - lo) * (H - PT - PB);
  let b = "";
  vals.forEach((v, i) => { if (v == null) return; b += `<rect x="${i * step + 2}" y="${y(v)}" width="${step - 4}" height="${H - PB - y(v)}" rx="3" fill="${v >= (base ?? 0.5) ? "var(--up)" : "var(--down)"}" opacity=".85"><title>分數 ${i * 10}～${i * 10 + 10} 百分位：${(v * 100).toFixed(1)}% 上漲（${cal[i].n} 筆）</title></rect>`; });
  const bl = base != null ? `<line x1="0" x2="${pw}" y1="${y(base)}" y2="${y(base)}" stroke="var(--ink)" stroke-dasharray="4 4"/><text x="4" y="${y(base) - 5}" font-size="11" fill="var(--ink-2)">全市場平均</text>` : "";
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><g class="axis grid">${niceTicks(lo, hi, 3).map((t) => `<line x1="0" x2="${pw}" y1="${y(t)}" y2="${y(t)}"/><text x="${W - 2}" y="${y(t) + 4}" text-anchor="end">${(t * 100).toFixed(0)}%</text>`).join("")}
    <text x="0" y="${H - 4}">分數低</text><text x="${pw}" y="${H - 4}" text-anchor="end">分數高</text></g>${b}${bl}</svg>`;
}

// ====================================================================== 國際市場與消息面
function spark(vals, up) {
  const v = (vals || []).filter((x) => x != null);
  if (v.length < 2) return "";
  const W = 84, H = 26, lo = Math.min(...v), hi = Math.max(...v), r = hi - lo || 1;
  const pts = v.map((x, i) => `${(i / (v.length - 1) * W).toFixed(1)},${(H - 2 - (x - lo) / r * (H - 4)).toFixed(1)}`).join(" ");
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${up ? "var(--up)" : "var(--down)"}" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
}
function globalCard(G) {
  if (!G || !G.rows || !G.rows.length) return "";
  const fmtV = (r) => r.unit === "pt" ? r.v.toFixed(2) + "%" : r.v >= 1000 ? fmtInt(Math.round(r.v)) : r.v.toFixed(r.v >= 100 ? 1 : 2);
  const ch = (r, x) => x == null ? "—" : r.unit === "pt" ? `<span class="${cls(x)}">${x > 0 ? "+" : ""}${x.toFixed(2)}</span>` : chgHtml(x, 1);
  const NOTE = { "^SOX": "台股電子股的風向球", "^IXIC": "美國科技股", "^GSPC": "美國大型股", "TSM": "台積電在美國的股價", "^VIX": "越高代表市場越緊張", "^TNX": "利率；變化以百分點計", "TWD=X": "數字變大＝台幣貶值", "DX-Y.NYB": "美元強弱", "^N225": "日本股市", "CL=F": "國際油價" };
  return `<section class="card flush"><div class="card-h" style="padding:18px 22px 4px"><h2>${svgI("globe")} 國際市場</h2>${help("glob")}<a class="more" href="#/global">看國際股市分析</a></div>
    <div class="tbl-wrap"><table class="tbl gtbl"><thead><tr><th style="text-align:left">項目</th><th>最新</th><th>1 日</th><th>1 週</th><th class="hide-s2">1 個月</th><th class="hide-s">近 3 個月</th></tr></thead><tbody>
    ${G.rows.filter((r) => !["^DJI", "^KS11", "^HSI", "000001.SS", "^GDAXI", "NVDA", "GC=F"].includes(r.sym)).map((r) => `<tr><td style="text-align:left"><b>${esc(r.name)}</b>${NOTE[r.sym] ? `<br><span class="muted small">${NOTE[r.sym]}</span>` : ""}</td><td class="num">${fmtV(r)}</td><td>${ch(r, r.c1)}</td><td>${ch(r, r.c5)}</td><td class="hide-s2">${ch(r, r.c20)}</td><td class="hide-s">${spark(r.spark, (r.spark[r.spark.length - 1] ?? 0) >= (r.spark[0] ?? 0))}</td></tr>`).join("")}
    </tbody></table></div><p class="note" style="padding:8px 22px 16px;margin:0">美股是前一晚的收盤。這些數字已經算進大盤分數。</p></section>`;
}
function sentTag(x) {
  if (x > 0.05) return '<span class="stag pos">利多</span>';
  if (x < -0.05) return '<span class="stag neg">利空</span>';
  return '<span class="stag">中性</span>';
}
function ago(ts) {
  if (!ts) return "";
  const d = new Date(ts * 1000), now = Date.now(), m = Math.round((now - d) / 60000);
  if (m < 60) return m + " 分鐘前";
  if (m < 60 * 24) return Math.round(m / 60) + " 小時前";
  return `${d.getMonth() + 1}/${d.getDate()}`;
}
function newsCard(N) {
  if (!N) return `<section class="card"><div class="card-h"><h2>${svgI("news")} 消息面</h2></div><p class="note">新聞資料將在下次更新後出現。</p></section>`;
  const tot = N.pos + N.neg || 1, pw = N.pos / tot * 100;
  const mood = N.mood > 0.05 ? "偏樂觀" : N.mood < -0.05 ? "偏悲觀" : "好壞參半";
  return `<section class="card flush"><div class="card-h" style="padding:18px 22px 4px"><h2>${svgI("news")} 消息面</h2>${help("news")}<span class="note" style="margin-left:auto">近兩天 ${N.n} 則財經新聞</span></div>
    <div style="padding:4px 22px 10px"><div class="moodline"><span>新聞氣氛 <b>${mood}</b></span><span class="note">好消息 ${N.pos} 則・壞消息 ${N.neg} 則</span></div>
      <div class="moodbar"><i style="width:${pw}%"></i></div>
      ${N.warn_n || N.disp_n ? `<p class="note" style="margin:8px 0 0">今天有 ${N.warn_n} 檔被列為注意股（近期漲跌或成交量異常）、${N.disp_n} 檔處置股（交易受限制，已從當沖推薦中排除）。</p>` : ""}</div>
    <ul class="newslist">${(N.heads || []).slice(0, 8).map((h) => `<li>${sentTag(h.s)}<a href="${esc(h.u)}" target="_blank" rel="noopener">${esc(h.t)}</a><span class="muted small">${esc(h.src || "")}・${ago(h.at)}</span></li>`).join("")}</ul></section>`;
}
function stockNewsCard(N) {
  if (!N) return "";
  const items = N.items || [], mops = N.mops || [];
  return `<section class="card section"><div class="card-h"><h2>${svgI("news")} 相關新聞與公告</h2>${help("news")}<span class="note">近期，依時間排列</span></div>
    ${N.disp ? `<div class="warnbox" style="margin-bottom:10px">本股目前為<b>處置股</b>：${esc(N.disp)}。處置期間每隔幾分鐘才撮合一次，買賣前還要先付清款項或股票，比較難買賣。</div>` : N.warn ? `<div class="warnbox" style="margin-bottom:10px">本股今天被列為<b>注意股</b>：${esc(N.warn)}</div>` : ""}
    ${mops.length ? `<h3>公司公告（公開資訊觀測站重大訊息）</h3><ul class="newslist tight">${mops.map((m) => `<li>${sentTag(m.s)}<span>${esc(m.t)}</span><span class="muted small">${dayStr(m.d)}</span></li>`).join("")}</ul>` : ""}
    ${items.length ? `<h3 style="margin-top:10px">新聞</h3><ul class="newslist tight">${items.map((h) => `<li>${sentTag(h.s)}<a href="${esc(h.u)}" target="_blank" rel="noopener">${esc(h.t)}</a><span class="muted small">${esc(h.src || "")}・${ago(h.at)}</span></li>`).join("")}</ul>` : '<p class="note">最近沒有提到這檔股票的新聞。</p>'}
  </section>`;
}

// ====================================================================== 實測對答案
function checkChart(box, series, h) {
  // 上：當時的大盤分數；下：之後實際漲跌（柱）
  const W = Math.max(280, box.clientWidth), H = 200, PL = 4, PR = 44, mid = 92;
  const n = series.length;
  if (n < 5) { box.innerHTML = '<p class="note">資料累積中</p>'; return; }
  const pw = W - PL - PR, x = (i) => PL + i / (n - 1) * pw;
  const ys = (v) => 8 + (85 - v) / 70 * (mid - 16);
  const rets = series.map((p) => p[2]).filter((v) => v != null);
  const rm = Math.max(0.01, ...rets.map(Math.abs));
  const yr = (v) => mid + 18 + (H - mid - 30) / 2 - v / rm * (H - mid - 30) / 2;
  const line = series.map((p, i) => `${x(i).toFixed(1)},${ys(Math.max(15, Math.min(85, p[1]))).toFixed(1)}`).join(" ");
  const bw = Math.max(1, pw / n - 0.6);
  const bars = series.map((p, i) => p[2] == null ? "" : `<rect x="${(x(i) - bw / 2).toFixed(1)}" y="${Math.min(yr(0), yr(p[2])).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.abs(yr(p[2]) - yr(0)).toFixed(1)}" fill="${p[2] >= 0 ? "var(--up)" : "var(--down)"}" opacity=".8"/>`).join("");
  const dots = series.map((p, i) => { const ok = p[2] == null ? null : (p[1] >= 55 && p[2] > 0) || (p[1] <= 45 && p[2] < 0); const bad = p[2] != null && ((p[1] >= 55 && p[2] <= 0) || (p[1] <= 45 && p[2] >= 0)); return ok || bad ? `<circle cx="${x(i).toFixed(1)}" cy="${(H - 6).toFixed(1)}" r="2.2" fill="${ok ? "var(--brass)" : "var(--muted)"}"/>` : ""; }).join("");
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    <g class="axis grid"><line x1="${PL}" x2="${PL + pw}" y1="${ys(50)}" y2="${ys(50)}"/><text x="${W - 2}" y="${ys(50) + 4}" text-anchor="end">50 分</text>
    <line x1="${PL}" x2="${PL + pw}" y1="${ys(55)}" y2="${ys(55)}" stroke-dasharray="2 4"/><line x1="${PL}" x2="${PL + pw}" y1="${ys(45)}" y2="${ys(45)}" stroke-dasharray="2 4"/>
    <text x="${W - 2}" y="${ys(80) + 4}" text-anchor="end">看多</text><text x="${W - 2}" y="${ys(20) + 4}" text-anchor="end">看空</text>
    <line x1="${PL}" x2="${PL + pw}" y1="${yr(0)}" y2="${yr(0)}"/><text x="${W - 2}" y="${yr(rm) + 10}" text-anchor="end">+${(rm * 100).toFixed(0)}%</text><text x="${W - 2}" y="${yr(-rm)}" text-anchor="end">−${(rm * 100).toFixed(0)}%</text>
    <text x="${PL}" y="${H - 14}">${dayStr(series[0][0])}</text><text x="${PL + pw}" y="${H - 14}" text-anchor="end">${dayStr(series[n - 1][0])}</text></g>
    ${bars}<polyline points="${line}" fill="none" stroke="var(--brass)" stroke-width="2" stroke-linejoin="round"/>${dots}
    <rect class="hit" x="${PL}" y="0" width="${pw}" height="${H}" fill="transparent"/></svg><div class="tip hide"></div>`;
  const svg = $("svg", box);
  svg.addEventListener("pointermove", (e) => {
    const r = svg.getBoundingClientRect(), i = Math.max(0, Math.min(n - 1, Math.round((e.clientX - r.left - PL) / pw * (n - 1))));
    const p = series[i];
    tipAt(box, `<b>${dayFull(p[0])}</b><br>當時大盤分數 ${p[1].toFixed(0)}（${labelOf(p[1])}）<br>之後 ${h} 個交易日實際 ${p[2] == null ? "尚未揭曉" : `<span class="${cls(p[2])}">${p[2] > 0 ? "+" : ""}${(p[2] * 100).toFixed(2)}%</span>`}`, e.clientX - r.left, e.clientY - r.top);
  });
  svg.addEventListener("pointerleave", () => hideTip(box));
}
function verdictOf(edge, good, bad, pre = "") {
  if (edge == null) return { t: "資料不足", c: "p-mid" };
  if (edge >= good) return { t: pre + "有參考價值", c: "p-good" };
  if (edge <= bad) return { t: pre + "不準", c: "p-bad" };
  return { t: pre + "普通", c: "p-mid" };
}
function accLabel(x) {
  if (x == null) return { t: "資料不足", c: "" };
  if (x >= 0.05) return { t: "很準", c: "acc-good" };
  if (x >= 0.02) return { t: "有用", c: "acc-good" };
  if (x > 0.005) return { t: "略有用", c: "" };
  if (x > -0.005) return { t: "沒差別", c: "muted" };
  return { t: "猜反了", c: "acc-bad" };
}
function tenTimes(p) { return p == null ? "" : `10 次裡約有 ${Math.round(p * 10)} 次是這樣`; }
async function vCheck(tok) {
  const m = await api("model");
  let dt = null, tu = null;
  try { dt = await api("daytrade"); } catch { }
  try { tu = await api("tuning"); } catch { }
  if (tok !== routeToken) return;
  const MC = m.market_check || {}, MR = m.market_rel || {};
  const P = (x, d = 0) => x == null ? "—" : (x * 100).toFixed(d) + "%";
  const R = (x, d = 2) => x == null ? "—" : `<span class="${cls(x)}">${x > 0 ? "+" : ""}${(x * 100).toFixed(d)}%</span>`;
  const DM = dt && dt.model;
  const cfgName = (part, hn) => tu ? (part === "dt" ? tu.dt : (tu.main || {})[hn])?.name || "預設做法" : "預設做法";
  const trend = (roll) => {
    const v = (roll || []).map((p) => p[1]).filter((x) => x != null);
    if (v.length < 60) return null;
    const a = v.slice(0, v.length - 40), b = v.slice(-40);
    return { early: a.reduce((s, x) => s + x, 0) / a.length, late: b.reduce((s, x) => s + x, 0) / b.length };
  };
  const ok = (x) => x && x.avg > 0 && x.win > 0.5;
  const line = (icon, cl, title, text) => `<li class="cl ${cl}"><i>${icon}</i><span><b>${title}</b>${text}</span></li>`;
  // ---- 結論卡
  const cards = HZ.map((h, i) => {
    const x = m.horizons[h], c = MC[h] || {}, tr = trend(x.ic_roll), d = HZ_SHORT[i];
    const lines = [];
    if (x.spread_avg == null) lines.push(line("…", "", "選股：", "資料累積中。"));
    else {
      const good = x.spread_avg > 0.002 && (x.spread_win ?? 0) > 0.53;
      const lvl = !good ? "沒什麼用" : (x.spread_win >= 0.65 ? "有用" : "有一點用");
      lines.push(line(good ? "✓" : "✗", good ? "ok" : "no", `選股${lvl}：`, `分數高的股票，${d}後平均比分數低的${x.spread_avg >= 0 ? "多賺" : "少賺"} ${Math.abs(x.spread_avg * 100).toFixed(1)}%，${tenTimes(x.spread_win)}。`));
    }
    if (c.call_hit != null && c.base_up != null) {
      const base = Math.max(c.base_up, 1 - c.base_up), up = c.base_up >= 0.5;
      const better = c.call_hit > base;
      lines.push(line(better ? "✓" : "✗", better ? "ok" : "no", better ? "看大盤有用：" : `看大盤還不如直接猜「${up ? "會漲" : "會跌"}」：`,
        better ? `模型猜對 ${P(c.call_hit)}，比一律猜${up ? "漲" : "跌"}（${P(base)}）準。` : `這段期間大盤大多在${up ? "漲" : "跌"}，一律猜${up ? "漲" : "跌"}就能猜對 ${P(base)}，模型只猜對 ${P(c.call_hit)}。`));
    }
    if (tr && tr.early > 0.02 && tr.late < 0) lines.push(line("!", "warn", "最近變不準了：", "最近 2 個月常猜反，所以分數先調得保守（多半在 40～60 分）。"));
    else if (x.rel != null && x.rel < 0.4) lines.push(line("!", "warn", "最近不太準：", "所以分數先調得保守（多半在 40～60 分）。"));
    else if (x.rel != null) lines.push(line("✓", "ok", "最近表現穩定：", "分數照常顯示。"));
    return `<div class="concl"><h3>${HZ_NAME[i]}<small>預測未來 ${d}</small></h3><ul>${lines.join("")}</ul><p class="note">目前做法：${esc(cfgName("main", h))}</p></div>`;
  });
  if (DM && DM.long) {
    cards.push(`<div class="concl"><h3>當沖<small>隔天開盤買、收盤賣</small></h3><ul>
      ${line(ok(DM.long) ? "✓" : "✗", ok(DM.long) ? "ok" : "no", `先買後賣${ok(DM.long) ? "有優勢" : "沒有優勢"}：`, `照分數做，扣掉手續費和稅後有 ${P(DM.long.win)} 的機會賺錢，平均每筆 ${R(DM.long.avg)}。`)}
      ${DM.short ? line(ok(DM.short) ? "✓" : "✗", ok(DM.short) ? "ok" : "no", `先賣後買${ok(DM.short) ? "有一點優勢" : "沒有優勢"}：`, `照分數做，扣掉成本後有 ${P(DM.short.win)} 的機會賺錢，平均每筆 ${R(DM.short.avg)}。`) : ""}
      </ul><p class="note">目前做法：${esc(cfgName("dt"))}</p></div>`);
  }
  // ---- 自我調整
  const tuneTable = (rows, title) => {
    if (!rows || !rows.length) return `<div><h3>${title}</h3><p class="note">資料累積中</p></div>`;
    const top = rows.slice(0, 4);
    const fixed = rows.find((r) => r.sk >= 1e11);
    if (fixed && !top.includes(fixed)) top.push(fixed);
    const mx = Math.max(0.01, ...rows.map((r) => Math.abs(r.score || 0)));
    const lab = (x) => { const a = accLabel(x); return `<span class="${a.c}" title="${x == null ? "" : "一致程度 " + x.toFixed(3)}">${a.t}</span>`; };
    return `<div><h3>${title}</h3><table class="tbl tune"><thead><tr><th>做法</th><th>整體</th><th>最近</th></tr></thead><tbody>
      ${top.map((r) => `<tr class="${r.chosen ? "on" : ""}"><td class="txt">${r.chosen ? "✓ " : ""}${esc(r.name)}<div class="tbar"><i class="${(r.score || 0) >= 0 ? "g" : "b"}" style="width:${Math.abs(r.score || 0) / mx * 100}%"></i></div></td><td>${lab(r.all)}</td><td>${lab(r.recent)}</td></tr>`).join("")}
      </tbody></table></div>`;
  };
  const EV = (tu && tu.eval) || {};
  const logs = ((tu && tu.log) || []).slice(-8).reverse();
  const hist = (tu && tu.history) || [];
  const histDays = [...new Set(hist.map((x) => x.day))];
  const PART_NAME = { short: "短期", mid: "中期", long: "長期", dt: "當沖" };
  // ---- 各期間詳細
  const sections = HZ.map((h, i) => {
    const c = MC[h], x = m.horizons[h], rc = x.recent, mr = MR[h] || {}, d = HZ_SHORT[i];
    const mv = verdictOf(c ? c.corr : null, 0.15, 0, "整體");
    const sv = verdictOf(x.rel_ic, 0.03, 0, "最近");
    const base = c && c.base_up != null ? Math.max(c.base_up, 1 - c.base_up) : null;
    return `<section class="card section"><div class="card-h"><h2>${HZ_NAME[i]}：預測未來 ${d}<span class="note" style="margin-left:8px">約 ${[5, 20, 60][i]} 個交易日</span></h2></div>
    <div class="grid g2">
      <div><div class="card-h" style="margin:0 0 6px"><h3>選股準不準</h3><span class="pill ${sv.c} sm">${sv.t}</span></div>
        ${x.top_hit != null ? `<div class="kv"><div><span>分數最高的 2 成股票，${d}後上漲的比例</span><b>${P(x.top_hit, 1)}</b><span class="note">全部股票是 ${P(x.base_hit, 1)}</span></div>
          <div><span>分數最低的 2 成股票，${d}後下跌的比例</span><b>${P(x.bot_fall, 1)}</b><span class="note">全部股票是 ${P(x.base_fall, 1)}</span></div>
          <div><span>高分股比低分股平均多賺</span><b>${R(x.spread_avg)}</b><span class="note">${tenTimes(x.spread_win)}</span></div>
          <div><span>最近準不準</span><b><span class="pill ${relInfo(x.rel).c} sm">${relInfo(x.rel).t === "低" ? "不太準" : relInfo(x.rel).t === "中" ? "普通" : "準"}</span></b><span class="note">${{ "猜反了": "最近常猜反", "沒差別": "最近分數和漲跌幾乎沒關係", "略有用": "最近略有幫助", "有用": "最近有幫助", "很準": "最近很準", "資料不足": "資料不足" }[accLabel(x.rel_ic).t]}</span></div></div>
          <p class="note" style="margin:8px 0 0">統計了 ${x.eval_days} 個交易日，每天都只用當天以前的資料打分數。</p>` : '<p class="note">資料累積中</p>'}
        <div class="grid g2" style="margin-top:14px">
          <div><h3>分數高低 vs 真的上漲的比例</h3><p class="note" style="margin:2px 0 8px">左邊是分數最低的一成、右邊是最高的一成；越往右越高，代表分數越有用（最近約 3 個月）</p><div class="chart" id="cal${i}"></div></div>
          <div><h3>準確度的變化</h3><p class="note" style="margin:2px 0 8px">線在 0 以上＝分數有用；掉到 0 以下＝那段時間猜反了</p><div class="chart" id="ic${i}"></div></div>
        </div>
        ${rc ? `<h3 style="margin-top:16px">最近一次對答案：${dayFull(rc.from)} 的分數，到 ${dayFull(rc.to)} 的結果</h3>
          <p class="note" style="margin:2px 0 8px">在每天成交 1 億元以上的股票中，挑出當天分數最高和最低的各 10 檔，看到今天實際漲跌多少。同期間大盤 ${R(rc.taiex)}、全部股票平均 ${R(rc.all_avg)}。</p>
          <div class="grid g2 rcgrid"><div><div class="rch up">分數最高的 10 檔　平均 ${R(rc.top_avg)}<span class="note">　${rc.top_up} 檔上漲</span></div>
            <ul class="rcl">${rc.top.map((r) => `<li><a href="#/stock/${r.c}">${esc(r.n)}</a><span class="num">${R(r.r, 1)}</span></li>`).join("")}</ul></div>
            <div><div class="rch dn">分數最低的 10 檔　平均 ${R(rc.bot_avg)}<span class="note">　${rc.bot_dn} 檔下跌</span></div>
            <ul class="rcl">${rc.bot.map((r) => `<li><a href="#/stock/${r.c}">${esc(r.n)}</a><span class="num">${R(r.r, 1)}</span></li>`).join("")}</ul></div></div>
          <p class="note" style="margin:6px 0 0">${rc.top_avg > rc.bot_avg ? `這一次猜對了：高分組比低分組多賺 ${((rc.top_avg - rc.bot_avg) * 100).toFixed(1)} 個百分點。` : `這一次猜錯了：高分組反而比低分組少賺 ${((rc.bot_avg - rc.top_avg) * 100).toFixed(1)} 個百分點。`}單一次的結果運氣成分很大，請以上面的長期統計為準。</p>` : ""}
      </div>
      <div><div class="card-h" style="margin:0 0 6px"><h3>看大盤準不準</h3><span class="pill ${mv.c} sm">${mv.t}</span></div>
        ${c && c.n ? `<p style="margin:0 0 6px">過去 ${c.n} 個交易日裡，模型說「偏多」（55 分以上）的有 <b>${c.bull_n}</b> 天，${d}後大盤真的漲的占 <b class="num">${P(c.bull_hit)}</b>；說「偏空」（45 分以下）的有 <b>${c.bear_n}</b> 天，${d}後真的跌的占 <b class="num">${P(c.bear_hit)}</b>。</p>
        <p class="note" style="margin:0 0 6px">對照：這段期間隨便挑一天，${d}後大盤上漲的機率是 ${P(c.base_up)}。${base != null ? (c.call_hit > base ? `模型比「一律猜${c.base_up >= 0.5 ? "漲" : "跌"}」準一些。` : `所以模型看大盤，還沒有比「一律猜${c.base_up >= 0.5 ? "漲" : "跌"}」準；這段期間大盤主要是順著趨勢走。`) : ""}</p>
        ${mr.raw != null && Math.abs(mr.raw - mr.score) >= 1 ? `<p class="note" style="margin:0 0 6px">今天：模型原本算出 ${Math.round(mr.raw)} 分；${mr.rel != null && mr.rel < 0.5 ? "但最近不太準，所以" : ""}再參考過去一年大盤${d}後實際上漲的比例（${mr.base_up != null ? P(mr.base_up) : "—"}），最後是 ${Math.round(mr.score)} 分。</p>` : ""}
        <div class="chart" id="mc${i}"></div><p class="note" style="margin:4px 0 0">金線＝當時的大盤分數；紅綠柱＝之後 ${d}大盤實際漲跌；底部金點＝猜對、灰點＝猜錯（只算 55 分以上或 45 分以下的日子）。</p>` : '<p class="note">資料累積中</p>'}
      </div>
    </div></section>`;
  }).join("");
  let SEC = null, LV = null, RC = null;
  try { SEC = await api("sectors"); } catch { }
  try { LV = await api("live"); } catch { }
  try { RC = await api("recs"); } catch { }
  const recSec = RC ? `<section class="card section"><div class="card-h"><h2>${svgI("picks")} 買賣建議準不準</h2>${help("recrule")}<a class="more" href="#/picks">看今天的建議</a></div>
    <p style="margin:0 0 10px">把「買賣建議」的規則套用在過去每一天（每天只用當時已知的資料），看照建議操作之後的實際結果。只有過去照做真的有效的期間和方向才會啟用。</p>
    <div class="grid g3 concls">${HZ.map((h, i) => { const x = RC.h[h] || {}; const c = x.bt; const on = x.sides && x.sides.length; return `<div class="concl"><h3>${HZ_NAME[i]}<small>${HZ_SPAN[i]}</small></h3><ul>${on ? `<li class="cl ok"><i>✓</i><span><b>啟用：</b>${btLine(c, h)}。</span></li>` : `<li class="cl no"><i>✗</i><span><b>未啟用：</b>過去照做沒有明顯優勢。</span></li>`}${on && !x.active ? `<li class="cl warn"><i>!</i><span><b>今天暫停：</b>模型最近不太準。</span></li>` : ""}</ul>${c ? `<p class="note">統計 ${c.days} 個交易日；目前設定：看最近 ${x.win} 天、門檻 ${(x.thr * 100).toFixed(1)}%</p>` : ""}</div>`; }).join("")}</div>
    ${probTable(RC)}
    ${LV && LV.rec && (LV.rec.buy.n || LV.rec.sell.n) ? `<p style="margin:12px 0 0"><b>前瞻實測（真正事前的建議）：</b>${LV.rec.buy.n ? `買進建議 ${LV.rec.buy.n} 筆已到期，平均比大盤${LV.rec.buy.ex >= 0 ? "多賺" : "少賺"} ${R(LV.rec.buy.ex)}，${P(LV.rec.buy.win)} 跑贏大盤` : ""}${LV.rec.sell.n ? `；賣出建議 ${LV.rec.sell.n} 筆已到期，平均比大盤${LV.rec.sell.ex >= 0 ? "多賺" : "少賺"} ${R(LV.rec.sell.ex)}，${P(LV.rec.sell.win)} 跑輸大盤` : ""}。</p>` : `<p class="note" style="margin:12px 0 0">前瞻實測：從今天起每天的建議都會存下來，到期後在這裡公布真實成績。</p>`}
  </section>` : "";
  const SC = (SEC && SEC.check) || {}, IM = SEC && SEC.impact;
  const liveSec = LV && LV.start ? `<section class="card section glow"><span class="glow-ring"></span><div class="card-h"><h2>${svgI("target")} 前瞻實測：真正事前預測的成績</h2><span class="note">從 ${dayFull(LV.start)} 開始記錄，已存 ${LV.days} 天</span></div>
    <p style="margin:0 0 10px">上面的成績是「用過去資料模擬」的；這裡則是每天收盤後把當天的預測<b>原封不動存下來</b>，等時間到了再和真正的漲跌對答案。預測存下時完全不知道未來，之後換模型也不會改動，是判斷模型有沒有真的進步最公正的標準。</p>
    <div class="grid g2 concls">${HZ.map((h, i) => { const x = LV.h[h] || {}, mk = LV.mkt[h] || {}; if (!x.n) return `<div class="concl"><h3>${HZ_NAME[i]}<small>預測未來 ${HZ_SHORT[i]}</small></h3><p class="note">第一筆結果要等 ${[5, 20, 60][i]} 個交易日（約 ${HZ_SHORT[i]}）後才會出現。</p></div>`; const good = x.spread > 0 && x.win > 0.5; return `<div class="concl"><h3>${HZ_NAME[i]}<small>已對答案 ${x.n} 天</small></h3><ul>
      <li class="cl ${good ? "ok" : "no"}"><i>${good ? "✓" : "✗"}</i><span><b>選股：</b>高分股比低分股平均${x.spread >= 0 ? "多賺" : "少賺"} ${Math.abs(x.spread * 100).toFixed(2)}%，${x.n} 天裡有 ${Math.round(x.win * x.n)} 天是這樣；準確度：${accLabel(x.ic).t}。</span></li>
      ${mk.calls ? `<li class="cl ${mk.hit > Math.max(mk.base_up, 1 - mk.base_up) ? "ok" : "no"}"><i>${mk.hit > Math.max(mk.base_up, 1 - mk.base_up) ? "✓" : "✗"}</i><span><b>看大盤：</b>明確表態的 ${mk.calls} 天猜對 ${P(mk.hit)}（一律猜漲是 ${P(mk.base_up)}）。</span></li>` : ""}
      </ul></div>`; }).join("")}
      <div class="concl"><h3>當沖<small>隔天開盤買、收盤賣</small></h3>${LV.dt && (LV.dt.long.n || LV.dt.short.n) ? `<ul>${["long", "short"].map((sd) => { const x = LV.dt[sd]; if (!x.n) return ""; const ok2 = x.win > 0.5 && x.avg > 0; return `<li class="cl ${ok2 ? "ok" : "no"}"><i>${ok2 ? "✓" : "✗"}</i><span><b>${sd === "long" ? "先買後賣" : "先賣後買"}推薦：</b>${x.n} 筆裡扣成本後賺錢的有 ${P(x.win)}，平均每筆 ${R(x.avg)}。</span></li>`; }).join("")}</ul>` : '<p class="note">下一個交易日收盤後會出現第一筆結果。</p>'}</div>
    </div></section>` : "";
  const secCheck = Object.keys(SC).length ? `<section class="card section"><div class="card-h"><h2>${svgI("sector")} 類股分數準不準</h2><a class="more" href="#/sectors">看類股</a></div>
    <p style="margin:0 0 10px">每天依「類股內股票的平均分數」把類股排名，看分數最高的 5 個類股，之後是不是真的比分數最低的 5 個表現好。</p>
    <div class="grid g3">${HZ.map((h, i) => { const c = SC[h]; if (!c) return `<div class="concl"><h3>${HZ_NAME[i]}<small>未來 ${HZ_SHORT[i]}</small></h3><p class="note">資料累積中</p></div>`; const good = c.spread > 0.002 && c.win > 0.53; return `<div class="concl"><h3>${HZ_NAME[i]}<small>未來 ${HZ_SHORT[i]}</small></h3><ul>${`<li class="cl ${good ? "ok" : "no"}"><i>${good ? "✓" : "✗"}</i><span><b>${good ? (c.win >= 0.6 ? "有用" : "有一點用") : "沒什麼用"}：</b>高分類股平均比低分類股${c.spread >= 0 ? "多賺" : "少賺"} ${Math.abs(c.spread * 100).toFixed(1)}%，10 次裡約有 ${Math.round(c.win * 10)} 次是這樣。</span></li>`}</ul><p class="note">統計 ${c.n} 個交易日</p></div>`; }).join("")}</div></section>` : "";
  const G3 = IM && IM.groups;
  const impRow = (k) => { const g = G3 && G3[k]; if (!g) return ""; const d1 = g.d1 || {}, d5 = g.d5 || {}; return `<tr><td><b>${k}</b></td><td>${d1.n ? R(d1.avg) : "—"}<br><span class="muted small">${d1.n ? `${P(d1.beat)} 比大盤好・${d1.n} 則` : "累積中"}</span></td><td>${d5.n ? R(d5.avg) : "—"}<br><span class="muted small">${d5.n ? `${P(d5.beat)} 比大盤好・${d5.n} 則` : "累積中"}</span></td></tr>`; };
  const enough = G3 && ((G3["利多"].d1 || {}).n || 0) + ((G3["利空"].d1 || {}).n || 0) >= 60;
  const impSec = IM ? `<section class="card section"><div class="card-h"><h2>${svgI("news")} 消息出來後，股價真的有反應嗎？</h2>${help("news")}</div>
    <p style="margin:0 0 10px">把每一則提到個股的新聞和公告，看它<b>發布之後</b>的股價比大盤多漲或少漲多少（開盤前發布的從當天算，盤中和收盤後發布的從下一個交易日算，避免把「股價先動、新聞才寫」算進去）。</p>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>消息類型</th><th>隔天比大盤多漲</th><th>5 天內比大盤多漲</th></tr></thead><tbody>${impRow("利多")}${impRow("利空")}${impRow("中性")}</tbody></table></div>
    <p class="note" style="margin:8px 0 0">${enough ? "" : `新聞從 ${dayFull(IM.first || "")} 開始收集，目前樣本還少（共 ${IM.events} 則），數字會隨每天累積越來越可信。`}「利多」消息如果平均真的比大盤好、「利空」比大盤差，代表消息有參考價值；模型也會依這個結果自動調整新聞的比重。</p>
    ${IM.by_ind && IM.by_ind.length ? `<h3 style="margin-top:12px">各類股對消息的反應（隔天比大盤多漲）</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>類股</th><th>利多消息</th><th>利空消息</th></tr></thead><tbody>${IM.by_ind.map((x) => `<tr><td><b>${esc(x.ind)}</b></td><td>${x.pos != null ? R(x.pos) + `<span class="muted small"> ${x.pos_n} 則</span>` : "—"}</td><td>${x.neg != null ? R(x.neg) + `<span class="muted small"> ${x.neg_n} 則</span>` : "—"}</td></tr>`).join("")}</tbody></table></div>` : ""}
  </section>` : "";
  const dtSec = DM ? `<section class="card section"><div class="card-h"><h2>當沖：隔天開盤買、收盤賣<span class="note" style="margin-left:8px">已扣手續費和稅</span></h2><a class="more" href="#/daytrade">看當沖名單</a></div>
    <div class="grid g3">
      <div><div class="kv"><div><span>照分數先買後賣（分數最高一成）</span><b>${P(DM.long && DM.long.win, 1)}</b><span class="note">賺錢的機會・平均每筆 ${R(DM.long && DM.long.avg)}</span></div>
        <div><span>照分數先賣後買（分數最低一成）</span><b>${P(DM.short && DM.short.win, 1)}</b><span class="note">賺錢的機會・平均每筆 ${R(DM.short && DM.short.avg)}</span></div>
        <div><span>隨便挑股票先買後賣（對照）</span><b>${P(DM.base_win, 1)}</b><span class="note">賺錢的機會</span></div></div>
        <p class="note" style="margin:8px 0 0">統計最近 ${DM.eval_days} 個交易日。</p></div>
      <div><h3>分數高低 vs 先買後賣賺錢的機會</h3><p class="note" style="margin:2px 0 8px">左邊分數最低、右邊最高；虛線是隨便挑股票的結果</p><div class="chart" id="dtcal"></div></div>
      <div><h3>準確度的變化</h3><p class="note" style="margin:2px 0 8px">線在 0 以上＝分數有用；掉到 0 以下＝那段時間猜反了</p><div class="chart" id="dtic"></div></div>
    </div></section>` : "";
  view.innerHTML = `<h1 class="grad">實測對答案</h1>
  <p class="lead">這頁回答一個問題：<b>分數到底準不準？</b>做法是把過去每一天算出來的分數，拿去跟後來真正的漲跌對答案（當時只用當天以前的資料，不作弊）。每天收盤後自動更新。資料期間 ${dayFull(m.first_day)}～${dayFull(m.last_day)}。</p>
  <section class="card glow"><span class="glow-ring"></span><div class="card-h"><h2>結論</h2><span class="note">✓ 有用　✗ 沒用　! 要注意</span></div>
    <div class="grid g2 concls">${cards.join("")}</div>
    <p class="note" style="margin:12px 0 0">股價短期漲跌本來就很難預測，就算是專業機構的模型，也只是「比亂猜好一點」。這頁幫你看出哪些分數現在比較能參考；標示「不太準」的時候，請保守看待。</p></section>
  <section class="card section"><div class="card-h"><h2>模型每天自我調整</h2>${help("tune")}<span class="note">${tu && tu.eval_day ? "最近一次：" + dayFull(tu.eval_day) : ""}</span></div>
    <p style="margin:0 0 6px">每天收盤後，模型會試好幾種計分做法——主要差在「各項指標的比重，要不要、要多快跟著最近的表現改」——用過去一年的資料各模擬一遍，看哪一種猜得最準，就改用那一種（打 ✓ 的）。新做法要明顯比較好才會換，避免天天換來換去。</p>
    <p class="note" style="margin:0 0 12px">「整體」看過去一年，「最近」看最近幾個月；金色長條越長越準，灰色代表反而猜反了。</p>
    ${m.ml && m.ml.short && m.ml.short.n ? `<div class="warnbox" style="margin-bottom:12px"><b>機器學習輔助：使用中。</b>另外訓練一個機器學習模型（每 15 個交易日用過去的資料重新學一次），和上面選出的計分做法各占一半。實測（只用當時已知資料）：${HZ.map((h, i) => { const x = m.ml[h]; return x && x.n ? `${HZ_NAME[i]}準確度 ${x.ic_lin.toFixed(3)} → <b>${x.ic_mix.toFixed(3)}</b>（${Math.round(x.better * 100)}% 的日子變準）` : ""; }).filter(Boolean).join("；")}。</div>` : ""}
    <div class="grid g2">${tuneTable(EV.main && EV.main.short, "短期（1 週）")}${tuneTable(EV.main && EV.main.mid, "中期（1 個月）")}${tuneTable(EV.main && EV.main.long, "長期（3 個月）")}${tuneTable(EV.dt, "當沖")}</div>
    <h3 style="margin-top:16px">調整紀錄</h3>
    ${logs.length ? `<ul class="rcl">${logs.map((l) => `<li><span>${dayFull(l.day)}　${PART_NAME[l.hn] || ""}：${l.from ? `由「${esc(l.from)}」改為` : "開始採用"}「${esc(l.to)}」</span></li>`).join("")}</ul>` : '<p class="note">還沒有調整過。</p>'}
    ${histDays.length >= 5 ? `<h3 style="margin-top:16px">每天的比較結果</h3><p class="note" style="margin:2px 0 8px">金線＝採用的做法，灰虛線＝固定比重（對照）；金線比灰線高，代表調整真的有幫助</p><div class="grid g2" id="tuneh"></div>` : `<p class="note" style="margin-top:10px">每天的比較結果會一天天累積（目前 ${histDays.length} 天），滿 5 天後這裡會出現走勢圖。</p>`}
  </section>
  ${liveSec}
  ${recSec}
  ${sections}
  ${secCheck}
  ${impSec}
  ${dtSec}
  <p class="disclaimer">以上都是過去的成績，不保證未來。因為每天都算「之後 1 週、1 個月、3 個月」這類互相重疊的期間，真正獨立的樣本比天數少，數字會有誤差。另外，自我調整是用同一段歷史挑出最好的做法，所以這段歷史的成績會稍微好看一點。</p>`;
  const draw = () => {
    HZ.forEach((h, i) => {
      const c = MC[h], x = m.horizons[h];
      const box = $("#mc" + i); if (c && box) checkChart(box, c.series || [], [5, 20, 60][i]);
      calibChart($("#cal" + i), x.calib, x.base_hit);
      lineChart($("#ic" + i), (x.ic_roll || []).map((p) => p[0]), (x.ic_roll || []).map((p) => p[1]), { color: "var(--brass)", fmt: (v) => v.toFixed(2), zero: true, height: 150 });
    });
    if (DM && $("#dtcal")) {
      calibChart($("#dtcal"), (DM.calib || []).map((c) => c ? { n: c.n, up: c.win_long } : null), DM.base_win);
      lineChart($("#dtic"), (DM.ic_roll || []).map((p) => p[0]), (DM.ic_roll || []).map((p) => p[1]), { color: "var(--brass)", fmt: (v) => v.toFixed(2), zero: true, height: 150 });
    }
    const th = $("#tuneh");
    if (th) {
      th.innerHTML = ["short", "mid", "long", "dt"].map((p) => `<div><h3>${PART_NAME[p]}</h3><div class="chart" id="th_${p}"></div></div>`).join("");
      ["short", "mid", "long", "dt"].forEach((p) => tuneChart($("#th_" + p), hist.filter((x) => x.hn === p)));
    }
  };
  draw(); onResize(() => location.hash === "#/check" && draw());
}
function tuneChart(box, hs) {
  if (!box) return;
  if (hs.length < 2) { box.innerHTML = '<p class="note">累積中</p>'; return; }
  const W = Math.max(220, box.clientWidth), H = 120, PR = 40, PB = 18;
  const vals = hs.flatMap((x) => [x.score, x.fixed]).filter((v) => v != null);
  const lo = Math.min(0, ...vals), hi = Math.max(0.01, ...vals), pw = W - PR;
  const x = (i) => i / (hs.length - 1) * pw, y = (v) => 6 + (hi - v) / (hi - lo || 1) * (H - PB - 6);
  const line = (k, col, dash) => `<polyline fill="none" stroke="${col}" stroke-width="2" ${dash ? 'stroke-dasharray="4 3"' : ""} points="${hs.map((p, i) => p[k] == null ? "" : `${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join(" ")}"/>`;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><g class="axis grid"><line x1="0" x2="${pw}" y1="${y(0)}" y2="${y(0)}"/><text x="${W - 2}" y="${y(0) + 4}" text-anchor="end">0</text><text x="${W - 2}" y="${y(hi) + 8}" text-anchor="end">${hi.toFixed(2)}</text>
    <text x="0" y="${H - 3}">${dayStr(hs[0].day)}</text><text x="${pw}" y="${H - 3}" text-anchor="end">${dayStr(hs[hs.length - 1].day)}</text></g>
    ${line("fixed", "var(--muted)", true)}${line("score", "var(--brass)")}</svg>`;
}
const H_D = ["5 個交易日", "20 個交易日", "60 個交易日"];

// ====================================================================== 盤後報告
function chipList(list, kind) {
  if (!list || !list.length) return '<p class="note">無</p>';
  return `<div class="chips">${list.map((x) => `<a class="chip" href="#/stock/${x.c}"><b>${esc(x.n)}</b>${x.v != null ? `<span class="num ${kind === "flow" ? cls(x.v) : ""}">${kind === "flow" ? (x.v > 0 ? "+" : "") + x.v.toFixed(1) + " 億" : x.v.toFixed(0) + " 億"}</span>` : ""}${x.chg != null ? `<span class="num">${chgHtml(x.chg)}</span>` : ""}</a>`).join("")}</div>`;
}
async function vReport(tok) {
  const R = await api("report").catch(() => null);
  let SEC = null;
  try { SEC = await api("sectors"); } catch { }
  if (tok !== routeToken) return;
  if (!R) { view.innerHTML = `<h1>盤後報告</h1><div class="card empty"><h2>盤後報告準備中</h2><p>下次資料更新後就會出現。</p></div>`; return; }
  const ICONS = { "大盤": "home", "法人動向": "list", "類股": "sector", "個股焦點": "star", "消息面": "news", "國際股市": "globe", "接下來怎麼看": "target" };
  const blk = (b) => `<section class="card section rblock"><div class="card-h"><h2>${svgI(ICONS[b.h] || "list")} ${esc(b.h)}</h2>${b.h === "類股" ? '<a class="more" href="#/sectors">看全部類股</a>' : b.h === "國際股市" ? '<a class="more" href="#/global">看國際股市</a>' : b.h === "接下來怎麼看" ? '<a class="more" href="#/check">準不準？</a>' : ""}</div>
    ${(b.lines || []).map((l) => `<p class="rline">${esc(l)}</p>`).join("")}
    ${(b.tops || []).map((t) => `<h3>${esc(t.t)}</h3>${chipList(t.list, b.h === "法人動向" ? "flow" : "val")}`).join("")}
    ${b.news && b.news.length ? `<ul class="newslist tight">${b.news.map((n) => `<li>${sentTag(n.s)}<a href="${esc(n.u)}" target="_blank" rel="noopener">${esc(n.t)}</a><span class="muted small">${esc(n.src || "")}${n.codes && n.codes.length ? "・" + n.codes.map((c) => esc(c.n)).join("、") : ""}</span></li>`).join("")}</ul>` : ""}
  </section>`;
  const secs = SEC ? SEC.sectors.filter((s) => s.n >= 6) : [];
  const heat = secs.length ? `<section class="card section"><div class="card-h"><h2>${svgI("sector")} 類股今天的漲跌</h2><span class="note">方塊越紅漲越多、越綠跌越多；點進去看細節</span></div>
    <div class="heat">${[...secs].sort((a, b) => (b.chg1 ?? 0) - (a.chg1 ?? 0)).map((s) => `<a href="#/sector/${encodeURIComponent(s.ind)}" style="${heatStyle(s.chg1)}"><b>${esc(s.ind)}</b><span class="num">${s.chg1 != null ? (s.chg1 > 0 ? "+" : "") + (s.chg1 * 100).toFixed(2) + "%" : "—"}</span></a>`).join("")}</div></section>` : "";
  view.innerHTML = `<h1 class="grad">盤後報告</h1>
  <p class="lead">${dayFull(R.day)} 收盤後的重點整理，每個交易日自動產生。<b>${esc(R.title)}</b>。</p>
  ${R.blocks.slice(0, 1).map(blk).join("")}${heat}${R.blocks.slice(1).map(blk).join("")}${disclaimer}`;
}
function heatStyle(x) {
  if (x == null) return "";
  const a = Math.min(1, Math.abs(x) / 0.03);
  const c = x >= 0 ? "255,93,103" : "51,213,143";
  return `background:rgba(${c},${(0.12 + a * 0.55).toFixed(2)});border-color:rgba(${c},${(0.25 + a * 0.5).toFixed(2)})`;
}

// ====================================================================== 類股
let secSort = "score";
async function vSectors(tok) {
  const SEC = await api("sectors").catch(() => null);
  let G = null;
  try { G = await api("global"); } catch { }
  if (tok !== routeToken) return;
  if (!SEC) { view.innerHTML = `<h1>類股</h1><div class="card empty"><h2>類股分析準備中</h2><p>下次資料更新後就會出現。</p></div>`; return; }
  const ck = SEC.check && SEC.check[HZ[S.hz]];
  const exps = G && G.sector_exp && G.sector_exp.length ? G.sector_exp : null;
  view.innerHTML = `<h1 class="grad">類股</h1>
  <p class="lead">把同一產業的股票放在一起看：今天和最近的漲跌、資金和外資的流向、未來 ${HZ_SHORT[S.hz]}的平均分數、相關新聞，以及和國際股市的連動。點類股名稱看細節。</p>
  ${ck ? `<a class="card checklink" href="#/check">${svgI("target")}<span><b>類股分數準不準？</b><span class="note">過去 ${ck.n} 天，平均分數最高的 5 個類股，${HZ_SHORT[S.hz]}後平均比最低的 5 個${ck.spread >= 0 ? "多賺" : "少賺"} ${Math.abs(ck.spread * 100).toFixed(1)}%，10 次裡約有 ${Math.round(ck.win * 10)} 次是這樣。</span></span></a>` : ""}
  ${exps ? `<section class="card section"><div class="card-h"><h2>${svgI("globe")} 昨晚國際股市對各類股的可能影響</h2><span class="note">依過去的連動估算，只是參考</span></div>
    <div class="chips">${exps.slice(0, 6).map((x) => `<a class="chip" href="#/sector/${encodeURIComponent(x.ind)}"><b>${esc(x.ind)}</b><span class="num ${cls(x.exp)}">${x.exp > 0 ? "+" : ""}${(x.exp * 100).toFixed(2)}%</span></a>`).join("")}${exps.length > 6 ? `<span class="note" style="align-self:center">…</span>` : ""}${exps.slice(-3).map((x) => `<a class="chip" href="#/sector/${encodeURIComponent(x.ind)}"><b>${esc(x.ind)}</b><span class="num ${cls(x.exp)}">${x.exp > 0 ? "+" : ""}${(x.exp * 100).toFixed(2)}%</span></a>`).join("")}</div></section>` : ""}
  <div class="section"><div class="seg" id="ssort"><button data-k="score">依分數</button><button data-k="chg1">今天漲跌</button><button data-k="chg20">近 1 個月</button><button data-k="flow">資金流入</button><button data-k="fi">外資買賣</button></div></div>
  <section class="card flush section" id="slist"></section>${disclaimer}`;
  const draw = () => {
    $$("#ssort button").forEach((b) => b.classList.toggle("on", b.dataset.k === secSort));
    const key = { score: (s) => s.s[S.hz] ?? 0, chg1: (s) => s.chg1 ?? 0, chg20: (s) => s.chg20 ?? 0, flow: (s) => s.share && s.share20 ? s.share / s.share20 : 0, fi: (s) => s.fi5 ?? 0 }[secSort];
    const arr = [...SEC.sectors].sort((a, b) => key(b) - key(a));
    $("#slist").innerHTML = `<div class="tbl-wrap"><table class="tbl stbl"><thead><tr><th>類股</th><th>今天</th><th>近 1 個月</th><th>趨勢</th><th>資金</th><th>外資近 5 天</th><th>${hzTag(S.hz)}分數</th><th>新聞</th><th style="text-align:left">最連動的國際股市</th></tr></thead><tbody>
      ${arr.map((s) => { const fr = s.share && s.share20 ? s.share / s.share20 - 1 : null; const L = s.links[0]; return `<tr style="cursor:pointer" onclick="location.hash='#/sector/${encodeURIComponent(s.ind)}'">
        <td><b>${esc(s.ind)}</b><br><span class="muted small">${s.n} 檔・${s.up} 漲 ${s.dn} 跌</span></td>
        <td>${chgHtml(s.chg1)}</td><td>${chgHtml(s.chg20, 1)}</td><td class="small">${esc(s.trend.split("（")[0])}</td>
        <td class="small">${fr == null ? "—" : Math.abs(fr) < 0.15 ? "持平" : fr > 0 ? '<span class="up">流入</span>' : '<span class="down">流出</span>'}</td>
        <td class="${cls(s.fi5)}">${s.fi5 > 0 ? "+" : ""}${s.fi5.toFixed(1)} 億</td>
        <td>${pill(s.s[S.hz])}</td>
        <td>${s.news.n ? `${sentTag(s.news.mood)}<span class="muted small"> ${s.news.n} 則</span>` : '<span class="muted small">—</span>'}</td>
        <td class="txt">${L ? `${esc(L.name)}<span class="muted small">（${Math.abs(L.corr) >= 0.45 ? "連動高" : Math.abs(L.corr) >= 0.3 ? "連動中等" : "連動低"}）</span>` : '<span class="muted small">不明顯</span>'}</td></tr>`; }).join("")}
      </tbody></table></div>`;
    FX.enhance($("#slist"));
  };
  $("#ssort").addEventListener("click", (e) => { const b = e.target.closest("[data-k]"); if (b) { secSort = b.dataset.k; draw(); } });
  draw();
}
async function vSector(tok, name) {
  const SEC = await api("sectors");
  if (tok !== routeToken) return;
  const s = SEC.sectors.find((x) => x.ind === name);
  if (!s) throw new Error("notfound");
  const rows = s.codes.map((c) => S.byCode[c]).filter(Boolean).sort((a, b) => (b.s[S.hz] ?? 0) - (a.s[S.hz] ?? 0));
  const fr = s.share && s.share20 ? s.share / s.share20 - 1 : null;
  view.innerHTML = `<p><a class="note" href="#/sectors">← 回到類股</a></p>
  <div class="sh"><div class="sht"><h1 style="margin-bottom:2px">${esc(s.ind)}</h1><div class="muted small">${s.n} 檔股票・${dayFull(SEC.day)} 收盤・${esc(s.trend)}</div></div>
    <div class="chg" style="font-size:28px">${chgHtml(s.chg1)}</div></div>
  <section class="card glow"><span class="glow-ring"></span><p class="rline" style="margin:0">${esc(s.text)}</p></section>
  <div class="grid g3 section">
    ${HZ.map((h, i) => `<section class="card hzcard ${i === S.hz ? "cur" : ""}"><div class="card-h" style="margin:0"><h2>${HZ_NAME[i]}</h2><span class="note">${HZ_SPAN[i]}</span></div>
      <div class="hzbody"><div class="hzd">${dial(s.s[i], { animate: i === S.hz })}<div class="hzl">${labelOf(s.s[i])}</div></div>
      <div class="hzs"><div class="stat">偏多 <b>${s.bull[i]}</b> 檔、偏空 <b>${s.bear[i]}</b> 檔</div><div class="stat note">類股內股票的平均分數</div></div></div></section>`).join("")}
  </div>
  <div class="grid g2 section">
    <section class="card"><div class="card-h"><h2>類股走勢</h2><span class="note">成員股票等權平均，近 6 個月</span></div><div class="chart" id="schart"></div>
      <div class="kv" style="margin-top:12px">
        <div><span>近 1 週</span><b>${chgHtml(s.chg5, 1)}</b></div><div><span>近 1 個月</span><b>${chgHtml(s.chg20, 1)}</b></div><div><span>近 3 個月</span><b>${chgHtml(s.chg60, 1)}</b></div>
        <div><span>今天成交</span><b>${s.val.toFixed(0)} 億</b><span class="note">${fr == null ? "" : Math.abs(fr) < 0.15 ? "和平常差不多" : fr > 0 ? "比平常多，資金流入" : "比平常少，資金流出"}</span></div>
        <div><span>外資今天</span><b class="${cls(s.fi1)}">${s.fi1 > 0 ? "+" : ""}${s.fi1.toFixed(1)} 億</b><span class="note">近 5 天 ${s.fi5 > 0 ? "+" : ""}${s.fi5.toFixed(1)} 億</span></div>
        <div><span>投信今天</span><b class="${cls(s.it1)}">${s.it1 > 0 ? "+" : ""}${s.it1.toFixed(1)} 億</b><span class="note">近 5 天 ${s.it5 > 0 ? "+" : ""}${s.it5.toFixed(1)} 億</span></div>
      </div></section>
    <section class="card"><div class="card-h"><h2>${svgI("globe")} 和國際股市的連動</h2>${help("link")}</div>
      ${s.links.length ? `<ul class="facts">${s.links.map((L) => `<li><span><b>${esc(L.name)}</b>：${["^VIX", "^TNX"].includes(L.sym) ? `它上升時，這個類股隔天比較${L.beta < 0 ? "容易跌" : "容易漲"}` : `它漲 1%，這個類股隔天平均${L.beta >= 0 ? "跟著漲" : "反而跌"} ${Math.abs(L.beta).toFixed(2)}%`}（連動${Math.abs(L.corr) >= 0.45 ? "高" : Math.abs(L.corr) >= 0.3 ? "中等" : "低"}）。</span></li>`).join("")}</ul>` : '<p class="note">和國際股市的連動不明顯。</p>'}
      ${s.exp ? `<div class="warnbox" style="margin-top:12px">昨晚${esc(s.exp.name)}${["^VIX", "^TNX"].includes(s.exp.sym) ? (s.exp.move >= 0 ? "上升" : "下降") + " " + Math.abs(s.exp.move).toFixed(2) : (s.exp.move >= 0 ? "漲 " : "跌 ") + Math.abs(s.exp.move * 100).toFixed(1) + "%"}，依過去連動估算，這個類股下一個交易日約 <b class="${cls(s.exp.exp)}">${s.exp.exp > 0 ? "+" : ""}${(s.exp.exp * 100).toFixed(2)}%</b>（只是參考）。</div>` : ""}
    </section>
  </div>
  <section class="card section"><div class="card-h"><h2>${svgI("news")} 類股相關消息</h2>${help("news")}<span class="note">近 3 天 ${s.news.n} 則・好消息 ${s.news.pos}・壞消息 ${s.news.neg}</span></div>
    ${s.news.mops.length ? `<h3>公司公告</h3><ul class="newslist tight">${s.news.mops.map((m) => `<li>${sentTag(m.s)}<span><a href="#/stock/${m.c}">${esc(m.n)}</a>：${esc(m.t)}</span></li>`).join("")}</ul>` : ""}
    ${s.news.heads.length ? `<h3 style="margin-top:8px">新聞</h3><ul class="newslist tight">${s.news.heads.map((h) => `<li>${sentTag(h.s)}<a href="${esc(h.u)}" target="_blank" rel="noopener">${esc(h.t)}</a><span class="muted small">${esc(h.src || "")}・${ago(h.at)}</span></li>`).join("")}</ul>` : '<p class="note">最近沒有和這個類股相關的新聞。</p>'}
  </section>
  <section class="card flush section"><div class="card-h" style="padding:18px 22px 4px"><h2>類股內的股票</h2><span class="note">依${hzFull(S.hz)}分數排序</span></div>
    <div class="list">${rowsHead3("", 0)}${rows.map((r) => stockRow(r, { mode: "three" })).join("")}</div></section>${disclaimer}`;
  const draw = () => lineChart($("#schart"), SEC.days.slice(-s.spark.length), s.spark, { color: "var(--brass)", fmt: (v) => v.toFixed(1), height: 170 });
  draw(); onResize(() => location.hash.startsWith("#/sector/") && draw());
}

// ====================================================================== 國際股市
async function vGlobal(tok) {
  const G = await api("global").catch(() => null);
  if (tok !== routeToken) return;
  if (!G) { view.innerHTML = `<h1>國際股市</h1><div class="card empty"><h2>國際股市分析準備中</h2><p>下次資料更新後就會出現。</p></div>`; return; }
  const groups = [["美國", "美國股市"], ["歐洲", "歐洲股市"], ["亞洲", "亞洲股市"], ["商品", "原物料"], ["匯率", "匯率"]];
  const fmtV = (r) => r.unit === "pt" ? r.v.toFixed(2) : r.v >= 1000 ? fmtInt(Math.round(r.v)) : r.v.toFixed(r.v >= 100 ? 1 : 2);
  const ch = (r, x) => x == null ? "—" : r.unit === "pt" ? `<span class="${cls(x)}">${x > 0 ? "+" : ""}${x.toFixed(2)}</span>` : chgHtml(x, 1);
  const TR = { "多頭": "p-up1", "空頭": "p-dn1", "反彈中": "p-mid", "回檔中": "p-mid" };
  view.innerHTML = `<h1 class="grad">國際股市</h1>
  <p class="lead">台股常跟著國外走。這頁整理主要市場的走勢，以及它們和台股、各類股的連動：美國、歐洲收盤在台股收盤之後，看的是「隔夜」對台股下一個交易日的影響；亞洲市場和台股同時交易，看的是同一天的連動。${G.at ? `資料更新：${esc(G.at)}。` : ""}</p>
  <section class="card glow"><span class="glow-ring"></span><div class="card-h"><h2>重點</h2></div>
    ${G.summary.map((l) => `<p class="rline">${esc(l)}</p>`).join("")}
    ${G.exp ? `<div class="kv" style="margin-top:12px"><div><span>對台股下一個交易日的估算影響</span><b class="${cls(G.exp.exp)}">${G.exp.exp > 0 ? "+" : ""}${(G.exp.exp * 100).toFixed(2)}%</b><span class="note">依${esc(G.exp.name)}估算，只是參考</span></div></div>` : ""}
  </section>
  ${groups.map(([rg, title]) => { const rows = G.rows.filter((r) => r.region === rg); if (!rows.length) return ""; return `<section class="card section flush"><div class="card-h" style="padding:18px 22px 4px"><h2>${title}</h2></div>
    <div class="glist">${rows.map((r) => `<div class="gitem">
      <div class="gh"><b>${esc(r.name)}</b><span class="pill ${TR[r.trend] || "p-mid"} sm">${r.trend}</span><span class="num gv">${fmtV(r)}${r.unit === "pt" && r.sym === "^TNX" ? "%" : ""}</span>
        <span class="gc">1 日 ${ch(r, r.c1)}　1 週 ${ch(r, r.c5)}　1 個月 ${ch(r, r.c20)}</span>${spark(r.spark, (r.spark[r.spark.length - 1] ?? 0) >= (r.spark[0] ?? 0))}</div>
      <p class="gt">${esc(r.text)}${r.overnight ? `<span class="tag" style="margin-left:6px">${dayStr(r.overnight.day)} 收盤已更新</span>` : ""}</p>
      ${r.sectors && r.sectors.length ? `<p class="note gs">最受影響的類股：${r.sectors.slice(0, 4).map((x) => `<a href="#/sector/${encodeURIComponent(x.ind)}">${esc(x.ind)}</a>`).join("、")}</p>` : ""}
    </div>`).join("")}</div></section>`; }).join("")}
  <p class="disclaimer">連動是依過去約 200 個交易日統計，代表「平均來說」的關係，個別日子可能完全不同。估算影響只是參考，不是保證。</p>`;
}

// ====================================================================== 更多（手機選單）
function vMenu() {
  view.innerHTML = `<h1>全部功能</h1><div class="menu-grid">${NAV.filter(Boolean).map(([h, t, i]) => `<a class="card" href="${h}">${svgI(i)}<b>${t}</b></a>`).join("")}</div>`;
}

// ====================================================================== 買賣建議
const HZ_KEY_I = { short: 0, mid: 1, long: 2 };
function recPill(a, big) {
  const c = a === "買進" ? "p-up2" : a === "賣出" ? "p-dn2" : "p-mid";
  return `<span class="pill ${c} ${big ? "big" : "sm"}">${esc(a)}</span>`;
}
function btLine(c, hn) {
  if (!c) return "";
  const d = HZ_SHORT[HZ_KEY_I[hn]];
  const P = (x) => x == null ? "—" : (x * 100).toFixed(0) + "%";
  const R = (x) => x == null ? "—" : `<span class="${cls(x)}">${x > 0 ? "+" : ""}${(x * 100).toFixed(1)}%</span>`;
  const out = [];
  if (c.buy_n) out.push(`照「建議買」：${d}後 ${P(c.buy_win)} 跑贏加權指數，平均${c.buy_ex >= 0 ? "多賺" : "少賺"} ${R(c.buy_ex)}`);
  if (c.sell_n) out.push(`照「建議賣」：${d}後 ${P(c.sell_win)} 跑輸加權指數，平均${c.sell_ex >= 0 ? "多賺" : "少賺"} ${R(c.sell_ex)}`);
  return out.join("；");
}
// ====================================================================== ETF 評價
// ETF 的準確度和個股分開把關（recs.etf）；個股頁與 ETF 頁共用
const etfRC = (RC) => (RC && RC.etf ? { day: RC.day, h: RC.etf.h, etf: RC.etf } : null);
const premTxt = (pm) => pm == null ? "—" : `${pm > 0 ? "溢價" : pm < 0 ? "折價" : "平價"} ${Math.abs(pm).toFixed(2)}%`;
const premCls = (pm) => pm == null ? "muted" : Math.abs(pm) >= 1 ? "bad" : "";
function etfInfoCard(r, RC) {
  const E = (RC && RC.etf) || {}, note = (E.notes || {})[r.ek] || "";
  const pm = r.pm;
  const pmWarn = pm != null && Math.abs(pm) >= 1
    ? (pm > 0 ? "市價比淨值貴 1% 以上，現在買等於多付；溢價通常會慢慢收斂，追高要小心。" : "市價比淨值便宜 1% 以上，常見於海外 ETF 或流動性差的時候。")
    : "市價和淨值差不多。";
  return `<section class="card section"><div class="card-h"><h2>${svgI("etf")} 這檔 ETF</h2><a class="more" href="#/etf">看全部 ETF 評價</a></div>
    <div class="kv mini"><div><span>類型</span><b>${esc(r.ek || "—")}${r.ef && r.ek !== "海外股票" ? "（海外）" : ""}</b></div>
      <div><span>折溢價</span><b class="${premCls(pm)}">${premTxt(pm)}</b></div>
      <div><span>每天成交</span><b>${r.val != null ? r.val.toFixed(r.val >= 10 ? 0 : 1) + " 億" : "—"}</b></div></div>
    <p class="note" style="margin:8px 0 0">${esc(note)}${pm != null ? " " + esc(pmWarn) : " 今天沒有折溢價資料。"}${help("prem")}</p>
    ${r.ek === "槓桿反向" ? `<p class="note" style="margin:6px 0 0;color:var(--dn,inherit)"><b>注意：</b>槓桿／反向 ETF 每天重新調整倍數，持有超過幾天，漲跌就不再是指數的 2 倍或 −1 倍；不適合長期放著，也不給評價。</p>` : ""}
    <p class="note" style="margin:6px 0 0">ETF 的評價只在 ETF 之間排名，準確度一樣用「之後跑贏／跑輸加權指數」計算，和個股分開把關。</p></section>`;
}
let etfSide = "B", etfHz = 2;
async function vEtf(tok) {
  const R = await api("recs").catch(() => null);
  if (tok !== routeToken) return;
  const E = R && R.etf;
  if (!E) { view.innerHTML = `<h1>ETF 評價</h1><div class="card empty"><h2>ETF 評價準備中</h2><p>下次資料更新後就會出現。</p></div>`; return; }
  const P = (v) => v == null ? "—" : Math.round(v * 100) + "%";
  const etfs = S.latest.stocks.filter((r) => r.etf);
  const cells = HZ.map((h, i) => {
    const x = E.h[h] || {}, g = x.gate || {};
    const parts = ["buy", "sell"].map((sd) => { const z = g[sd] || {}; return z.mode === "建議" ? (sd === "buy" ? "建議買" : "建議賣") : z.mode === "相對" ? (sd === "buy" ? "相對看好" : "相對看淡") : null; }).filter(Boolean);
    const st = parts.length ? `<span class="pill ${x.sides && x.sides.length ? "p-good" : "p-bad"} sm">${parts.join("、")}</span>` : `<span class="pill p-bad sm">資料不足</span>`;
    const b = (g.buy || {}).base, sv = (g.sell || {}).base;
    return `<div class="concl"><h3>${HZ_NAME[i]}<small>${HZ_SPAN[i]}</small></h3><p style="margin:0 0 6px">${st}</p>${gateLine(x, R)}
      ${b != null ? `<p class="note" style="margin:4px 0 0">同一段時間，一般 ETF 有 ${P(b)} 跑贏、${P(sv)} 跑輸加權指數（拿來和上面的準確度比）。</p>` : ""}</div>`;
  }).join("");
  const kinds = Object.entries(E.kinds || {}).sort((a, b) => b[1] - a[1]);
  view.innerHTML = `<h1 class="grad">ETF 評價</h1>
  <p class="lead">依 ${dayFull(R.day)} 收盤資料，替成交量夠的股票型 ETF（共 ${E.h.long ? E.h.long.n_today : "—"} 檔：市值型、高股息、主動式、產業主題、海外股票）給短、中、長期評價。分數沿用個股模型，但只在 ETF 之間排名；準確度一樣看「之後跑贏（建議買）／跑輸（建議賣）加權指數」，和個股分開把關：60% 以上合格，沒達標就改標「相對看好／看淡」。</p>
  <section class="card"><div class="card-h"><h2>ETF 評價過去的成績</h2>${help("recrule")}</div>
    <div class="grid g3 concls">${cells}</div>
    <p class="note" style="margin:10px 0 0">準確度＝最近 60 個已揭曉交易日，照「當時」的規則挑出來的 ETF 之後的實際成績。<b>要留意：</b>很多 ETF 持股重疊、走勢幾乎一樣（例如好幾檔都以台積電為主），同一天的評價常常一起對或一起錯，實際能驗證的樣本比檔數看起來少；資料也只有約一年。</p></section>
  <div class="section filters"><div class="seg fill" id="eside"><button data-s="B">建議買／相對看好</button><button data-s="S">建議賣／相對看淡</button><button data-s="A">全部</button></div>
    <div class="seg fill" id="ehz">${HZ.map((h, i) => `<button data-h="${i}">${HZ_NAME[i]}</button>`).join("")}</div></div>
  <section class="card flush section" id="elist"></section>
  <details class="card more-info section"><summary>ETF 類型說明（共 ${etfs.length} 檔）</summary>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th style="text-align:left">類型</th><th>檔數</th><th>評價</th><th style="text-align:left">特色</th></tr></thead><tbody>
    ${kinds.map(([k, n]) => `<tr><td style="text-align:left"><b>${esc(k)}</b></td><td>${n}</td><td>${(E.rated || []).includes(k) ? "有" : "不給"}</td><td class="txt" style="text-align:left">${esc((E.notes || {})[k] || "")}</td></tr>`).join("")}
    </tbody></table></div>
    <p class="note" style="margin:8px 0 0">折溢價來自證交所「ETF 即時預估淨值」收盤時的數字${E.nav_day ? `（${dayFull(E.nav_day)}）` : "（今天沒抓到，暫不顯示）"}；溢價超過 1% 代表買貴了，只做提醒，不影響評價。</p></details>
  <p class="disclaimer">評價是依過去統計自動產生的參考，不保證獲利，也不是投資建議。「跑贏大盤」是相對表現；大盤大跌時，建議買的 ETF 也可能下跌。</p>`;
  const draw = () => {
    $$("#eside button").forEach((b) => b.classList.toggle("on", b.dataset.s === etfSide));
    $$("#ehz button").forEach((b) => b.classList.toggle("on", b.dataset.h === String(etfHz)));
    const i = etfHz;
    let rows = etfs.filter((r) => r.ra && (etfSide === "A" ? r.ra[i] : sideHit(r.ra[i], etfSide)));
    if (etfSide === "A") rows = etfs.filter((r) => r.ra);
    rows.sort((a, b) => etfSide === "S" ? raVal(a.ra[i]) - raVal(b.ra[i]) || (a.s[i] ?? 50) - (b.s[i] ?? 50) : raVal(b.ra[i]) - raVal(a.ra[i]) || (b.s[i] ?? 50) - (a.s[i] ?? 50));
    $("#elist").innerHTML = rows.length ? `<div class="tbl-wrap"><table class="tbl ptbl"><thead><tr><th>ETF</th><th>收盤</th>${HZ.map((h, k) => `<th>${HZ_NAME[k]}</th>`).join("")}<th>折溢價${help("prem")}</th><th>每天成交</th></tr></thead><tbody>
      ${rows.map((r) => `<tr style="cursor:pointer" onclick="location.hash='#/stock/${r.c}'">
        <td><b>${esc(r.n)}</b>${starBtn(r.c)}<br><span class="muted small">${r.c}・${esc(r.ek || "")}</span></td>
        <td>${fmtPx(r.px)}<br>${chgHtml(r.chg)}</td>
        ${HZ.map((h, k) => `<td>${rTag(raOf(r, k), { title: raTitle(r, k) })}</td>`).join("")}
        <td><span class="${premCls(r.pm)}">${premTxt(r.pm)}</span></td>
        <td>${r.val != null ? r.val.toFixed(r.val >= 10 ? 0 : 1) + " 億" : "—"}</td></tr>`).join("")}
      </tbody></table></div>` : `<div class="empty" style="padding:22px"><p>${HZ_NAME[i]}今天沒有這一類的 ETF。</p></div>`;
  };
  draw();
  $("#eside").addEventListener("click", (e) => { const b = e.target.closest("[data-s]"); if (b) { etfSide = b.dataset.s; draw(); } });
  $("#ehz").addEventListener("click", (e) => { const b = e.target.closest("[data-h]"); if (b) { etfHz = +b.dataset.h; draw(); } });
}

let pickSide = "B", pickHz = "all", pickLimit = 50;
async function vPicks(tok) {
  const R = await api("recs").catch(() => null);
  if (tok !== routeToken) return;
  if (!R) { view.innerHTML = `<h1>評價清單</h1><div class="card empty"><h2>評價準備中</h2><p>下次資料更新後就會出現。</p></div>`; return; }
  const M = S.latest.market.horizons;
  const info = {};
  for (const x of [].concat(R.buys || [], R.sells || [], R.wbuys || [], R.wsells || [])) info[x.c] = x;
  const rated = S.latest.stocks.filter((r) => r.ra && !r.etf);
  const pbBase = HZ.map((h) => ((R.h[h] || {}).prob || {}).base ?? null);
  const status = HZ.map((h, i) => {
    const x = R.h[h] || {};
    let st;
    const parts = ["buy", "sell"].map((sd) => { const z = (x.gate || {})[sd] || {}; return z.mode === "建議" ? (sd === "buy" ? "建議買" : "建議賣") : z.mode === "相對" ? (sd === "buy" ? "相對看好" : "相對看淡") : null; }).filter(Boolean);
    st = parts.length ? `<span class="pill ${x.sides && x.sides.length ? "p-good" : "p-bad"} sm">${parts.join("、")}</span>` : `<span class="pill p-bad sm">資料不足</span>`;
    const tm = x.timing;
    const tmTxt = tm ? `<p class="note" style="margin:4px 0 0">時機：${TM_NAME[tm.best.split("_")[0]]}買、到期${TM_NAME[tm.best.split("_")[1]]}賣（過去 ${tm.n} 次平均 ${(tm.avg[tm.best] * 100).toFixed(2)}%，開盤買收盤賣 ${(tm.avg.open_close * 100).toFixed(2)}%）${help("timing")}</p>` : "";
    return `<div class="concl"><h3>${HZ_NAME[i]}<small>${HZ_SPAN[i]}</small></h3><p style="margin:0 0 6px">${st}</p>${gateLine(x, R)}${probLine(x)}${tmTxt}${x.bt && (x.bt.buy_n || x.bt.sell_n) ? `<p class="note" style="margin:0">兩年來照當時規則操作的實際成績（${x.bt.days} 天）：${btLine(x.bt, h)}。</p>` : ""}</div>`;
  }).join("");
  const nB = rated.filter((r) => raHas(r, "B")).length, nS = rated.filter((r) => raHas(r, "S")).length;
  view.innerHTML = `<h1 class="grad">評價清單</h1>
  <p class="lead">依 ${dayFull(R.day)} 收盤資料，每檔股票分別給出短、中、長期的「建議買／中立／建議賣」。每檔都逐檔估計「跑贏大盤機率」（加權指數由台積電等大型股主導，一般股票跑贏它的機會本來就不到一半，所以要和「一般股票」比）。準確度達 55% 以上才標「建議」；沒達到時，機率最高（最低）的一批標「相對看好／相對看淡」，並寫明準確度。</p>
  <section class="card"><div class="card-h"><h2>這套評價過去的成績</h2>${help("recrule")}<a class="more" href="#/check">看完整實測</a></div>
    <div class="grid g3 concls">${status}</div>
    <p class="note" style="margin:10px 0 0">${gateRule(R)}</p>
    <p class="note" style="margin:6px 0 0">大盤目前：未來 1 週${M.short.label}、1 個月${M.mid.label}、3 個月${M.long.label}。「比大盤多賺」是相對表現；大盤若大跌，建議買的股票也可能下跌。</p></section>
  <div class="section filters"><div class="seg fill" id="pside"><button data-s="B">建議買／相對看好（${nB}）</button><button data-s="S">建議賣／相對看淡（${nS}）</button></div>
    <div class="seg fill" id="phz"><button data-h="all">任一期間</button>${HZ.map((h, i) => `<button data-h="${i}">${HZ_NAME[i]}</button>`).join("")}</div></div>
  <section class="card flush section" id="plist"></section>
  <p class="disclaimer">評價是依過去統計自動產生的參考，不保證獲利，也不是投資建議。停損、目標價是過去同類股票的常見漲跌範圍，請依自己的資金與風險承受度調整。「建議賣」表示預期表現落後大盤，持有者可考慮減碼，沒有持有的可以避開。</p>`;
  const draw = () => {
    $$("#pside button").forEach((b) => b.classList.toggle("on", b.dataset.s === pickSide));
    $$("#phz button").forEach((b) => b.classList.toggle("on", b.dataset.h === String(pickHz)));
    const hi = pickHz === "all" ? null : +pickHz;
    let rows = rated.filter((r) => hi == null ? raHas(r, pickSide) : sideHit(r.ra[hi], pickSide));
    rows.sort((a, b) => raKey(b, pickSide, hi) - raKey(a, pickSide, hi));
    const shown = rows.slice(0, pickLimit);
    $("#plist").innerHTML = rows.length ? `<div class="tbl-wrap"><table class="tbl ptbl"><thead><tr><th>股票</th><th>收盤</th>${HZ.map((h, i) => `<th>${HZ_NAME[i]}</th>`).join("")}<th>${pickSide === "B" ? "跑贏大盤機率" : "跑輸大盤機率"}${help("beatprob")}</th><th>預期比大盤</th><th>停損參考</th><th>目標參考</th><th style="text-align:left">理由</th></tr></thead><tbody>
      ${shown.map((r) => { const m = hi != null ? hi : raMain(r), ex = (r.rx || [])[m], x = info[r.c] || {}; const same = x.h && HZ[m] === x.h; return `<tr style="cursor:pointer" onclick="location.hash='#/stock/${r.c}'">
        <td><b>${esc(r.n)}</b>${starBtn(r.c)}<br><span class="muted small">${r.c}${r.ind ? "・" + esc(r.ind) : ""}</span></td>
        <td>${fmtPx(r.px)}<br>${chgHtml(r.chg)}</td>
        ${HZ.map((h, i) => `<td>${rTag(raOf(r, i), { title: raTitle(r, i) })}</td>`).join("")}
        <td>${(r.rb || [])[m] != null ? `<b class="num">${pctTxt(pickSide === "B" ? r.rb[m] : 1 - r.rb[m])}</b><br><span class="muted small">${HZ_NAME[m]}${pbBase[m] != null ? `・一般 ${pctTxt(pickSide === "B" ? pbBase[m] : 1 - pbBase[m])}` : ""}</span>` : "—"}</td>
        <td>${ex != null ? `<span class="${cls(ex)}">${ex > 0 ? "+" : ""}${(ex * 100).toFixed(1)}%</span><br><span class="muted small">${HZ_NAME[m]}</span>` : "—"}</td>
        <td>${same ? fmtPx(x.stop) : "—"}</td><td>${same ? fmtPx(x.target) : "—"}</td>
        <td class="txt">${esc((same && Array.isArray(x.why) ? x.why : []).slice(0, 2).join("；"))}</td></tr>`; }).join("")}
      </tbody></table></div>${rows.length > pickLimit ? `<div style="padding:14px 22px"><button class="btn" id="pmore">再顯示 50 檔（共 ${rows.length} 檔）</button></div>` : ""}` :
      `<div class="empty"><p>這個期間今天沒有符合條件的股票。</p></div>`;
    const mb = $("#pmore"); if (mb) mb.addEventListener("click", () => { pickLimit += 50; draw(); });
    FX.enhance($("#plist"));
  };
  $("#pside").addEventListener("click", (e) => { const b = e.target.closest("[data-s]"); if (b) { pickSide = b.dataset.s; pickLimit = 50; draw(); } });
  $("#phz").addEventListener("click", (e) => { const b = e.target.closest("[data-h]"); if (b) { pickHz = b.dataset.h; pickLimit = 50; draw(); } });
  draw();
}
const pctTxt = (x) => x == null ? "—" : Math.round(x * 100) + "%";
function beatLine(x, st, up_) {
  if (!x || x.pb == null) return "";
  const base = st && st.prob ? st.prob.base : null;
  const v = up_ === false ? 1 - x.pb : x.pb;
  return `<div class="pbl"><span>${up_ === false ? "跑輸大盤機率" : "跑贏大盤機率"}${help("beatprob")}</span><b class="num">${pctTxt(v)}</b>${base != null ? `<span class="note">一般股票 ${pctTxt(up_ === false ? 1 - base : base)}</span>` : ""}</div>`;
}
const HZ_TD = [5, 20, 60];
function endDay(day, n) {
  const d = new Date(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6, 8));
  d.setDate(d.getDate() + Math.round(n * 7 / 5));
  return `${d.getMonth() + 1}/${d.getDate()}`;
}
// 今日盤勢一句話（開盤前依隔夜美股與大跌風險）；依據與實測收在可展開區塊
function briefCard(SI) {
  const B = SI && SI.brief;
  if (!B || !B.sentence) return "";
  const P = (v) => v == null ? "—" : Math.round(v * 100) + "%";
  const ov = SI.overnight, st = SI.ov_stat || {}, A = st.all, Y = st.y2, nr = ov && ov.near;
  const tone = B.level === "高" || B.level === "偏高" ? "rk2" : (B.p_up != null && B.p_up >= 0.55 ? "rk0" : B.p_up != null && B.p_up <= 0.45 ? "rk2" : "rk1");
  const lv = B.live || {};
  return `<section class="card section briefcard ${tone}"><div class="card-h"><h2>${svgI("fut")} 今日盤勢</h2>${B.target ? `<span class="note">${B.target.slice(4, 6)}/${B.target.slice(6)} 開盤前・${esc(B.at.slice(5))} 更新</span>` : ""}${help("brief")}</div>
    <p class="brief1">${esc(B.sentence)}</p>
    ${B.ctx ? `<p class="note" style="margin:4px 0 0">${esc(B.ctx)}（說明背景，見下方「國內外情勢」）</p>` : ""}
    <details class="fold"><summary class="note">依據與準不準</summary>
      ${nr ? `<p class="note" style="margin:6px 0 0">過去隔夜美股和這次最相近的 ${nr.n} 天，台股當天 ${P(nr.up)} 收紅，中間值 ${(nr.med * 100).toFixed(1)}%（6 成落在 ${(nr.lo * 100).toFixed(1)}%～${(nr.hi * 100).toFixed(1)}%）。</p>` : `<p class="note" style="margin:6px 0 0">美股還沒收盤，方向要等早上 7:35 左右更新；目前只有大跌風險。</p>`}
      ${A ? `<p class="note">實測（${st.from.slice(0, 4)} 年起，每天只用當時已知的資料）：用隔夜台積電 ADR 與費城半導體猜台股當天收紅或收黑，猜對 ${P(A.hit)}（一律猜漲 ${P(A.up)}）；機率離 50% 較遠（≥65% 或 ≤35%）的 ${A.strong_n} 天猜對 ${P(A.strong_hit)}。${Y ? `最近兩年猜對 ${P(Y.hit)}（一律猜漲 ${P(Y.up)}）。` : ""}</p>` : ""}
      ${lv.n ? `<p class="note">前瞻實測（開盤前事先存下的預測）：${lv.n} 天猜對 ${P(lv.hit)}。</p>` : `<p class="note">前瞻實測：從 2026/11/6 開始，每天開盤前存下預測、收盤後對答案。</p>`}
      <p class="note">建議的規則是事先定好的：大跌風險「高」→ 減碼、不追高；「偏高」→ 不加碼、設停損；其他時候看收紅機率提醒追價或分批。只看隔夜美股與台股本身的統計，盤中突發消息看不出來。</p>
    </details></section>`;
}
// 國內外情勢：國際、國內指標與政經新聞主題（說明背景；實測對方向的預測力很弱）
const SITU_TONE = { "偏不利": "rsw", "偏有利": "rbw", "中性": "rn" };
function situCard(SI) {
  if (!SI || !((SI.intl || []).length || (SI.dom || []).length || SI.news)) return "";
  const row = (x) => `<li class="si1"><div class="sih"><b>${esc(x.name)}</b><span class="rt ${SITU_TONE[x.tone] || "rn"}">${esc(x.tone)}</span></div><div class="siv">${esc(x.v)}</div><div class="note">${esc(x.note)}</div></li>`;
  const N = SI.news, T = (N && N.topics) || [];
  const heatTone = { "升溫": "rsw", "降溫": "rn", "持平": "rn", "資料累積中": "rn" };
  const topic = (t) => `<details class="fold situt"><summary><b>${esc(t.name)}</b> <span class="note">近 3 天 ${t.n} 則${t.base != null ? `（平常每天 ${t.base} 則）` : ""}</span> <span class="rt ${heatTone[t.heat]}">${esc(t.heat)}</span> <span class="note">${esc(t.tone)}</span></summary>
    ${t.top.length ? `<ul class="news">${t.top.map((n) => `<li><a href="${esc(n.url || "#")}" target="_blank" rel="noopener">${esc(n.t)}</a> <span class="note">${esc(n.src || "")}</span></li>`).join("")}</ul>` : '<p class="note">最近 3 天沒有相關新聞。</p>'}</details>`;
  const hot = T.filter((t) => t.heat === "升溫").map((t) => t.name);
  return `<section class="card section situcard"><div class="card-h"><h2>${svgI("globe")} 國內外情勢</h2>${help("situ")}</div>
    <p>${esc(SI.summary)}${hot.length ? `新聞升溫：${esc(hot.join("、"))}。` : ""}</p>
    <details class="fold"><summary class="note">國際（${(SI.intl || []).length} 項）</summary><ul class="silist">${(SI.intl || []).map(row).join("")}</ul></details>
    <details class="fold"><summary class="note">國內（${(SI.dom || []).length} 項）</summary><ul class="silist">${(SI.dom || []).map(row).join("")}</ul></details>
    ${T.length ? `<details class="fold"><summary class="note">政治與經濟新聞（${T.length} 個主題，最近 3 天 ${N.n} 則）</summary>${T.map(topic).join("")}<p class="note">新聞來源：鉅亨網台灣政經、國際政經、頭條與 Yahoo 股市；依關鍵字分主題，偏多偏空用標題的用詞判斷，只是大略的參考。</p></details>` : ""}
    <details class="fold"><summary class="note">這些情勢能不能預測大盤？</summary><p class="note" style="margin:6px 0 0">${esc(SI.verdict)}</p></details>
  </section>`;
}
// 大跌風險（加權指數）：等級、機率、怎麼應對；細節收在可展開區塊
const RISK_TONE = { "低": "rk0", "正常": "rk1", "偏高": "rk2", "高": "rk3" };
const RISK_DO = {
  "低": "照常操作。評價照常參考。",
  "正常": "照常操作，記得每筆都想好停損。",
  "偏高": "大盤上下震盪變大：新買進可以分批、不要一次買滿；手上的股票先想好跌到哪裡要賣。",
  "高": "降低持股（例如減到平常的一半）、不追高、嚴守停損。「相對看好」比的是大盤，大盤一起大跌時它們也可能跟著跌。",
};
function riskCard(R, LV) {
  if (!R || !R.level) return "";
  const P = (v) => v == null ? "—" : (v * 100 < 10 ? (v * 100).toFixed(1) : Math.round(v * 100)) + "%";
  const w5 = R.w5, d1 = R.d1, bt = R.bt || {}, A = bt.all || {}, Y = bt.y2 || {};
  const rate = (arr, lv) => ((arr || []).find((x) => x.lv === lv) || {}).rate;
  const ov = d1.ov;
  const morning = ov ? `已加入隔夜美股（${ov.day.slice(4, 6)}/${ov.day.slice(6)} 收盤：台積電 ADR ${(ov.by.TSM * 100).toFixed(1)}%、費城半導體 ${(ov.by["^SOX"] * 100).toFixed(1)}%）` : "美股收盤後（隔天早上 7:35）會再加上隔夜美股更新";
  const lr = (LV && LV.risk) || null;
  const liveRows = lr ? ["高", "偏高"].filter((k) => lr[k] && lr[k].n1).map((k) => `${k} ${lr[k].n1} 天，隔天跌 2% 以上 ${P(lr[k].d1)}${lr[k].n5 ? `；一週內跌 4% 以上 ${P(lr[k].w5)}（${lr[k].n5} 天）` : ""}`) : [];
  const os_ = d1.ov_stat;
  return `<section class="card section riskcard ${RISK_TONE[R.level]}"><div class="card-h"><h2>${svgI("fut")} 大盤大跌風險</h2><span class="rk ${RISK_TONE[R.level]}">${R.level}</span>${help("risk")}</div>
    <div class="kv mini rkv">
      <div><span>5 個交易日內跌 4% 以上</span><b class="num">${P(w5.p)}</b><span class="note">平常約 ${P(w5.base)}</span></div>
      <div><span>下個交易日跌 2% 以上</span><b class="num">${P(d1.p)}</b><span class="note">平常約 ${P(d1.base)}</span></div>
    </div>
    <p class="rkdo"><b>怎麼應對：</b>${RISK_DO[R.level]}</p>
    <p class="note" style="margin:4px 0 0">依據：${esc((R.why || []).join("；"))}。${morning}。</p>
    <details class="fold"><summary class="note">準不準？高風險時減碼有沒有用？</summary>
      <p class="note" style="margin:6px 0 0">${R.since} 年以來，每天只用當時已知的資料估計，各等級後來真的發生的比例：</p>
      <table class="tbl rktbl"><thead><tr><th>等級</th><th>5 天內跌 4% 以上</th><th>隔天跌 2% 以上</th></tr></thead><tbody>
      ${["低", "正常", "偏高", "高"].map((k) => `<tr${k === R.level ? ' class="on"' : ""}><td><span class="rk ${RISK_TONE[k]}">${k}</span></td><td class="num">${P(rate(w5.levels, k))}</td><td class="num">${P(rate(d1.levels, k))}</td></tr>`).join("")}
      </tbody></table>
      ${os_ ? `<p class="note">加入隔夜美股後（最近 ${os_.n} 個交易日實測）：風險最高的一成日子，隔天真的跌 2% 以上的比例 ${P(os_.top_o)}（只看台股資料是 ${P(os_.top_b)}，平均 ${P(os_.base)}）。</p>` : ""}
      ${A.hold && A.half ? `<p class="note">應對的回測（${bt.from.slice(0, 4)} 年起，只在「高」時把持股減半）：最大回落 ${P(-A.hold.mdd)} → ${P(-A.half.mdd)}，年報酬 ${P(A.hold.cagr)} → ${P(A.half.cagr)}。${Y.hold && Y.half ? `但最近兩年大多頭，減碼會少賺（年報酬 ${P(Y.hold.cagr)} → ${P(Y.half.cagr)}）。` : ""}風險高時隔天平均漲跌接近 0（${bt.hi_next_up != null ? `${P(bt.hi_next_up)} 的日子上漲` : ""}），所以這是控制虧損的方法，不是預測下跌。</p>` : ""}
      ${liveRows.length ? `<p class="note">前瞻實測（每天事先存下的等級）：${esc(liveRows.join("；"))}。</p>` : ""}
      <p class="note">限制：完全沒有前兆的突發消息，發生前通常看不出來；這裡能做的是在第一次大跌之後、或美股先跌的隔天早上提高警示。</p>
    </details></section>`;
}
// 大跌之後：剛急跌時，歷史上同級急跌之後怎麼走、各種應對方式的結果（研究見 tools/crash_study.py）
function crashCard(C) {
  if (!C || !C.active || !C.study || !C.study.grp) return "";
  const st = C.state, tr = C.trig, Sd = C.study, g = Sd.grp, o = Sd.other, a = Sd.all, pol = Sd.policy || {};
  const P = (v, s) => v == null ? "—" : `${s && v > 0 ? "+" : ""}${Math.round(v * 100)}%`;
  const P1 = (v) => v == null ? "—" : `${v > 0 ? "+" : ""}${(v * 100).toFixed(1)}%`;
  const md = (d) => `${+d.slice(4, 6)}/${+d.slice(6)}`;
  const ymd = (d) => `${d.slice(0, 4)}/${+d.slice(4, 6)}/${+d.slice(6)}`;
  const kindTxt = tr.kind === "B" ? "20 個交易日跌 20% 以上" : "5 個交易日跌 10% 以上";
  const grpTxt = tr.hot ? "急跌前一年大漲 30% 以上" : "急跌前一年漲幅不到 30%";
  const eps = (Sd.episodes || []).map((e) => `<tr><td>${ymd(e.d)}</td><td>${esc(e.mk.join("、"))}</td><td class="num">${P(e.g, 1)}</td><td class="num ${cls(e.f250)}">${P(e.f250, 1)}</td><td class="num">${P(e.mn, 1)}</td></tr>`).join("");
  const tw = ((C.tw || {})[tr.kind] || []).map((e) => `<tr><td>${ymd(e.d)}</td><td class="num">${P1(e.r)}</td><td class="num ${cls(e.f20)}">${P1(e.f20)}</td><td class="num ${cls(e.f60)}">${P1(e.f60)}</td><td class="num ${cls(e.f250)}">${e.done ? P1(e.f250) : "—"}</td><td class="num">${e.mn != null ? P1(e.mn) : "—"}</td></tr>`).join("");
  return `<section class="card section crashcard"><div class="card-h"><h2>${svgI("fut")} 大跌之後：歷史上怎麼走、怎麼應對</h2><span class="rk rk3">急跌中</span>${help("crash")}</div>
    <p>加權指數 ${md(st.day)} 收 ${fmtPx(st.close)}：近 20 天 ${P1(st.r20)}、近 5 天 ${P1(st.r5)}，比 ${md(st.peak_day)} 的高點 ${fmtPx(st.peak)} 低 ${Math.abs(st.dd * 100).toFixed(1)}%。${ymd(tr.first)} 起符合「${kindTxt}」的急跌${tr.prior_gain != null ? `，急跌前一年漲了 ${P(tr.prior_gain)}` : ""}。</p>
    <div class="kv mini crkv">
      <div><span>一年後平均</span><b class="num ${cls(g.f250)}">${P(g.f250, 1)}</b><span class="note">中間值 ${P(g.f250_med, 1)}</span></div>
      <div><span>一年後上漲</span><b class="num">${P(g.up250)}</b><span class="note">的波段</span></div>
      <div><span>之後又再跌 20% 以上</span><b class="num">${P(g.worse20)}</b><span class="note">再跌 10% 以上 ${P(g.worse10)}</span></div>
      <div><span>之後最低（中間值）</span><b class="num neg">${P(g.mn_med, 1)}</b><span class="note">從急跌那天收盤算</span></div>
    </div>
    <p class="note" style="margin:6px 0 0">依據：${esc((Sd.markets || []).length)} 個市場、${Sd.since} 年以來「${grpTxt}」的同級急跌 ${g.n} 波（不同市場同時發生算一波）。${o ? `另一組（${tr.hot ? "跌前沒有大漲" : "跌前大漲"}）${o.n} 波：一年後平均 ${P(o.f250, 1)}、${P(o.up250)} 上漲${tr.hot ? "——大漲之後的急跌，結果明顯比較差" : ""}。` : ""}</p>
    <h3 class="crh">怎麼應對（歷史數字，事先定好的比較方式）</h3>
    <ol class="crrules">${(C.rules || []).map((r) => `<li><b>${esc(r.t)}</b><span>${esc(r.d)}</span></li>`).join("")}</ol>
    <details class="fold"><summary class="note">各種做法的比較表</summary>
      <p class="note" style="margin:6px 0 0">從急跌那天收盤開始算一年（250 個交易日），訊號收盤判斷、隔天收盤執行，每次買賣扣 0.15%。「${grpTxt}」的 ${g.n} 波：</p>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>手上有股票</th><th>一年報酬（平均）</th><th>期間最大回落（中間值）</th></tr></thead><tbody>
        <tr><td>抱住不動</td><td class="num">${P1(g.hold)}</td><td class="num">${P1(g.hold_mdd)}</td></tr>
        <tr><td>全部賣出，等站回 200 日均線再買回</td><td class="num">${P1(g.s200)}</td><td class="num">${P1(g.s200_mdd)}</td></tr>
        <tr><td>賣一半，等站回 20 日均線再買回</td><td class="num">${P1(g.half)}</td><td class="num">${P1(g.half_mdd)}</td></tr>
      </tbody></table></div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>新的資金</th><th>一年報酬（平均）</th><th>比一次買好的比例</th></tr></thead><tbody>
        <tr><td>急跌當天一次買進</td><td class="num">${P1(g.now)}</td><td class="num">—</td></tr>
        <tr><td>分 3 批（當天、20 天後、40 天後）</td><td class="num">${P1(g.n3)}</td><td class="num">${P(g.n3_win)}</td></tr>
      </tbody></table></div>
      ${pol.hold && pol.ma200 ? `<p class="note">長期一直使用的規則（9 個市場各自從有資料起算，平均）：一直抱住 年報酬 ${P1(pol.hold.cagr)}、最大回落 ${P1(pol.hold.mdd)}；只在 200 日均線之上持有 ${P1(pol.ma200.cagr)}、${P1(pol.ma200.mdd)}；依波動調整持股 ${P1(pol.vol.cagr)}、${P1(pol.vol.mdd)}。指數不含股利、現金不計利息。</p>` : ""}
    </details>
    ${eps ? `<details class="fold"><summary class="note">歷史上「跌前大漲」的同級急跌（${(Sd.episodes || []).length} 波）</summary>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>日期</th><th>市場</th><th>跌前一年</th><th>一年後</th><th>之後最低</th></tr></thead><tbody>${eps}</tbody></table></div>
      <p class="note">有像 1987、2020 年很快漲回的，也有像 1929、2000 年接著再跌三、四成的。每次原因不同，這裡看不出這次會是哪一種。</p></details>` : ""}
    ${tw ? `<details class="fold"><summary class="note">台股自己（${C.tw_since} 年起）的同級急跌</summary>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>日期</th><th>跌幅</th><th>20 天後</th><th>60 天後</th><th>一年後</th><th>之後一年最低</th></tr></thead><tbody>${tw}</tbody></table></div></details>` : ""}
    <p class="note" style="margin:8px 0 0">限制：同級的急跌在歷史上不多（每組幾十波甚至只有 10 波），這是「過去大致怎麼走」，不是預測這次；不構成投資建議。</p>
  </section>`;
}
// 法規與重大消息（app/events.py；事件庫 app/events.json）
function eventsCard(E) {
  if (!E || !(E.events || []).length) return "";
  const P1 = (v) => v == null ? "—" : `${v > 0 ? "+" : ""}${(v * 100).toFixed(1)}%`;
  const md = (d) => `${+d.slice(4, 6)}/${+d.slice(6)}`;
  const ymd = (d) => `${d.slice(0, 4)}/${+d.slice(4, 6)}/${+d.slice(6)}`;
  const on = E.events.filter((e) => e.active), off = E.events.filter((e) => !e.active);
  const row = (e) => `<li class="ev1"><span class="evk ${e.kind === "rule" ? "evr" : "evn"}">${e.kind === "rule" ? "法規" : "消息"}</span>
      <div><b>${esc(e.title)}</b> <span class="note">${md(e.start)} 起${e.end ? `～${md(e.end)}` : ""}・當天加權指數 <span class="${cls(e.day_ret)}">${P1(e.day_ret)}</span></span>
      <p class="note evw">${esc(e.what)}${(e.src || []).length ? `（來源：${e.src.map((x) => `<a href="${esc(x[1])}" target="_blank" rel="noopener">${esc(x[0])}</a>`).join("、")}）` : ""}</p></div></li>`;
  const L = E.lesson || {}, hs = E.hist_sum || {}, B = E.ban;
  const hist = (E.hist || []).map((h) => `<tr><td>${ymd(h.d)}</td><td class="evn1" title="${esc(h.what || "")}">${esc(h.name)}</td><td class="num ${cls(h.f5)}">${P1(h.f5)}</td><td class="num ${cls(h.f20)}">${P1(h.f20)}</td><td class="num ${cls(h.f60)}">${P1(h.f60)}</td></tr>`).join("");
  const det = (E.detect || []).map((x) => `<li><span class="note">${md(x.d)}</span> ${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.t)}</a>` : esc(x.t)}</li>`).join("");
  return `<section class="card section evcard"><div class="card-h"><h2>${svgI("fut")} 法規與重大消息</h2>${E.caution ? `<span class="rk rk2">影響中</span>` : ""}${help("events")}</div>
    <ul class="evlist">${on.slice(0, 3).map(row).join("")}</ul>
    ${on.length > 3 ? `<details class="fold"><summary class="note">其他還有效的措施（${on.length - 3}）</summary><ul class="evlist">${on.slice(3).map(row).join("")}</ul></details>` : ""}
    ${E.caution ? `<div class="evtip"><b>對你的意思</b><ul>
      ${B ? `<li>限空令期間（${md(B.start)} 起分三波加碼${B.full ? `，${md(B.full)} 起全面` : ""}）不能在平盤以下融券、借券放空；現股當沖「先賣」一定要當天買回，買不回會違約交割。機器人當沖遇到開盤就漲停的股票不先賣。</li>` : ""}
      <li>評價看不懂消息本身。這波重大消息行情裡（${md("20261109")}～${md(L.asof || E.day)}，${L.days || "—"} 天）短期排名前段只有 ${pctTxt(L.short_top)} 跑贏加權指數（平常約 ${pctTxt(L.short_norm)}），<b>短期評價參考價值較低</b>；中長期評價與準確度把關照常。</li>
      <li>消息帶動的單日大漲大跌，隔幾天常有反向震盪；單筆金額縮小、不要追漲停。</li></ul></div>` : ""}
    ${off.length ? `<details class="fold"><summary class="note">最近結束的事件（${off.length}）</summary><ul class="evlist">${off.map(row).join("")}</ul></details>` : ""}
    ${hist ? `<details class="fold"><summary class="note">歷次限空令之後加權指數怎麼走（${hs.n || 0} 次）</summary>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>開始</th><th>原因</th><th>5 天後</th><th>20 天後</th><th>60 天後</th></tr></thead><tbody>${hist}</tbody></table></div>
      <p class="note">從開始前一天收盤算。${hs.n ? `${hs.n} 次中 ${hs.up60} 次 60 天後比較高（平均 ${P1(hs.avg60)}）` : ""}${B && B.since != null ? `；這次從 ${md(B.start)} 前一天到現在 ${P1(B.since)}` : ""}。只有 ${hs.n || 0} 次、原因各不同（2008 年仍再跌兩成），限空令本身不保證止跌。</p></details>` : ""}
    ${det ? `<details class="fold"><summary class="note">最近幾天的相關新聞（自動找出，可能還沒整理進上面）</summary><ul class="evdet">${det}</ul></details>` : ""}
  </section>`;
}
function mktCard(L, MD) {
  const M = L.market, MC = (MD && MD.market_check) || {};
  if (!HZ.some((h) => M.horizons[h] && M.horizons[h].fc)) return "";
  const pts = (v) => Math.round(v).toLocaleString("en-US");
  const sg = (x) => `<span class="${cls(x)}">${x > 0 ? "+" : ""}${(x * 100).toFixed(1)}%</span>`;
  const cells = HZ.map((h, i) => {
    const x = M.horizons[h], f = x.fc, c = MC[h] || {};
    if (!f) return `<div class="mk1"><h3>${HZ_NAME[i]}<small>${HZ_SPAN[i]}</small></h3><p class="note">資料不足</p></div>`;
    const tone = f.p_up >= 0.6 ? "rbw" : f.p_up <= 0.4 ? "rsw" : "rn";
    const word = f.p_up >= 0.6 ? "偏向上漲" : f.p_up <= 0.4 ? "偏向下跌" : "漲跌機會差不多";
    const why = [...(x.pos || []).map((t) => "＋" + t), ...(x.neg || []).map((t) => "－" + t)].slice(0, 4);
    return `<div class="mk1"><h3>${HZ_NAME[i]}<small>到 ${endDay(L.day, HZ_TD[i])} 左右</small></h3>
      <div class="mkp"><span class="rt ${tone}">${word}</span><span>上漲機率</span><b class="num">${pctTxt(f.p_up)}</b></div>
      <p class="note" style="margin:2px 0 8px">${f.since} 年來一般 ${pctTxt(f.p0)}・最近一年 ${pctTxt(f.p_year)}</p>
      <div class="kv mini">
        <div><span>到期時大概</span><b>${pts(f.med_lv)}</b><span class="note">${sg(f.med)}</span></div>
        <div><span>8 成機會落在</span><b class="sm2">${pts(f.lo_lv)}～${pts(f.hi_lv)}</b><span class="note nw">${sg(f.lo)}～${sg(f.hi)}</span></div>
        <div><span>期間內高點可能到</span><b>${pts(f.max50_lv)}</b><span class="note">1 成機會衝過 ${pts(f.max90_lv)}</span></div>
        <div><span>期間內低點可能到</span><b>${pts(f.min50_lv)}</b><span class="note">1 成機會跌破 ${pts(f.min10_lv)}</span></div>
      </div>
      ${f.wide ? `<p class="note" style="margin:8px 0 0">剛急跌：這段範圍已改用最近 5 天與 20 天的波動計算（約平常算法的 ${f.wide.toFixed(1)} 倍寬），急跌後一週大漲大跌都常見。</p>` : ""}
      ${why.length ? `<p class="note" style="margin:8px 0 0">依據：${esc(why.join("；"))}${f.rel != null && f.rel < 0.3 ? "。模型最近判斷力不足，以歷史上漲比例為主" : ""}</p>` : (f.rel != null && f.rel < 0.3 ? `<p class="note" style="margin:8px 0 0">模型最近判斷力不足，以歷史上漲比例為主。</p>` : "")}
      ${c.n ? `<p class="note" style="margin:4px 0 0">大盤分數過去兩年實測：說偏多的 ${c.bull_n} 天，${pctTxt(c.bull_hit)} 真的漲${c.bear_n ? `；說偏空的 ${c.bear_n} 天，${pctTxt(c.bear_hit)} 真的跌` : ""}（一律猜漲是 ${pctTxt(c.base_up)}）。${f.cov != null ? `範圍：近 5 年 8 成範圍實際涵蓋 ${pctTxt(f.cov)}。` : ""}</p>` : ""}
    </div>`;
  }).join("");
  return `<section class="card section mkcard"><div class="card-h"><h2>${svgI("fut")} 大盤預測（加權指數 ${fmtPx(M.taiex)}）</h2>${help("mktfc")}<a class="more" href="#/check">看準不準</a></div>
    <div class="grid g3 rsum">${cells}</div></section>`;
}
const TM_NAME = { open: "開盤", close: "收盤前" };
function nextTradeDay(day, n) {
  const d = new Date(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6, 8));
  while (n > 0) { d.setDate(d.getDate() + 1); if (d.getDay() !== 0 && d.getDay() !== 6) n--; }
  return `${d.getMonth() + 1}/${d.getDate()}`;
}
function timingLine(tm, i, side, day) {
  if (!tm) return "";
  const pc = (x) => `${x > 0 ? "+" : ""}${(x * 100).toFixed(2)}%`;
  if (side === "S") {
    if (tm.sell_open_gain == null) return "";
    const op = tm.sell_open_gain > 0;
    return `<p class="note tmline"><b>時機：</b>持有要減碼的話，${nextTradeDay(day, 1)} <b>${op ? "開盤" : "收盤前"}</b>賣。依據：過去 ${tm.days} 天這類賣出訊號 ${tm.sell_n} 次，開盤賣比收盤賣平均${op ? "多拿" : "少拿"} ${Math.abs(tm.sell_open_gain * 100).toFixed(2)}%（${Math.round((op ? tm.sell_open_better : 1 - tm.sell_open_better) * 100)}% 的情況這樣比較好）。${help("timing")}</p>`;
  }
  const [en, ex] = tm.best.split("_"), a = tm.avg;
  return `<p class="note tmline"><b>時機：</b>${nextTradeDay(day, 1)} <b>${TM_NAME[en]}</b>買進（${en === "close" ? "13:25～13:30 收盤集合競價" : "9:00 開盤集合競價"}），持有 ${[5, 20, 60][i]} 個交易日，約 ${nextTradeDay(day, 1 + [5, 20, 60][i])} <b>${TM_NAME[ex]}</b>賣出。依據：過去 ${tm.days} 天同類訊號 ${tm.n} 次，這樣做平均 ${pc(a[tm.best])}（扣成本），開盤買、收盤賣是 ${pc(a.open_close)}${tm.better_close >= 0.55 ? `；${Math.round(tm.better_close * 100)}% 的情況收盤前買比開盤買划算` : "（每一筆的差別不大，好處是長期平均累積出來的）"}。${help("timing")}</p>`;
}
function ratingCard(d, r, RC) {
  const hs = (d.rec && d.rec.hs) || {};
  const px = r.px ?? ((d.hist[d.hist.length - 1] || [])[4]);
  const cells = HZ.map((h, i) => {
    const a = raOf(r, i), x = hs[h] || {}, st = (RC && RC.h[h]) || {};
    const on = st.active && st.sides && st.sides.length;
    let body;
    if (a === "B" || a === "S" || a === "b" || a === "s") {
      const lo = Math.min(x.lo ?? -0.05, -0.02), hi = Math.max(x.hi ?? 0.05, 0.02);
      const up_ = a === "B" || a === "b";
      const stop = px ? px * (1 + (up_ ? lo : hi)) : null, tgt = px ? px * (1 + (up_ ? hi : lo)) : null;
      body = `${beatLine(x, st, up_)}<div class="kv mini"><div><span>預期比大盤</span><b class="${cls(x.ex)}">${x.ex != null ? (x.ex > 0 ? "+" : "") + (x.ex * 100).toFixed(1) + "%" : "—"}</b></div>
        <div><span>上漲機率</span><b>${x.up != null ? (x.up * 100).toFixed(0) + "%" : "—"}</b></div>
        <div><span>停損參考</span><b>${fmtPx(stop)}</b></div><div><span>目標參考</span><b>${fmtPx(tgt)}</b></div></div>`;
      const why = ((d.h[h] && (up_ ? d.h[h].pos : d.h[h].neg)) || []).slice(0, 2);
      if (why.length) body += `<p class="note" style="margin:6px 0 0">理由：${esc(why.join("；"))}</p>`;
      body += timingLine(st.timing, i, up_ ? "B" : "S", (RC && RC.day) || S.latest.day);
      if (up_ && !r.etf && !(S.status && S.status.static)) body += `<a class="btn sm" style="margin-top:6px" href="#/paper/${r.c}/plan-${h}">依時機模擬買進</a>`;
      const z = (st.gate || {})[up_ ? "buy" : "sell"] || {};
      const acc = a === "b" || a === "s" ? z.trail : z.rate;
      if (acc != null) body += `<p class="note" style="margin:4px 0 0">${a === "b" || a === "s" ? "未達建議門檻，" : ""}${r.etf ? "ETF 的" : ""}這類評價最近準確度 ${Math.round(acc * 100)}%（${up_ ? "跑贏" : "跑輸"}加權指數的比例）</p>`;
    } else if (a === "N") {
      const gOff = st.gate && Object.values(st.gate).some((z) => z.off);
      body = `${beatLine(x, st)}${x.pb != null && x.ex != null ? `<div class="kv mini"><div><span>預期比大盤</span><b class="${cls(x.ex)}">${(x.ex > 0 ? "+" : "") + (x.ex * 100).toFixed(1)}%</b></div><div><span>上漲機率</span><b>${pctTxt(x.up)}</b></div></div>` : ""}<p class="note" style="margin:4px 0 0">${esc(r.rn ? r.rn : neutralWhy(x, st))}</p>`;
    } else body = `<p class="note" style="margin:4px 0 0">${esc(r.rn || (r.etf ? "這類 ETF 不給評價" : "資料不足，不給評價"))}</p>`;
    return `<div class="rcell ${a === "B" ? "buy" : a === "S" ? "sell" : ""}"><h3>${HZ_NAME[i]}<small>${HZ_SPAN[i]}</small></h3>${rTag(a, { big: true, title: raTitle(r, i) })}${body}</div>`;
  }).join("");
  return `<section class="card section rcard">${stockSummary(r, hs, RC, px)}<div class="grid g3">${cells}</div>
    <p class="note" style="margin:10px 0 0">評價是依過去統計自動產生的參考，不保證獲利。「跑贏大盤機率」與「上漲機率」依這檔股票自己的條件逐檔估算；「預期比大盤」是過去機率和它相近的股票，之後比加權指數多賺（負數＝少賺）的中間值，也就是典型的一檔。${help("recrule")}</p></section>`;
}
// 中立時用白話說明（和跑贏大盤機率一致，不再一律說「分數在中間」）
function neutralWhy(x, st) {
  const base = st && st.prob ? st.prob.base : null;
  if (x && x.pb != null && base != null) {
    if (x.pb <= base - 0.03) return "跑贏大盤的機會比一般股票低，但還沒低到列入「建議賣」或「相對看淡」";
    if (x.pb >= base + 0.03) return "比一般股票好一點，但還沒排進最看好的那一批";
    return "和一般股票差不多，看不出明顯的好壞";
  }
  return "分數在中間，沒有明顯優勢";
}
// 個股頁最上方的一句話
function stockSummary(r, hs, RC, px) {
  const i = S.hz, a = raOf(r, i);
  if (!a) return "";
  const x = hs[HZ[i]] || {}, g = ((RC && RC.h[HZ[i]]) || {}).gate || {};
  const P = (v) => v == null ? "—" : Math.round(v * 100) + "%";
  const W = r.etf ? " ETF " : "股票";
  const msg = {
    B: `過去照這類評價買，約 ${P((g.buy || {}).rate)} 的時候跑贏大盤。`,
    b: `比大多數${W}好一些，但還沒達到「建議買」的標準（這類${W}過去只有 ${P((g.buy || {}).trail)} 跑贏大盤），適合先觀察。`,
    N: r.rn ? `${r.rn}。` : r.etf ? "在 ETF 裡排名中間，看不出明顯的好壞。" : `${neutralWhy(x, (RC && RC.h[HZ[i]]) || {})}。`,
    s: `比大多數${W}差一些，但還沒達到「建議賣」的標準；手上有的話留意就好。`,
    S: `過去約 ${P((g.sell || {}).rate)} 的時候，這類${W}之後比大盤差。手上有可以考慮賣掉或不要加碼，沒有就先別買。`,
  }[a];
  const lot = px ? px * 1000 : null;
  const lotTxt = lot && !r.etf ? `買一張（1,000 股）約 ${lot >= 1e4 ? (lot / 1e4).toFixed(lot >= 1e5 ? 0 : 1) + " 萬" : fmtInt(Math.round(lot))} 元，也可以只買幾股（零股）。` : "";
  const R = S.latest && S.latest.market && S.latest.market.risk;
  let be = "";
  if (r.be != null) {
    const hi = R && (R.level === "高" || R.level === "偏高");
    be = `<span class="note">${hi ? `目前大盤大跌風險「${R.level}」。` : ""}大盤一天跌 3% 時，這檔大約${r.be >= 0 ? `跌 ${(Math.max(0, r.be) * 3).toFixed(1)}%` : "反而會漲"}（依近 120 天和大盤的連動；${r.be >= 1.2 ? "比大盤更容易大起大落" : r.be <= 0.6 ? "比大盤穩" : "和大盤差不多"}）。</span>`;
  }
  return `<p class="ssum"><b>一句話（${HZ_NAME[i]}，約 ${HZ_SHORT[i]}）：</b>${rTag(a)} ${esc(msg)}${lotTxt ? `<span class="note">${lotTxt}</span>` : ""}${be}</p>`;
}
function recBanner(rec, h) {
  if (!rec) return "";
  if (rec.a === "觀望") return `<section class="card recbar hold"><div>${recPill("觀望", true)}</div><div><b>目前建議觀望</b><p class="note" style="margin:2px 0 0">${esc(rec.why || "目前沒有明顯的優勢")}。模型只在過去實測有效時才喊買或賣。</p></div><a class="more" href="#/picks">看今天的買賣建議</a></section>`;
  const why = ((h && h[rec.h] && (rec.a === "買進" ? h[rec.h].pos : h[rec.h].neg)) || []).slice(0, 3);
  return `<section class="card recbar ${rec.a === "買進" ? "buy" : "sell"}"><div>${recPill(rec.a, true)}</div>
    <div class="rb"><b>${esc(rec.htxt)}${rec.k >= 2 ? `・${rec.k} 個期間看法一致` : ""}</b>
      <div class="kv mini">${rec.pb != null ? `<div><span>${rec.a === "賣出" ? "跑輸大盤機率" : "跑贏大盤機率"}</span><b>${pctTxt(rec.a === "賣出" ? 1 - rec.pb : rec.pb)}</b></div>` : ""}<div><span>預期比大盤</span><b class="${cls(rec.ex)}">${rec.ex > 0 ? "+" : ""}${(rec.ex * 100).toFixed(1)}%</b></div><div><span>上漲機率</span><b>${rec.up != null ? (rec.up * 100).toFixed(0) + "%" : "—"}</b></div><div><span>停損參考</span><b>${fmtPx(rec.stop)}</b></div><div><span>目標參考</span><b>${fmtPx(rec.target)}</b></div></div>
      ${why.length ? `<p class="note" style="margin:6px 0 0">主要理由：${esc(why.join("；"))}</p>` : ""}</div>
    <a class="more" href="#/picks">看全部建議</a></section>`;
}

// ====================================================================== 說明
async function vHelp(tok, arg) {
  let st = S.status || {};
  try { st = await api("status", { fresh: true }); } catch { }
  if (tok !== routeToken) return;
  const lan = (st.lan || []).map((ip) => `http://${ip}:${st.port || 8787}`);
  const SITE = (window.LEARN || []).filter((c) => c.kind === "site");
  const KN = (window.LEARN || []).filter((c) => c.kind !== "site");
  view.innerHTML = `<h1>使用說明</h1>
  <p class="lead">這裡只說明<b>台股羅盤怎麼用</b>、各個數字怎麼看。<b>股票本身的知識</b>（大盤、融資、停損、手續費…）放在<a href="#/learn">投資小教室</a>，兩邊分開，不混在一起。</p>
  <section class="card section guide"><h2>新手 3 步驟</h2>
    <ol class="steps">
      <li><span><b>決定要放多久：</b>約一週看「短期」、約一個月看「中期」、約三個月看「長期」，在最上面切換。</span></li>
      <li><span><b>看評價：</b>首頁「今天的評價」列出看好與看淡的股票；點進股票，最上面有一句話告訴你該怎麼看。</span></li>
      <li><span><b>看準確度再決定：</b>每個評價旁都寫了「過去照做有幾成跑贏大盤」。不到一半就只是參考，不要重押；買賣前也要想好最多願意賠多少。</span></li>
    </ol></section>
  <section class="card section"><h2>評價的五種標示</h2>
    <ul class="facts gloss">
      <li><span>${rTag("B")} 過去照這個評價買，最近 60 天至少 55% 的時候跑贏大盤（60% 以上算合格）。</span></li>
      <li><span>${rTag("b")} 比大多數股票好，但準確度還沒到 55%，只是「比較好的一批」。</span></li>
      <li><span>${rTag("N")} 看不出明顯好壞；成交太少或被限制交易（處置股）的股票也一律中立。</span></li>
      <li><span>${rTag("s")}／${rTag("S")} 和上面相反：比較可能跑輸大盤。「建議賣」是手上有可考慮賣掉、沒有就別買；不是叫你放空。</span></li>
      <li><span><b>跑贏大盤機率：</b>這檔股票之後漲得比加權指數多（或跌得比它少）的機會。旁邊的「一般股票」是隨便挑一檔的機會，用來比較。</span></li>
      <li><span><b>預期比大盤：</b>條件相近的股票，之後比加權指數多賺（正數）或少賺（負數）多少，取中間值。</span></li>
      <li><span><b>停損參考／目標參考：</b>過去條件相近的股票，大約 2 成會跌破、2 成會漲過的價位。跌破停損參考時，代表和預期不同，可以考慮出場。</span></li>
    </ul></section>
  ${SITE.map((c) => `<section class="card section lchap" id="${c.id}"><div class="card-h"><h2>名詞說明：${esc(c.t)}</h2></div>${c.terms.map((t) => learnTerm(t)).join("")}</section>`).join("")}
  <a class="card checklink section" href="#/learn">${svgI("learn")}<span><b>想先弄懂股票本身？到投資小教室</b><span class="note">${KN.length} 課、${KN.reduce((n, c) => n + c.terms.length, 0)} 個名詞，只講股市知識，不講這個網站</span></span><span class="more">去看看</span></a>
  <div class="grid g2">
    <section class="card"><h2>分數怎麼看</h2>
      <p>每檔股票有三個分數，分別預測不同長度的未來：<b>短期＝1 週</b>（約 5 個交易日）、<b>中期＝1 個月</b>（約 20 個交易日）、<b>長期＝3 個月</b>（約 60 個交易日）。分數 0～100，50 分代表看不出方向。</p>
      <div class="bars" style="margin:10px 0">${[[85, "75 分以上：強烈看多"], [65, "60～75：偏多"], [50, "40～60：中立"], [33, "25～40：偏空"], [15, "25 分以下：強烈看空"]].map(([s, t]) => `<div class="b"><span>${pill(s)}</span><span>${t}</span><span></span></div>`).join("")}</div>
      <p>分數綜合約 50 項指標，分成五類：</p>
      <ul class="facts" style="margin:4px 0 10px">
        <li><span><b>股價走勢</b>：最近漲跌、有沒有站上平均價、量能變化。</span></li>
        <li><span><b>大戶動向</b>：外資、投信有沒有在買，散戶有沒有借錢追高。</span></li>
        <li><span><b>公司體質</b>：營收成長、賺錢能力、股價貴不貴。</span></li>
        <li><span><b>新聞消息</b>：最近的新聞和公司公告偏好消息還是壞消息。</span></li>
        <li><span><b>大盤與國外</b>：台股大盤氣氛，以及美股、台積電在美國的股價、匯率、美國利率。</span></li>
      </ul>
      <p><b>其他頁面：</b>「盤後報告」每天收盤後自動整理大盤、法人、類股、個股、消息和國際股市重點；「類股」把同產業的股票放在一起看趨勢、資金、新聞和國際連動；「國際股市」說明各國股市的走勢和對台股的影響。</p>
      <p><b>它會自己檢討：</b>每天收盤後，拿過去的分數和真正的漲跌對答案。最近常猜錯，就降低「可信度」、把分數調得保守；也會比較幾種計分做法，改用最準的那一種。結果都在「實測對答案」頁。</p>
    </section>
    ${st.static ? `<section class="card"><h2>雲端版（不用開電腦）</h2>
      <p>你現在看的是雲端版，資料每個交易日由雲端自動更新，電腦不用開。</p>
      <p>用手機瀏覽器打開這個網址，在選單點「加到主畫面」，就能像 App 一樣使用。這個網址不會被搜尋引擎收錄，請不要公開分享。</p>
      <h2 style="margin-top:18px">資料何時更新</h2>
      <p>每個交易日更新三次：下午 3 點 40 分（收盤價、法人買賣、新聞、盤後報告）、晚上 9 點 50 分（融資融券），以及隔天早上 7 點 35 分（美股收盤後，更新國際股市和對台股的影響估算）。更新完大約 10 分鐘內，網頁就會換成新資料。</p>
      <p class="note">雲端版的自選股存在這支手機（或這個瀏覽器）裡，和電腦版的自選不互通。</p>
    </section>` : `<section class="card"><h2>在手機上使用</h2>
      <p>電腦開著台股羅盤時，手機連上<b>同一個 Wi-Fi</b>，用瀏覽器開啟：</p>
      ${lan.length ? lan.map((u) => `<p class="num" style="font-size:22px;margin:4px 0"><b>${esc(u)}</b></p>`).join("") : '<p class="note">找不到這台電腦的區域網路位址。</p>'}
      <p>打開後在瀏覽器選單點「加到主畫面」，之後就能像 App 一樣從桌面開啟。第一次開啟時若 Windows 詢問是否允許網路存取，請按「允許」。</p>
      <h2 style="margin-top:18px">資料何時更新</h2>
      <p>台股羅盤開著的時候，平日下午 2 點到晚上 11 點每 20 分鐘自動檢查新資料。收盤行情約 2 點半後公布，法人約 4 點，融資融券約晚上 9 點。也可以按右上角的更新按鈕立即更新。</p>
      <p>如果有執行「設定每日自動更新」，就算沒開網頁，每個交易日晚上 9 點 40 分也會自動更新。</p>
    </section>`}
  </div>
  <section class="card section"><h2>權證怎麼挑</h2>
    <p>看漲買「認購」、看跌買「認售」。推薦度同時看兩件事：一是權證本身划不划算（價格貴不貴、買賣價差、剩幾天到期、每天耗損多少、槓桿大小），二是股票本身看漲還是看跌。表格每一欄旁邊的 <span class="help" style="cursor:default">?</span> 都有白話解釋。</p>
  </section>
  ${disclaimer}`;
  if (arg && TERM[arg]) { const el = $("#t-" + arg); if (el) { el.open = true; setTimeout(() => el.scrollIntoView({ block: "start" }), 30); } }
}

// ====================================================================== 第一次使用
const ROSE = `<svg class="rose" viewBox="0 0 200 200" aria-hidden="true">
  <defs><radialGradient id="rg" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="var(--brass)" stop-opacity=".25"/><stop offset="1" stop-color="var(--brass)" stop-opacity="0"/></radialGradient></defs>
  <circle cx="100" cy="100" r="96" fill="url(#rg)"/>
  <g class="spinner" fill="none" stroke="var(--brass)">
    <circle cx="100" cy="100" r="84" stroke-opacity=".5"/><circle cx="100" cy="100" r="76" stroke-opacity=".25" stroke-dasharray="2 5"/>
    ${Array.from({ length: 72 }, (_, i) => { const a = i * 5 * Math.PI / 180, r1 = i % 18 === 0 ? 70 : i % 6 === 0 ? 74 : 78; return `<line x1="${100 + r1 * Math.sin(a)}" y1="${100 - r1 * Math.cos(a)}" x2="${100 + 84 * Math.sin(a)}" y2="${100 - 84 * Math.cos(a)}" stroke-opacity="${i % 6 === 0 ? .9 : .4}"/>`; }).join("")}
  </g>
  <g fill="var(--brass)" opacity=".35">${[0, 90, 180, 270].map((d) => `<path d="M100 40 L108 100 L100 160 L92 100Z" transform="rotate(${d + 45} 100 100)"/>`).join("")}</g>
  <g fill="var(--ink)" font-family="var(--font)" font-weight="700" font-size="14" text-anchor="middle"><text x="100" y="30">北</text><text x="174" y="105">東</text><text x="100" y="182">南</text><text x="26" y="105">西</text></g>
  <g class="needle2"><path d="M100 36 L109 100 L100 108 L91 100Z" fill="var(--brass)"/><path d="M100 164 L109 100 L100 92 L91 100Z" fill="var(--muted)"/></g>
  <circle cx="100" cy="100" r="7" fill="var(--surface-solid)" stroke="var(--brass)" stroke-width="2"/></svg>`;
// 雲端網站（GitHub Pages）：由 build_site 在 index.html 標記；不靠 api/status 判斷，連線失敗時才不會誤顯示電腦版的訊息
const IS_STATIC = !!window.TWC_STATIC;
function renderOffline() {
  view.innerHTML = `<div class="card empty" style="max-width:560px;margin:36px auto">
    <h2>暫時讀不到今天的資料</h2>
    <p style="max-width:46ch;margin:0 auto">可能是手機網路不穩，或網站正在更新（每天下午與早上各更新幾次，每次約 1 分鐘）。網路恢復後會自動重新載入。</p>
    <button class="btn primary" id="retrybtn" style="margin-top:16px">${svgI("refresh")}重新載入</button></div>`;
  const b = $("#retrybtn");
  if (b) b.addEventListener("click", () => location.reload());
}
function renderOnboarding() {
  if (IS_STATIC) { renderOffline(); return; }
  const st = S.status || {};
  const pct = st.total ? Math.min(100, Math.round(st.done / st.total * 100)) : 0;
  const order = ["collect", "snapshot", "engine", "backfill"];
  const names = { collect: "下載最近 70 個交易日的股價、法人買賣、融資", snapshot: "下載公司營收獲利、權證、新聞與國外行情", engine: "分析：對答案、自我調整、算分數", backfill: "在背景補齊更早的歷史資料" };
  const cur = order.indexOf(st.phase);
  const running = st.running || st.state === "running";
  view.innerHTML = `<div class="card empty glow" style="max-width:660px;margin:36px auto"><span class="glow-ring"></span>
    ${ROSE}
    <h2>正在建立你的台股資料庫</h2>
    <p style="max-width:52ch;margin:0 auto">第一次使用要從證交所、櫃買中心、期交所下載近兩年的公開資料。官方網站會擋太快的連線，所以刻意放慢：約 15 分鐘後就能先看到分析結果，完整兩年資料約 1.5 小時補齊（在背景進行），之後每天只要幾分鐘。</p>
    ${running ? `<div class="progress" style="margin:22px 0 8px"><div style="width:${Math.max(3, pct)}%"></div></div>
      <p class="note num">${pct}%${st.msg ? "　" + esc(st.msg) : ""}</p>
      <ul class="steps">${order.map((k, i) => `<li class="${i < cur ? "done" : i === cur ? "now" : ""}"><i>${i < cur ? "✓" : i + 1}</i>${names[k]}</li>`).join("")}</ul>` :
      `<button class="btn primary" id="startbtn" style="margin-top:16px">${svgI("refresh")}開始下載資料</button>`}
    ${(st.errors || []).length ? `<p class="note" style="color:var(--up)">最近的問題：${esc(st.errors[st.errors.length - 1])}</p>` : ""}
    <p class="note" style="margin-top:18px">等待時可以先看<a href="#/help" style="color:var(--brass)">使用說明</a>。瀏覽器分頁可以關掉，但請保持黑色的台股羅盤視窗開著。</p></div>`;
  const b = $("#startbtn");
  if (b) b.addEventListener("click", startUpdate);
}

// ====================================================================== 更新狀態
async function startUpdate() {
  try { await fetch("api/update", { method: "POST" }); } catch { }
  pollStatus(true);
}
let pollT = null, lastGenerated = null;
async function pollStatus(force) {
  clearTimeout(pollT);
  try {
    const st = await api("status", { fresh: true });
    S.status = st;
    const running = st.running;
    const L = S.latest;
    const pct = st.total ? Math.min(100, Math.round(st.done / st.total * 100)) : 0;
    $("#datainfo").innerHTML = `${L ? `<span class="dtxt">資料日 <b class="num">${dayFull(L.day)}</b></span>` : ""}
      <button class="btn iconbtn" id="updbtn" title="${running ? "更新中 " + pct + "%：" + esc(st.msg || "") : "立即更新資料"}" aria-label="更新資料">${running ? `<span class="spin" style="display:inline-flex">${svgI("refresh")}</span>` : svgI("refresh")}</button>
      <button class="btn iconbtn" id="themebtn" title="切換深淺色" aria-label="切換深淺色">${svgI("sun")}</button>`;
    if (st.static) { $("#updbtn").remove(); } else $("#updbtn").onclick = () => { if (!running) startUpdate(); };
    $("#themebtn").onclick = toggleTheme;
    // 有新的分析結果就重新載入
    if (st.has_data && st.latest_mtime && st.latest_mtime !== S.latestMtime) {
      const first = S.latestMtime == null && L;
      S.latestMtime = st.latest_mtime;
      if (!first) {
        clearCache(); await loadLatest(true); renderTicker();
        if (!location.hash.startsWith("#/stock/") || !L) route();
      }
    }
    if (!S.latest && !location.hash.startsWith("#/help")) {
      const bar = $(".progress > div");
      if (bar && (st.running || st.state === "running")) {
        const pct = st.total ? Math.min(100, Math.round(st.done / st.total * 100)) : 0;
        bar.style.width = Math.max(3, pct) + "%";
        const n = bar.parentElement.nextElementSibling; if (n) n.textContent = pct + "%" + (st.msg ? "　" + st.msg : "");
        const order = ["collect", "snapshot", "engine", "backfill"], cur = order.indexOf(st.phase);
        $$(".steps li").forEach((li, i) => { li.className = i < cur ? "done" : i === cur ? "now" : ""; $("i", li).textContent = i < cur ? "✓" : i + 1; });
      } else renderOnboarding();
    }
    pollT = setTimeout(() => pollStatus("silent"), st.static ? 600000 : running ? 4000 : 60000);
  } catch (e) {
    $("#datainfo").innerHTML = IS_STATIC ? '<span class="small" style="color:var(--up)">網路連線不穩，稍後自動重試</span>'
      : '<span class="small" style="color:var(--up)">連不到台股羅盤程式，請確認黑色視窗還開著</span>';
    pollT = setTimeout(async () => {
      if (!S.latest) { await loadLatest(true); if (S.latest) { renderTicker(); route(); } }
      pollStatus("silent");
    }, 8000);
  }
}
function toggleTheme() {
  const cur = document.documentElement.dataset.theme || "dark";
  const nx = cur === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = nx; store.set("theme", nx);
}
{ const t = store.get("theme", null); if (t) document.documentElement.dataset.theme = t; }

// ====================================================================== 搜尋
const qi = $("#q"), sug = $("#suggest");
let sugSel = 0, sugList = [];
qi.addEventListener("input", () => {
  const q = qi.value.trim().toLowerCase();
  if (!q || !S.latest) { sug.classList.add("hide"); return; }
  const st = S.latest.stocks;
  sugList = st.filter((r) => r.c.toLowerCase().startsWith(q)).concat(st.filter((r) => !r.c.toLowerCase().startsWith(q) && r.n.toLowerCase().includes(q)))
    .slice(0, 8);
  sugSel = 0;
  sug.innerHTML = sugList.map((r, i) => `<a href="#/stock/${r.c}" class="${i === 0 ? "sel" : ""}" role="option"><span><b>${esc(r.n)}</b> <span class="muted num">${r.c}</span></span><span>${pill(r.s[S.hz])}</span></a>`).join("") || '<div style="padding:12px 14px" class="note">找不到符合的股票</div>';
  sug.classList.remove("hide");
});
qi.addEventListener("keydown", (e) => {
  if (sug.classList.contains("hide")) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault(); sugSel = (sugSel + (e.key === "ArrowDown" ? 1 : -1) + sugList.length) % sugList.length;
    $$("a", sug).forEach((a, i) => a.classList.toggle("sel", i === sugSel));
  } else if (e.key === "Enter" && sugList[sugSel]) {
    location.hash = "#/stock/" + sugList[sugSel].c; qi.value = ""; sug.classList.add("hide"); qi.blur();
  } else if (e.key === "Escape") sug.classList.add("hide");
});
sug.addEventListener("click", () => { qi.value = ""; sug.classList.add("hide"); });
document.addEventListener("click", (e) => { if (!e.target.closest("#search")) sug.classList.add("hide"); });

// ====================================================================== 啟動
function renderTicker() {
  const L = S.latest, el = $("#ticker");
  if (!el || !L) return;
  const items = [];
  const M = L.market;
  if (M && M.taiex) items.push({ n: "加權指數", px: fmtPx(M.taiex), chg: (M.taiex_chg >= 0 ? "▲" : "▼") + fmtPct(Math.abs(M.taiex_chg), 2, false), cls: cls(M.taiex_chg), href: "#/futures" });
  if (M && M.tx_close) items.push({ n: "台指期", px: fmtPx(M.tx_close), chg: M.basis != null ? (M.basis >= 0 ? "正價差" : "逆價差") : "", cls: cls(M.basis), href: "#/futures" });
  const big = L.stocks.filter((r) => r.val != null && r.px != null).sort((a, b) => b.val - a.val).slice(0, 24);
  for (const r of big) items.push({ n: esc(r.n), px: fmtPx(r.px), chg: (r.chg > 0 ? "▲" : r.chg < 0 ? "▼" : "") + fmtPct(Math.abs(r.chg), 2, false), cls: cls(r.chg), href: "#/stock/" + r.c });
  FX.ticker(el, items);
}

(async function init() {
  FX.init();
  renderSeg();
  try { S.status = await api("status", { fresh: true }); } catch { }
  await Promise.all([loadLatest(true), loadWatch()]);
  renderTicker();
  await route();
  pollStatus("silent");
  if ("serviceWorker" in navigator && (location.hostname === "localhost" || location.protocol === "https:")) {
    navigator.serviceWorker.register("sw.js").catch(() => { });
  }
})();

// ====================================================================== 模擬交易
const PTAG = { dt: "當沖", short: "短線（約 1 週）", mid: "波段（約 1 個月）", long: "長線（約 3 個月）", free: "自由操作" };
const pt = { code: "", side: "B", dt: false, tag: "short", tif: "ROD", kind: "LMT", qty: 1, price: "", trig: false, trigPx: "", trigDir: "le" };
let paperTimer = null, paperQ = null, paperV = null, paperResetArm = false, paperErr = "";
// 股票欄位可以輸入代號或名稱（例如 2603、長榮、2603 長榮）
function resolveCode(raw, strict) {
  if (!raw) return "";
  const m = raw.toUpperCase().match(/^([0-9][0-9A-Z]{3,5})/);
  if (m && S.byCode[m[1]]) return m[1];
  if (strict) return "";
  const st = (S.latest && S.latest.stocks) || [];
  const ex = st.find((r) => r.n === raw);
  if (ex) return ex.c;
  const cand = st.filter((r) => r.n && (r.n.startsWith(raw) || r.n.includes(raw))).sort((a, b) => (b.n.startsWith(raw) - a.n.startsWith(raw)) || ((b.val || 0) - (a.val || 0)));
  return cand.length ? cand[0].c : (m ? m[1] : "");
}
const ptick = (p) => p < 10 ? 0.01 : p < 50 ? 0.05 : p < 100 ? 0.1 : p < 500 ? 0.5 : p < 1000 ? 1 : 5;
const pround = (p) => { const t = ptick(p); return Math.round(Math.round(p / t) * t * 100) / 100; };
const money = (x) => x == null ? "—" : (x < 0 ? "−" : "") + Math.abs(Math.round(x)).toLocaleString("en-US");
const smoney = (x) => x == null ? "—" : `<span class="${cls(x)}">${x > 0 ? "+" : ""}${money(x)}</span>`;
async function papi(path, body) {
  const r = await fetch(path ? "api/paper/" + path : "api/paper", { method: body ? "POST" : "GET", cache: "no-store", headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({ error: "HTTP " + r.status }));
  if (!r.ok || j.error) throw new Error(j.error || "HTTP " + r.status);
  return j;
}
async function vPaper(tok, arg) {
  if (S.status && S.status.static) {
    view.innerHTML = `<h1 class="grad">模擬交易</h1>
      <section class="card empty"><h2>模擬交易要用電腦版</h2>
      <p>模擬交易要每 5 秒向證交所抓即時五檔和成交量，才能模擬「排隊、輪到才成交」。證交所的即時行情不允許網頁直接讀取，所以只能由電腦版（在你的電腦上執行的台股羅盤）去抓。</p>
      <p>在電腦開啟「啟動台股羅盤.bat」，就能使用；同一個 Wi-Fi 的手機也可以連到電腦版操作（網址在電腦版的「使用說明」）。</p>
      <a class="btn" href="#/help">看使用說明</a></section>`;
    return;
  }
  pt.plan = null;
  if (arg) {
    const [code, pl] = arg.split("/");
    pt.code = code; pt.price = "";
    if (pl && pl.startsWith("plan-")) {
      const hz = pl.slice(5), i = HZ.indexOf(hz);
      let tm = null;
      try { tm = ((await api("recs")).h[hz] || {}).timing; } catch { }
      const [en, ex] = (tm && tm.best || "close_open").split("_");
      Object.assign(pt, { side: "B", dt: false, tag: hz, kind: en === "close" ? "MOC" : "MOO", tif: "ROD", plan: { h: [5, 20, 60][i], hz, exit: ex } });
    }
  }
  view.innerHTML = `<h1 class="grad">模擬交易</h1>
  <p class="lead">用證交所的<b>即時五檔與成交量</b>模擬真實下單：送出後不是馬上成交，而是依你下單當下的排隊位置，等前面的單被成交掉、輪到你才成交。可以做現股（短線、波段、長線）和當沖，賣出時依手續費、證交稅結算真正的損益。不會動到真的錢。</p>
  <section class="card section" id="pacct"><p class="note">讀取帳戶中…</p></section>
  <div class="grid g2 section">
    <section class="card" id="pticket"></section>
    <section class="card" id="pbook"><p class="note">輸入股票代號，就會顯示即時五檔。</p></section>
  </div>
  <section class="card flush section" id="porders"></section>
  <section class="card flush section" id="ppos"></section>
  <section class="card flush section" id="pclosed"></section>
  <details class="card more-info section"><summary>怎麼模擬排隊與成交</summary>
    <ul class="plain">
      <li><b>直接成交：</b>買價 ≥ 最佳賣價（或賣價 ≤ 最佳買價）時，依畫面上的五檔掛單由好到差成交，數量最多就是畫面上的掛單量。</li>
      <li><b>排隊：</b>沒成交的部分在你的價位排隊。價位已經有人掛單，就排在所有人後面（前面的張數＝當下的掛單量）；比最佳價還好，你就是第一個；比五檔還差，看不到前面有多少，只能等價格到。</li>
      <li><b>往前移：</b>之後每 5 秒，依你這個價位的成交量與掛單量變化估計前面被成交掉多少（掛單減少但不是成交的部分，當作有人取消，依比例算）；前面清空以後再成交的量才是你的。成交價穿過你的價位，代表你的價位已經被吃光，全部成交。</li>
      <li><b>開盤、收盤：</b>9:00 前下的單參加開盤集合競價，13:25～13:30 參加收盤集合競價：價格比成交價好就全部成交，剛好一樣就排隊。</li>
      <li><b>當沖：</b>勾「當沖」可以先買後賣或先賣後買，證交稅 0.15%。先買沒賣掉的收盤後轉成現股；先賣沒買回的，以收盤價強制回補。</li>
      <li><b>結算：</b>手續費 0.1425% × 折扣（每筆最低 20 元）；賣出證交稅 0.3%（ETF 0.1%、當沖 0.15%）。賣出時才結算已實現損益；未實現損益已先扣掉「現在賣掉」要付的手續費和稅。款項以成交當下扣款、入帳簡化（實際是 T+2 交割）。</li>
      <li><b>限制：</b>看不到每一筆委託，排隊位置是依公開五檔與成交量估計；零股、融資融券還沒有模擬。電腦版開著、而且是交易時間，才會撮合。</li>
    </ul></details>`;
  renderTicket();
  await paperRefresh(tok);
  clearInterval(paperTimer);
  paperTimer = setInterval(() => { if (!location.hash.startsWith("#/paper")) { clearInterval(paperTimer); return; } if (!document.hidden) paperRefresh(); }, 3000);
}
async function paperRefresh(tok) {
  try {
    const [v, q] = await Promise.all([papi(""), pt.code ? papi("quote/" + pt.code).catch((e) => ({ q: null, err: e.message })) : Promise.resolve(null)]);
    if (pt.code && q) paperErr = q.q ? "" : `抓不到 ${pt.code} 的即時報價${q.err ? "：" + q.err : "（請稍候再試）"}`;
    if (tok != null && tok !== routeToken) return;
    if (!location.hash.startsWith("#/paper")) return;
    paperV = v; paperQ = q && q.q;
    if (paperQ && !pt.price && pt.kind === "LMT") { const p0 = paperQ.last || (paperQ.bids[0] || [])[0]; if (p0) { pt.price = p0; const ip = $("#pprice"); if (ip) ip.value = p0; } }
    renderAcct(v); renderBook(); renderOrders(v); renderPos(v); renderClosed(v); updEstimate();
  } catch (e) {
    const a = $("#pacct"); if (a) a.innerHTML = `<p class="note">讀取模擬帳戶失敗：${esc(e.message)}。請確認電腦版已更新並重新開啟。</p>`;
  }
}
function renderAcct(v) {
  const hist = v.hist || [];
  const spark = hist.length >= 2 ? (() => { const xs = hist.map((h) => h.eq), mn = Math.min(...xs, v.init), mx = Math.max(...xs, v.init), W = 260, H = 46;
    const pts = xs.map((x, i) => `${(i / (xs.length - 1) * W).toFixed(1)},${(H - (x - mn) / (mx - mn || 1) * H).toFixed(1)}`).join(" ");
    return `<svg viewBox="0 0 ${W} ${H}" class="pspark"><polyline points="${pts}" fill="none" stroke="var(--brass)" stroke-width="2"/></svg>`; })() : "";
  const f = v.feed || {};
  $("#pacct").innerHTML = `<div class="card-h"><h2>我的模擬帳戶</h2><span class="note">${f.err ? `<span class="down">即時行情連線失敗：${esc(f.err)}</span>` : f.last_ok ? `即時行情 ${esc(f.last_ok)} 抓取${f.src ? `（${esc(f.src)}）` : ""}` : "等待即時行情"}</span></div>
    <div class="kv pkv">
      <div><span>總資產</span><b>${money(v.equity)}</b><span class="note">${smoney(v.equity - v.init)}（${v.ret >= 0 ? "+" : ""}${(v.ret * 100).toFixed(2)}%）</span></div>
      <div><span>現金</span><b>${money(v.cash)}</b><span class="note">可用 ${money(v.avail)}</span></div>
      <div><span>股票市值</span><b>${money(v.mv)}</b><span class="note">未實現 ${smoney(v.unreal)}</span></div>
      <div><span>已實現損益</span><b>${smoney(v.realized)}</b><span class="note">今天 ${smoney(v.today_realized)}</span></div>
      <div><span>已付手續費／稅</span><b>${money(v.fees + v.taxes)}</b><span class="note">手續費 ${money(v.fees)}・稅 ${money(v.taxes)}</span></div>
    </div>
    ${Object.keys(v.by_tag || {}).length ? `<p class="note" style="margin:10px 0 0">已結算：${Object.entries(v.by_tag).map(([k, b]) => `${PTAG[k] || k} ${b.n} 筆、賺錢 ${Math.round(b.win / b.n * 100)}%、合計 ${smoney(b.pnl)}`).join("；")}</p>` : ""}
    ${spark ? `<div style="margin-top:8px">${spark}<span class="note">每天收盤的總資產</span></div>` : ""}
    <p class="note" style="margin:10px 0 0">起始資金 ${money(v.init)}・手續費 ${Math.round(v.disc * 10 * 10) / 10} 折・建立於 ${esc(v.created || "")}　
      <button class="btn sm" id="preset">${paperResetArm ? "確定要全部清空重來？再按一次" : "重設帳戶"}</button>
      ${paperResetArm ? `<label class="chk">起始資金 <input id="pinit" type="number" value="${v.init}" step="100000" min="100000" style="width:120px"></label> <label class="chk">折扣 <input id="pdisc" type="number" value="${v.disc}" step="0.05" min="0.1" max="1" style="width:70px"></label> <button class="btn sm" id="pcancelreset">先不要</button>` : ""}</p>`;
  $("#preset").onclick = async () => {
    if (!paperResetArm) { paperResetArm = true; return renderAcct(v); }
    try { await papi("reset", { cash: +($("#pinit") || {}).value || 1000000, disc: +($("#pdisc") || {}).value || 0.6 }); } catch (e) { alertBox(e.message); }
    paperResetArm = false; paperRefresh();
  };
  const cr = $("#pcancelreset"); if (cr) cr.onclick = () => { paperResetArm = false; renderAcct(v); };
}
function alertBox(msg, ok) {
  const b = $("#pmsg"); if (b) { b.className = "pmsg " + (ok ? "ok" : "bad"); b.textContent = msg; }
}
function renderTicket() {
  const opts = (S.latest && S.latest.stocks || []).filter((r) => r.val >= 0.05).map((r) => `<option value="${r.c} ${esc(r.n)}"></option>`).join("");
  $("#pticket").innerHTML = `<div class="card-h"><h2>下單</h2></div>
    <div class="pform">
      <label>股票<input id="pcode" list="pcodes" value="${esc(pt.code)}${pt.code && S.byCode[pt.code] ? " " + esc(S.byCode[pt.code].n) : ""}" placeholder="代號或名稱，例如 2603 或 長榮" autocomplete="off"><datalist id="pcodes">${opts}</datalist></label>
      <div class="seg fill" id="pside"><button data-v="B" class="buy">買進</button><button data-v="S" class="sell">賣出</button></div>
      <div class="prow">
        <label class="chk"><input type="checkbox" id="pdt"${pt.dt ? " checked" : ""}> 當沖（可先賣後買）</label>
        <label>策略<select id="ptag">${Object.entries(PTAG).map(([k, t]) => `<option value="${k}"${pt.tag === k ? " selected" : ""}>${t}</option>`).join("")}</select></label>
      </div>
      <div class="prow">
        <label>價格<span class="pstep"><button type="button" id="pminus">−</button><input id="pprice" type="number" step="0.01" value="${esc(pt.price)}"${pt.kind !== "LMT" ? " disabled" : ""}><button type="button" id="pplus">＋</button></span></label>
        <label>張數<input id="pqty" type="number" min="1" max="499" value="${pt.qty}" style="width:80px"></label>
      </div>
      <div class="pquick"><button type="button" data-q="bid">買一價</button><button type="button" data-q="ask">賣一價</button><button type="button" data-q="last">成交價</button><button type="button" data-q="mkt" class="${pt.kind === "MKT" ? "on" : ""}">市價</button><button type="button" data-q="moo" class="${pt.kind === "MOO" ? "on" : ""}">開盤價</button><button type="button" data-q="moc" class="${pt.kind === "MOC" ? "on" : ""}">收盤價</button></div>
      ${pt.plan ? `<div class="pplan"><b>依時機計畫：</b>${pt.kind === "MOC" ? "收盤集合競價（13:30）以收盤價買進" : "開盤集合競價以開盤價買進"}，買到後第 ${pt.plan.h} 個交易日${pt.plan.exit === "open" ? "開盤" : "收盤"}自動賣出（${PTAG[pt.plan.hz] || ""}）。<button type="button" class="btn sm" id="pnoplan">不用計畫</button></div>` : ""}
      <div class="prow">
        <label>條件<select id="ptif"${pt.kind !== "LMT" ? " disabled" : ""}><option value="ROD">ROD 當日有效</option><option value="IOC">IOC 立即成交否則取消</option><option value="FOK">FOK 全部成交否則取消</option></select></label>
        <label class="chk"><input type="checkbox" id="ptrig"${pt.trig ? " checked" : ""}> 觸價單</label>
      </div>
      <div class="prow" id="ptrigrow"${pt.trig ? "" : " hidden"}>
        <label>當成交價<select id="ptdir"><option value="le">跌到（含）以下</option><option value="ge">漲到（含）以上</option></select></label>
        <label>觸發價<input id="ptpx" type="number" step="0.01" value="${esc(pt.trigPx)}" style="width:110px"></label>
      </div>
      ${S.latest && S.latest.market && S.latest.market.crash && S.latest.market.crash.active ? `<p class="note pwarn">大盤剛急跌：接下來幾天上下震盪通常特別大，單筆金額縮小、停損放寬。<a href="#/">看「大跌之後」</a></p>` : ""}
      <p class="note" id="pest"></p>
      <button class="btn primary" id="psubmit">送出委託</button>
      <p class="pmsg" id="pmsg"></p>
    </div>`;
  $("#ptif").value = pt.tif; $("#ptdir").value = pt.trigDir;
  const sideDraw = () => { $$("#pside button").forEach((b) => b.classList.toggle("on", b.dataset.v === pt.side)); $("#psubmit").textContent = (pt.side === "B" ? "送出買進" : "送出賣出") + "委託"; $("#psubmit").className = "btn primary " + (pt.side === "B" ? "bbuy" : "bsell"); updEstimate(); };
  sideDraw();
  $("#pside").onclick = (e) => { const b = e.target.closest("[data-v]"); if (b) { pt.side = b.dataset.v; sideDraw(); } };
  const setCode = async () => { const raw = $("#pcode").value.trim(); const c = resolveCode(raw); if (!c) { pt.code = ""; paperErr = raw ? `找不到「${raw}」，請輸入股票代號或從清單中選` : ""; renderBook(); return; } const disp = c + (S.byCode[c] ? " " + S.byCode[c].n : ""); if (raw !== disp) $("#pcode").value = disp; if (c === pt.code) return; paperErr = ""; pt.code = c; pt.price = ""; $("#pprice").value = ""; paperQ = null; renderBook(); if (c) { try { const r = await papi("quote/" + c); paperQ = r.q; if (!paperQ) paperErr = `抓不到 ${c} 的即時報價${r.err ? "：" + r.err : ""}`; } catch (e) { paperErr = `抓不到 ${c} 的即時報價：${e.message}`; } renderBook(); if (paperQ && !pt.price) { const p0 = paperQ.last || (paperQ.bids[0] || [])[0]; if (p0) { pt.price = p0; $("#pprice").value = p0; } } updEstimate(); } };
  $("#pcode").addEventListener("change", setCode);
  $("#pcode").addEventListener("input", () => { const raw = $("#pcode").value.trim(); const c = resolveCode(raw, true); if (c) setCode(); });
  $("#pcode").addEventListener("keydown", (e) => { if (e.key === "Enter") setCode(); });
  $("#pdt").onchange = () => { pt.dt = $("#pdt").checked; if (pt.dt) { pt.tag = "dt"; $("#ptag").value = "dt"; } updEstimate(); };
  $("#ptag").onchange = () => { pt.tag = $("#ptag").value; };
  $("#pprice").oninput = () => { pt.price = $("#pprice").value; updEstimate(); };
  $("#pqty").oninput = () => { pt.qty = Math.max(1, Math.round(+$("#pqty").value || 1)); updEstimate(); };
  $("#ptif").onchange = () => { pt.tif = $("#ptif").value; };
  $("#ptrig").onchange = () => { pt.trig = $("#ptrig").checked; $("#ptrigrow").hidden = !pt.trig; };
  $("#ptdir").onchange = () => { pt.trigDir = $("#ptdir").value; };
  $("#ptpx").oninput = () => { pt.trigPx = $("#ptpx").value; };
  const stepP = (d) => { let p = +$("#pprice").value || (paperQ && paperQ.last) || 0; if (!p) return; p = pround(p + d * ptick(d > 0 ? p : p - 1e-9)); pt.price = p; $("#pprice").value = p; updEstimate(); };
  $("#pminus").onclick = () => stepP(-1); $("#pplus").onclick = () => stepP(1);
  $$(".pquick button").forEach((b) => b.onclick = () => {
    const q = paperQ; const k = b.dataset.q;
    if (k === "mkt" || k === "moo" || k === "moc") { const K = k.toUpperCase(); pt.kind = pt.kind === K ? "LMT" : K; renderTicket(); return; }
    pt.kind = "LMT";
    const v = !q ? null : k === "bid" ? (q.bids[0] || [])[0] : k === "ask" ? (q.asks[0] || [])[0] : q.last;
    if (v) { pt.price = v; } renderTicket();
  });
  $("#psubmit").onclick = async () => {
    const body = { code: pt.code, side: pt.side, qty: pt.qty, price: +pt.price || (paperQ && paperQ.last) || (S.byCode[pt.code] || {}).px, kind: pt.kind, tif: pt.kind === "MKT" ? "IOC" : pt.tif, dt: pt.dt, tag: pt.tag, name: (S.byCode[pt.code] || {}).n };
    if (pt.plan && pt.side === "B") body.plan = pt.plan;
    if (pt.trig) body.trigger = { px: +pt.trigPx, dir: pt.trigDir };
    $("#psubmit").disabled = true;
    try {
      const r = await papi("order", body);
      const o = r.order;
      alertBox(`委託 #${o.id} 已送出：${orderStatus(o)}`, true);
      paperRefresh();
    } catch (e) { alertBox(e.message); }
    $("#psubmit").disabled = false;
  };
  const np = $("#pnoplan"); if (np) np.onclick = () => { pt.plan = null; pt.kind = "LMT"; renderTicket(); };
  updEstimate();
}
function updEstimate() {
  const el = $("#pest"); if (!el) return;
  const p = pt.kind === "MKT" ? (paperQ ? (pt.side === "B" ? (paperQ.asks[0] || [])[0] : (paperQ.bids[0] || [])[0]) : null) : pt.kind === "LMT" ? +pt.price : (paperQ && paperQ.last) || (S.byCode[pt.code] || {}).px;
  if (!pt.code || !p) { el.textContent = ""; return; }
  const disc = (paperV && paperV.disc) || 0.6, amt = p * pt.qty * 1000, fee = Math.max(20, Math.floor(amt * 0.001425 * disc));
  const ps = ((paperV && paperV.pos) || []).find((x) => x.code === pt.code);
  const today = paperV && paperV.feed ? paperV.feed.now.slice(0, 10).replace(/-/g, "") : "";
  const dtTax = pt.dt || (ps && ps.open === today);
  const tax = pt.side === "S" ? Math.floor(amt * (dtTax ? 0.0015 : pt.code.startsWith("00") ? 0.001 : 0.003)) : 0;
  const nm = (S.byCode[pt.code] || {}).n || (paperQ && paperQ.n) || "";
  el.innerHTML = `${esc(nm)} ${pt.qty} 張 × ${fmtPx(p)} ＝ ${money(amt)} 元；手續費約 ${money(fee)}${tax ? `、證交稅約 ${money(tax)}` : ""}，${pt.side === "B" ? `約需 ${money(amt + fee)} 元` : `約可拿回 ${money(amt - fee - tax)} 元`}${pt.kind === "MKT" ? "（市價：用漲跌停價當上限，立即成交否則取消）" : pt.kind === "MOC" ? "（收盤價：參加 13:25～13:30 收盤集合競價，以收盤價成交；金額以目前價格估計）" : pt.kind === "MOO" ? "（開盤價：參加下一次 9:00 開盤集合競價，以開盤價成交；金額以目前價格估計）" : ""}`;
}
function renderBook() {
  const el = $("#pbook"); if (!el) return;
  const q = paperQ;
  if (!pt.code && !paperErr) { el.innerHTML = '<p class="note">輸入股票代號或名稱，就會顯示即時五檔。</p>'; return; }
  if (paperErr) { el.innerHTML = `<p class="note down">${esc(paperErr)}</p>`; return; }
  if (!q) { el.innerHTML = `<p class="note">正在讀取 ${esc(pt.code)} ${esc((S.byCode[pt.code] || {}).n || "")} 的即時五檔…（非交易時間會顯示最後一筆）</p>`; return; }
  const mine = ((paperV && paperV.orders) || []).filter((o) => o.code === pt.code);
  const mark = (p, side) => { const m = mine.filter((o) => Math.abs(o.price - p) < 1e-6 && o.side === side); return m.length ? `<span class="pmine">我 ${m.reduce((a, o) => a + o.qty - o.filled, 0)} 張${m[0].ahead != null ? `・前面約 ${Math.ceil(m[0].ahead)}` : ""}</span>` : ""; };
  const asks = [...q.asks].reverse(), bids = q.bids;
  const mx = Math.max(1, ...q.asks.map((x) => x[1]), ...q.bids.map((x) => x[1]));
  const chg = q.last && q.ref ? q.last / q.ref - 1 : null;
  const live = q.d === (paperV && paperV.feed ? paperV.feed.now.slice(0, 10).replace(/-/g, "") : "");
  el.innerHTML = `<div class="card-h"><h2>${esc(q.n || pt.code)} <span class="muted num">${esc(pt.code)}</span></h2><span class="note">${live ? "" : "非今天的資料・"}成交時間 ${esc(q.t || "")}${q.vin != null ? `・內盤 ${money(q.vin)}／外盤 ${money(q.vout)} 張` : ""}</span></div>
    <div class="pquote"><b class="num">${fmtPx(q.last)}</b> ${chg != null ? chgHtml(chg) : ""}<span class="note">開 ${fmtPx(q.o)}・高 ${fmtPx(q.h)}・低 ${fmtPx(q.l)}・量 ${money(q.vol)} 張・漲停 ${fmtPx(q.up)}・跌停 ${fmtPx(q.dn)}</span></div>
    <table class="pbook"><tbody>
      ${asks.map(([p, s]) => `<tr class="ask" data-p="${p}"><td>賣</td><td class="num">${fmtPx(p)}</td><td><div class="pbar ask" style="width:${s / mx * 100}%"></div><span class="num">${s}</span></td><td>${mark(p, "S")}</td></tr>`).join("")}
      ${bids.map(([p, s]) => `<tr class="bid" data-p="${p}"><td>買</td><td class="num">${fmtPx(p)}</td><td><div class="pbar bid" style="width:${s / mx * 100}%"></div><span class="num">${s}</span></td><td>${mark(p, "B")}</td></tr>`).join("")}
    </tbody></table><p class="note" style="margin:6px 0 0">點價格可以帶入下單價。數量單位：張。</p>`;
  $$(".pbook tr").forEach((tr) => tr.onclick = () => { pt.kind = "LMT"; pt.price = +tr.dataset.p; renderTicket(); });
}
function orderStatus(o) {
  const tr = o.trigger;
  switch (o.status) {
    case "waiting": return `等觸價（成交價${tr.dir === "le" ? "跌到" : "漲到"} ${fmtPx(tr.px)}）`;
    case "pending": return o.kind === "MOC" ? "等收盤集合競價（13:30 以收盤價成交）" : o.kind === "MOO" ? "等開盤集合競價（9:00 以開盤價成交）" : "等撮合（開盤前或收盤集合競價的單，會在開盤／收盤時撮合）";
    case "queue": return o.ahead == null ? "排隊中：價位在五檔以外，等價格到" : `排隊中：前面約 ${Math.ceil(o.ahead)} 張`;
    case "partial": return `部分成交 ${o.filled} 張${o.ahead != null ? `，剩下的前面約 ${Math.ceil(o.ahead)} 張` : ""}`;
    case "filled": return `全部成交，均價 ${fmtPx(o.avg)}`;
    case "cancelled": return "已取消";
    case "partial_cancelled": return `成交 ${o.filled} 張，其餘取消`;
    case "expired": return "收盤未成交，已失效";
    case "partial_expired": return `成交 ${o.filled} 張，其餘收盤失效`;
  }
  return o.status;
}
function renderOrders(v) {
  const row = (o, act) => `<tr><td>#${o.id}<br><span class="muted small">${esc(o.at.slice(5, 16))}</span></td><td><b>${esc(o.name)}</b><br><span class="muted small">${o.code}</span></td>
    <td><span class="${o.side === "B" ? "up" : "down"}">${o.side === "B" ? "買" : "賣"}${o.dt ? "（當沖）" : ""}</span><br><span class="muted small">${PTAG[o.tag] || ""}</span></td>
    <td>${o.kind === "MKT" ? "市價" : o.kind === "MOC" ? "收盤價" : o.kind === "MOO" ? "開盤價" : fmtPx(o.price)}<br><span class="muted small">${o.kind === "MOC" || o.kind === "MOO" ? "集合競價" : o.tif}${o.plan ? "・依計畫" : ""}</span></td><td>${o.filled}／${o.qty} 張${o.avg ? `<br><span class="muted small">均價 ${fmtPx(o.avg)}</span>` : ""}</td>
    <td class="txt">${esc(orderStatus(o))}${o.note && !["filled"].includes(o.status) ? `<br><span class="muted small">${esc(o.note)}</span>` : ""}</td>
    <td>${act ? `<button class="btn sm" data-cancel="${o.id}">取消</button>` : ""}</td></tr>`;
  const head = `<thead><tr><th>委託</th><th>股票</th><th>買賣</th><th>價格</th><th>成交／委託</th><th style="text-align:left">狀態</th><th></th></tr></thead>`;
  $("#porders").innerHTML = `<div class="card-h" style="padding:16px 22px 4px"><h2>委託中（${v.orders.length}）</h2></div>
    ${v.orders.length ? `<div class="tbl-wrap"><table class="tbl">${head}<tbody>${v.orders.map((o) => row(o, true)).join("")}</tbody></table></div>` : '<p class="note" style="padding:0 22px 16px">目前沒有委託中的單。</p>'}
    ${v.done.length ? `<details class="more-info" style="margin:0 6px 6px"><summary>最近已完成的委託（${v.done.length}）</summary><div class="tbl-wrap"><table class="tbl">${head}<tbody>${v.done.slice(0, 40).map((o) => row(o, false)).join("")}</tbody></table></div></details>` : ""}`;
  $$("[data-cancel]").forEach((b) => b.onclick = async () => { try { await papi("cancel", { id: +b.dataset.cancel }); alertBox("已取消委託 #" + b.dataset.cancel, true); } catch (e) { alertBox(e.message); } paperRefresh(); });
}
function renderPos(v) {
  $("#ppos").innerHTML = `<div class="card-h" style="padding:16px 22px 4px"><h2>庫存（${v.pos.length}）</h2>${help("paperpos")}</div>
    ${v.pos.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>股票</th><th>張數</th><th>均價</th><th>現價</th><th>市值</th><th>未實現損益</th><th>策略</th><th>停損／停利</th><th></th></tr></thead><tbody>
    ${v.pos.map((p) => `<tr><td><b>${esc(p.name)}</b><br><span class="muted small">${p.code}・${p.open ? p.open.slice(4, 6) + "/" + p.open.slice(6) + " 買進" : ""}${p.dt ? "・當沖" : ""}${p.plan_exit ? `・計畫 ${+p.plan_exit.day.slice(4, 6)}/${+p.plan_exit.day.slice(6)} 開盤賣` : ""}</span></td>
      <td>${p.lots}</td><td>${fmtPx(p.avg)}</td><td>${fmtPx(p.px)}</td><td>${money(p.val)}</td>
      <td>${smoney(p.unreal)}<br><span class="muted small">${p.ret != null ? (p.ret >= 0 ? "+" : "") + (p.ret * 100).toFixed(2) + "%" : ""}</span></td>
      <td>${PTAG[p.tag] || ""}</td>
      <td class="txt">${p.lots > 0 ? `<span class="pexit"><input type="number" step="0.01" placeholder="停損" value="${p.stop || ""}" data-stop="${p.code}"><input type="number" step="0.01" placeholder="停利" value="${p.target || ""}" data-target="${p.code}"><button class="btn sm" data-exit="${p.code}">設定</button></span>` : "—"}</td>
      <td><button class="btn sm" data-close="${p.code}" data-lots="${Math.abs(p.lots)}" data-short="${p.lots < 0 ? 1 : 0}">${p.lots < 0 ? "買回" : "賣出"}</button></td></tr>`).join("")}
    </tbody></table></div>` : '<p class="note" style="padding:0 22px 16px">目前沒有庫存。</p>'}`;
  $$("[data-close]").forEach((b) => b.onclick = () => { pt.code = b.dataset.close; pt.side = b.dataset.short === "1" ? "B" : "S"; pt.qty = +b.dataset.lots; pt.dt = b.dataset.short === "1"; pt.kind = "LMT"; const q = paperV.quotes[pt.code]; pt.price = q ? (pt.side === "S" ? (q.bids[0] || [])[0] : (q.asks[0] || [])[0]) || q.last : ""; renderTicket(); paperRefresh(); $("#pticket").scrollIntoView({ behavior: "smooth" }); });
  $$("[data-exit]").forEach((b) => b.onclick = async () => { const c = b.dataset.exit; try { await papi("exit", { code: c, stop: $(`[data-stop="${c}"]`).value || null, target: $(`[data-target="${c}"]`).value || null }); alertBox("已設定 " + c + " 的停損／停利：成交價碰到就以買一價賣出", true); } catch (e) { alertBox(e.message); } paperRefresh(); });
}
function renderClosed(v) {
  $("#pclosed").innerHTML = `<div class="card-h" style="padding:16px 22px 4px"><h2>已實現損益（賣出結算）</h2></div>
    ${v.closed.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>時間</th><th>股票</th><th>類型</th><th>張數</th><th>買進均價</th><th>賣出價</th><th>手續費＋稅</th><th>損益</th><th>報酬</th><th>持有</th><th>策略</th></tr></thead><tbody>
    ${v.closed.slice(0, 60).map((c) => `<tr><td>${esc(c.at.slice(5, 16))}</td><td><b>${esc(c.name)}</b><br><span class="muted small">${c.code}</span></td><td>${esc(c.kind)}</td><td>${c.lots}</td>
      <td>${c.kind === "當沖回補" ? `賣 ${fmtPx(c.cost)}` : fmtPx(c.cost)}</td><td>${c.kind === "當沖回補" ? `買回 ${fmtPx(c.px)}` : fmtPx(c.px)}</td><td>${money(c.fee + c.tax)}<br><span class="muted small">稅 ${money(c.tax)}</span></td>
      <td>${smoney(c.pnl)}</td><td>${c.ret != null ? `<span class="${cls(c.ret)}">${(c.ret * 100).toFixed(2)}%</span>` : ""}</td><td>${c.days} 天</td><td>${PTAG[c.tag] || ""}</td></tr>`).join("")}
    </tbody></table></div>` : '<p class="note" style="padding:0 22px 16px">還沒有賣出結算的交易。</p>'}`;
}

// ====================================================================== 機器人模擬下單（雲端版、電腦版都可看）
let rbAcct = store.get("rbAcct", "dt"), rbAll = false;
const RB_NAME = { dt: "當沖帳戶", st: "短線帳戶" };
function rbChart(box, eq) {
  if (!box) return;
  if (!eq || eq.length < 2) { box.innerHTML = '<p class="note">從第一個交易日收盤後開始畫：這裡會有每天收盤的總資產，和同期間加權指數的漲跌比較。</p>'; return; }
  const t0 = eq.find((x) => x[2]) || eq[0];
  const a = eq.map((x) => x[1] / eq[0][1] - 1), b = eq.map((x) => x[2] && t0[2] ? x[2] / t0[2] - 1 : null);
  const W = Math.max(240, box.clientWidth), H = 150, PR = 44, PB = 18, pw = W - PR;
  const vals = a.concat(b.filter((v) => v != null)), lo = Math.min(0, ...vals), hi = Math.max(0, ...vals) || 0.01;
  const x = (i) => i / (eq.length - 1) * pw, y = (v) => 6 + (hi - v) / (hi - lo || 1) * (H - PB - 6);
  const line = (arr, col, dash) => `<polyline fill="none" stroke="${col}" stroke-width="2" ${dash ? 'stroke-dasharray="4 3"' : ""} points="${arr.map((v, i) => v == null ? "" : `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}"/>`;
  const pc = (v) => (v > 0 ? "+" : "") + (v * 100).toFixed(1) + "%";
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="總資產走勢"><g class="axis grid"><line x1="0" x2="${pw}" y1="${y(0)}" y2="${y(0)}"/>
    <text x="${W - 2}" y="${y(hi) + 8}" text-anchor="end">${pc(hi)}</text><text x="${W - 2}" y="${y(lo)}" text-anchor="end">${pc(lo)}</text>
    <text x="0" y="${H - 3}">${dayStr(eq[0][0])}</text><text x="${pw}" y="${H - 3}" text-anchor="end">${dayStr(eq[eq.length - 1][0])}</text></g>
    ${line(b, "var(--muted)", true)}${line(a, "var(--brass)")}</svg>
    <p class="note" style="margin:4px 0 0"><span style="color:var(--brass)">━</span> 這個帳戶　<span style="color:var(--muted)">┅</span> 加權指數（同期間）</p>`;
}
async function vRobot(tok) {
  const R = await api("robot", { fresh: true }).catch(() => null);
  if (tok !== routeToken) return;
  if (!R) { view.innerHTML = `<h1 class="grad">機器人模擬下單</h1><div class="card empty"><h2>準備中</h2><p>下次收盤後資料更新時，兩個模擬帳戶就會開戶並送出第一批委託。</p></div>`; return; }
  const pc = (x, d = 2) => x == null ? "—" : `<span class="${cls(x)}">${x > 0 ? "+" : ""}${(x * 100).toFixed(d)}%</span>`;
  const dt = (s) => s ? esc(s.slice(5).replace("-", "/")) : "—";
  const tm = R.st_timing ? R.st_timing.split("_") : ["open", "close"];
  const KT = { open: "開盤價", close: "收盤價" };
  view.innerHTML = `<h1 class="grad">機器人模擬下單</h1>
  <p class="lead">兩個各 <b>100 萬元</b>的模擬帳戶，完全照程式的評分<b>自動</b>挑股票、決定時機、下單，不動到真的錢。<b>目標是投資報酬率最高</b>：規則會持續優化，但改之前都要先回測證明扣掉成本後更賺、風險沒有明顯變大才上線；帳戶不重設。從 ${dayFull(R.start)} 開始，每個交易日收盤後結算一次；盤中可在下方「今天盤中」看即時試算的買賣情況。</p>
  <div class="section filters"><div class="seg" id="rbtab"><button data-a="dt">當沖帳戶</button><button data-a="st">短線帳戶</button></div></div>
  <div id="rbbody"></div>
  <details class="card more-info section"><summary>機器人怎麼下單</summary>
    <ul>
      ${(R.changes || []).length ? `<li><b>改版紀錄：</b>${R.changes.slice().reverse().map((x) => `${esc(x.d)}（${x.a === "dt" ? "當沖" : "短線"}）${esc(x.t)}`).join("；")}</li>` : ""}
      <li><b>當沖帳戶：</b>每天收盤後看「當沖」頁，只挑標示「推薦」的股票（過去條件相近的股票扣掉成本後，賺錢的機會超過一半、平均是賺的），依勝算排序：前 5 檔是<b>主單</b>（每檔約總資產的 1/5），後面最多 5 檔是<b>備選</b>。一律收盤價出場（賣出或買回）。沒有推薦的股票就整天空手。</li>
      <li><b>開盤前先預估、開盤後再調整：</b>開盤前只知道昨天的資料，所以先排好主單和備選。主單「先買」用開盤價買（開盤就漲停就放棄）；「先賣」掛平盤價——開在平盤以上就用開盤價成交，開低就繼續掛著，盤中漲回平盤以上才成交；開盤就漲停的不先賣（2026/11/25 起：漲停鎖住常常買不回，現股當沖買不回會違約交割，限空令期間也不能改成融券）。開盤後看到開盤價，主單有幾檔沒成交，就依序改下幾檔備選：備選買進限開盤價（盤中跌破開盤價才成交）、先賣限開盤價且不低於平盤（盤中漲過才成交）。短線帳戶也有備選：主單在下單時刻漲停買不到，就改買下一檔。</li>
      <li><b>短線帳戶：</b>每天收盤後依短線評價挑最多 5 檔還沒持有的（建議買優先，其次相對看好；同一級依跑贏大盤機率排序），同一個產業一天最多 2 檔，每檔約總資產的 1/25，所以大約有 5 批輪流持有。買賣時機依「買賣時機」的實測結果自動選（目前是 <b>${KT[tm[0]]}買進、第 5 個交易日${KT[tm[1]]}賣出</b>）。持有中的股票短線評價變成「建議賣」，下一個交易日開盤提早賣出。</li>
      <li><b>公平：</b>委託（含備選和開盤後怎麼換的規則）在收盤後決定、存檔，隔天開盤後就不再更改；如果雲端更新延遲到開盤後（收盤價委託是 13:00 後）才產生委託，就算沒來得及下單，不會用事後的資料補單。</li>
      <li><b>成交：</b>開盤價、收盤價用集合競價的價格撮合；盤中的限價單只看當天最高、最低價，價格要「超過」限價才算成交（等於有排隊），成交價就是限價。開盤或收盤就漲停買不到、跌停賣不掉；先賣一律不低於平盤價。以「股」為單位（不足一張以零股計），不融資、不融券。</li>
      <li><b>盤中即時觀察：</b>開盤期間用即時行情（證交所，約 1 分鐘更新；雲端版約每 2～5 分鐘更新一次）套用上面同一套規則，試算「到目前為止」哪些委託成交、哪些還在等、帳戶現在值多少；收盤價的委託在 13:30 前用目前價格試算。正式成交與損益仍以收盤後的結算為準。</li>
      <li><b>費用：</b>手續費 0.1425% × 6 折（每筆最低 20 元）、證交稅 一般 0.3%、ETF 0.1%、當沖 0.15%，都已扣在損益裡。</li>
    </ul></details>
  <p class="disclaimer">這是依過去統計自動操作的模擬成績，不是投資建議；真實下單會有滑價、排隊買不到、零股成交量少等差異，實際結果可能更差。</p>`;
  const draw = () => {
    $$("#rbtab button").forEach((b) => b.classList.toggle("on", b.dataset.a === rbAcct));
    const A = R.acct[rbAcct], s = A.stats, isDt = rbAcct === "dt";
    const side = (o) => o.act || (o.side === "B" ? "買進" : (isDt ? "先賣" : "賣出"));
    const sp = (t) => `<span class="pill ${/買/.test(t) ? "p-up2" : "p-dn2"}" style="height:20px;min-width:0;font-size:12px">${esc(t)}</span>`;
    const stk = (c, n) => `<a href="#/stock/${c}"><b>${esc(n)}</b></a><br><span class="muted small">${esc(c)}</span>`;
    const pend = A.pending.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>股票</th><th>動作</th><th style="text-align:left">價格與時刻</th><th>預定金額</th><th>決定時間</th><th style="text-align:left">為什麼</th></tr></thead><tbody>
      ${A.pending.map((o) => `<tr${o.role === "backup" ? ' class="muted"' : ""}><td>${stk(o.c, o.n)}</td><td>${sp(o.side === "B" ? "買進" : (isDt ? "先賣" : "賣出"))}${o.role ? `<br><span class="muted small">${o.role === "backup" ? "備選" : "主單"}</span>` : ""}</td><td class="txt">${esc(o.plan || "")}</td><td>${o.amt ? money(o.amt) : o.qty ? o.qty.toLocaleString() + " 股" : "—"}</td><td>${dt(o.made)}</td><td class="txt">${esc(o.why || "")}</td></tr>`).join("")}</tbody></table></div>`
      : R.plan_note ? `<p class="note" style="padding:0 18px 14px">${esc(R.plan_note)}；下次收盤後會照常下單。</p>` : `<p class="note" style="padding:0 18px 14px">${isDt ? "下一個交易日沒有「推薦」的當沖股票，機器人整天空手（不做沒把握的交易）。" : "下一個交易日沒有新的買進委託。"}</p>`;
    const pos = !isDt ? (A.pos.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>股票</th><th>股數</th><th>買進價</th><th>現價</th><th>未實現損益</th><th>買進時刻</th><th>預計賣出</th></tr></thead><tbody>
      ${A.pos.map((p) => `<tr><td>${stk(p.c, p.n)}</td><td>${p.qty.toLocaleString()}</td><td>${fmtPx(p.px)}</td><td>${fmtPx(p.last)}</td><td>${smoney(p.upnl)}<br>${pc(p.uret)}</td><td>${dt(p.at)}</td><td>${p.early ? '<span class="down">下個交易日開盤提早賣</span>' : p.left > 0 ? `再 ${p.left} 個交易日・${esc(p.exit)}` : `下個交易日・${esc(p.exit)}`}</td></tr>`).join("")}</tbody></table></div>`
      : '<p class="note" style="padding:0 18px 14px">目前沒有持股。</p>') : "";
    const TR = rbAll ? A.trades : A.trades.slice(0, 10);
    const trades = A.trades.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>股票</th><th>方向</th><th>進場</th><th>出場</th><th>股數</th><th>損益（扣費用）</th><th style="text-align:left">理由</th></tr></thead><tbody>
      ${TR.map((t) => `<tr><td>${stk(t.c, t.n)}</td><td>${esc(t.dir)}</td><td>${dt(t.in_at)}<br>${fmtPx(t.in_px)}</td><td>${dt(t.out_at)}<br>${fmtPx(t.out_px)}</td><td>${t.qty.toLocaleString()}</td><td>${smoney(t.pnl)}<br>${pc(t.ret)}</td><td class="txt">${esc(t.why || "")}${t.exit_why ? `<br><span class="muted small">${esc(t.exit_why)}</span>` : ""}</td></tr>`).join("")}</tbody></table></div>${A.trades.length > TR.length ? `<p style="padding:10px 18px"><button class="btn sm" id="rbmore">顯示全部 ${A.trades.length} 筆</button></p>` : ""}`
      : '<p class="note" style="padding:0 18px 14px">還沒有完成的交易。</p>';
    const orders = A.orders.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>股票</th><th>動作</th><th>決定時間</th><th>成交時刻</th><th>成交價</th><th>股數</th><th>手續費＋稅</th><th style="text-align:left">結果</th></tr></thead><tbody>
      ${A.orders.map((o) => `<tr><td>${stk(o.c, o.n)}</td><td>${sp(side(o))}</td><td>${dt(o.made)}</td><td>${o.at ? dt(o.at) : dayStr(o.fill_day)}</td><td>${o.px != null ? fmtPx(o.px) : "—"}</td><td>${o.qty ? o.qty.toLocaleString() : "—"}</td><td>${o.px != null ? money((o.fee || 0) + (o.tax || 0)) : "—"}</td><td class="txt">${o.st === "成交" ? "成交" : `<span class="muted">${esc(o.st)}</span>`}</td></tr>`).join("")}</tbody></table></div>`
      : '<p class="note" style="padding:0 18px 14px">還沒有委託紀錄。</p>';
    const vs = s.bench != null ? s.ret - s.bench : null;
    $("#rbbody").innerHTML = `<div id="rblive"></div><section class="card section">
      <div class="card-h"><h2>${RB_NAME[rbAcct]}</h2><span class="note">結算到 ${dayFull(R.day)}・共 ${s.days} 個交易日</span></div>
      <div class="kv">
        <div><span>總資產</span><b>${money(s.equity)}</b><em class="rbn">${smoney(s.equity - A.init)}（${pc(s.ret)}）</em></div>
        <div><span>同期間加權指數</span><b>${pc(s.bench)}</b><em class="rbn">${vs == null ? "" : `機器人${vs >= 0 ? "多賺" : "少賺"} ${Math.abs(vs * 100).toFixed(2)} 個百分點`}</em></div>
        <div><span>完成交易</span><b>${s.n} 筆</b><em class="rbn">${s.win == null ? "—" : `賺錢 ${pctTxt(s.win)}・平均每筆 ${pc(s.avg)}`}</em></div>
        <div><span>最大回落</span><b>${pc(s.mdd)}</b><em class="rbn">從最高點最多跌掉多少</em></div>
        <div><span>手續費＋稅</span><b>${money(s.fees + s.taxes)}</b><em class="rbn">${isDt ? `有交易的日子 ${s.act_days} 天` : `現金 ${money(s.cash)}`}</em></div>
      </div>
      <div id="rbchart" style="margin-top:12px"></div></section>
    ${dailyBlock("rbdaily", A.eq)}
    <section class="card flush section"><div class="card-h" style="padding:14px 18px 6px"><h3>下一個交易日的委託</h3><span class="note">${R.plan_day ? `依 ${dayFull(R.plan_day)} 收盤資料排好，開盤後只依事先寫好的規則換成備選` : ""}</span></div>${pend}</section>
    ${isDt ? "" : `<section class="card flush section"><div class="card-h" style="padding:14px 18px 6px"><h3>目前庫存</h3><span class="note">${A.pos.length} 檔・市值 ${money(A.pos.reduce((a, p) => a + p.mv, 0))}</span></div>${pos}</section>`}
    <details class="card flush section" open><summary style="padding:14px 18px"><b>交易紀錄</b>（共 ${A.trades.length} 筆，最新在上）</summary>${trades}</details>
    <details class="card flush section"><summary style="padding:14px 18px"><b>委託紀錄</b>（每一筆委託的決定時間、成交時刻與結果）</summary>${orders}</details>`;
    rbChart($("#rbchart"), A.eq);
    dailyWire("rbdaily", A.eq);
    rbLiveRender();
    const mb = $("#rbmore"); if (mb) mb.onclick = () => { rbAll = true; draw(); };
  };
  rbAll = false;
  $$("#rbtab button").forEach((b) => b.onclick = () => { rbAll = false; rbAcct = b.dataset.a; store.set("rbAcct", rbAcct); draw(); });
  draw();
  onResize(() => { if (location.hash === "#/robot") { rbChart($("#rbchart"), R.acct[rbAcct].eq); dailyBars($("#rbdaily-bars"), dailyRows(R.acct[rbAcct].eq)); } });
  rbLiveStart();
}

// ---- 每日收益統計（機器人、人格競賽共用；從每天收盤的總資產算）
function dailyRows(eq) {
  const out = [];
  for (let i = 1; i < (eq || []).length; i++) {
    const [d, v, b] = eq[i], [, v0, b0] = eq[i - 1];
    out.push({ d, v, pnl: v - v0, r: v0 ? v / v0 - 1 : 0, mr: b && b0 ? b / b0 - 1 : null, cum: v / eq[0][1] - 1 });
  }
  return out;
}
const pcS = (x, d = 2) => x == null ? "—" : `<span class="${cls(x)}">${x > 0 ? "+" : ""}${(x * 100).toFixed(d)}%</span>`;
function dailySum(rows) {
  if (!rows.length) return "";
  const w = rows.filter((x) => x.pnl > 0).length, l = rows.filter((x) => x.pnl < 0).length;
  const best = rows.reduce((a, x) => x.pnl > a.pnl ? x : a), worst = rows.reduce((a, x) => x.pnl < a.pnl ? x : a);
  const beat = rows.filter((x) => x.mr != null && x.r > x.mr).length, nb = rows.filter((x) => x.mr != null).length;
  return `<div class="dl-sum"><span>賺錢 <b>${w}</b> 天・賠錢 <b>${l}</b> 天・持平 ${rows.length - w - l} 天</span><span>平均每天 ${smoney(rows.reduce((a, x) => a + x.pnl, 0) / rows.length)} 元</span>
    <span>最好 ${dayStr(best.d)} ${smoney(best.pnl)}</span><span>最差 ${dayStr(worst.d)} ${smoney(worst.pnl)}</span>${nb ? `<span>贏過加權指數 ${beat}／${nb} 天</span>` : ""}</div>`;
}
function dailyBars(box, rows) {
  if (!box) return;
  if (rows.length < 1) { box.innerHTML = '<p class="note" style="padding:0 18px">第二個交易日收盤後開始有每日損益。</p>'; return; }
  const W = Math.max(240, box.clientWidth - 36), H = 120, PB = 16, m = Math.max(1, ...rows.map((x) => Math.abs(x.pnl)));
  const bw = W / rows.length, y0 = (H - PB) / 2;
  const bars = rows.map((x, i) => { const h = Math.abs(x.pnl) / m * (y0 - 4); return `<rect x="${(i * bw + bw * 0.15).toFixed(1)}" y="${(x.pnl >= 0 ? y0 - h : y0).toFixed(1)}" width="${Math.max(1, bw * 0.7).toFixed(1)}" height="${Math.max(0.5, h).toFixed(1)}" fill="var(--${x.pnl >= 0 ? "up" : "down"})"><title>${dayStr(x.d)} ${x.pnl >= 0 ? "+" : ""}${Math.round(x.pnl).toLocaleString()} 元</title></rect>`; }).join("");
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="每日損益" style="margin:0 18px"><g class="axis grid"><line x1="0" x2="${W}" y1="${y0}" y2="${y0}"/>
    <text x="0" y="${H - 3}">${dayStr(rows[0].d)}</text><text x="${W}" y="${H - 3}" text-anchor="end">${dayStr(rows[rows.length - 1].d)}</text>
    <text x="${W}" y="10" text-anchor="end">+${money(m)}</text></g>${bars}</svg>`;
}
function dailyTable(rows, all) {
  const R = rows.slice().reverse(), T = all ? R : R.slice(0, 10);
  return `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>日期</th><th>當天損益</th><th>當天報酬</th><th>加權指數</th><th>收盤總資產</th><th>累計報酬</th></tr></thead><tbody>
    ${T.map((x) => `<tr><td>${dayStr(x.d)}</td><td>${smoney(x.pnl)}</td><td>${pcS(x.r)}</td><td>${pcS(x.mr)}</td><td>${money(x.v)}</td><td>${pcS(x.cum)}</td></tr>`).join("")}</tbody></table></div>
    ${R.length > T.length ? `<p style="padding:10px 18px"><button class="btn sm" data-dlall>顯示全部 ${R.length} 天</button></p>` : ""}`;
}
function dailyBlock(id, eq) {
  const rows = dailyRows(eq);
  return `<details class="card flush section" id="${id}" open><summary style="padding:14px 18px"><b>每日收益</b>（每天收盤結算的損益，紅色賺、綠色賠）</summary>
    ${dailySum(rows)}<div id="${id}-bars"></div><div id="${id}-tbl">${rows.length ? dailyTable(rows, false) : ""}</div></details>`;
}
function dailyWire(id, eq) {
  const rows = dailyRows(eq);
  dailyBars($(`#${id}-bars`), rows);
  const b = $(`#${id}-tbl [data-dlall]`); if (b) b.onclick = () => { $(`#${id}-tbl`).innerHTML = dailyTable(rows, true); };
}

// ====================================================================== 人格競賽（當沖、短線各三種人格；和機器人帳戶分開）
let arKind = store.get("arKind", "dt");
const AR_COL = ["var(--brass)", "var(--blue)", "var(--violet)"];
function arChart(box, ps) {
  if (!box) return;
  const L = Math.max(...ps.map((p) => p.eq.length));
  if (L < 2) { box.innerHTML = '<p class="note">從第一個交易日收盤後開始畫：三個人格的累計報酬，和同期間加權指數比較。</p>'; return; }
  const ref = ps.find((p) => p.eq.length === L).eq;
  const t0 = ref.find((x) => x[2]) || ref[0];
  const ser = ps.map((p) => { const m = new Map(p.eq.map((x) => [x[0], x[1] / p.eq[0][1] - 1])); return ref.map((x) => m.has(x[0]) ? m.get(x[0]) : null); });
  const bench = ref.map((x) => x[2] && t0[2] ? x[2] / t0[2] - 1 : null);
  const W = Math.max(240, box.clientWidth), H = 170, PR = 44, PB = 18, pw = W - PR;
  const vals = ser.flat().concat(bench).filter((v) => v != null), lo = Math.min(0, ...vals), hi = Math.max(0, ...vals) || 0.01;
  const x = (i) => i / (L - 1) * pw, y = (v) => 6 + (hi - v) / (hi - lo || 1) * (H - PB - 6);
  const line = (arr, col, dash) => `<polyline fill="none" stroke="${col}" stroke-width="2" ${dash ? 'stroke-dasharray="4 3"' : ""} points="${arr.map((v, i) => v == null ? "" : `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}"/>`;
  const pc = (v) => (v > 0 ? "+" : "") + (v * 100).toFixed(1) + "%";
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="累計報酬走勢"><g class="axis grid"><line x1="0" x2="${pw}" y1="${y(0)}" y2="${y(0)}"/>
    <text x="${W - 2}" y="${y(hi) + 8}" text-anchor="end">${pc(hi)}</text><text x="${W - 2}" y="${y(lo)}" text-anchor="end">${pc(lo)}</text>
    <text x="0" y="${H - 3}">${dayStr(ref[0][0])}</text><text x="${pw}" y="${H - 3}" text-anchor="end">${dayStr(ref[L - 1][0])}</text></g>
    ${line(bench, "var(--muted)", true)}${ser.map((a, i) => line(a, AR_COL[i])).join("")}</svg>
    <p class="note" style="margin:4px 0 0">${ps.map((p, i) => `<span style="color:${AR_COL[i]}">━</span> ${esc(p.name)}`).join("　")}　<span style="color:var(--muted)">┅</span> 加權指數</p>`;
}
function arDaily(ps, all) {
  const days = [...new Set(ps.flatMap((p) => dailyRows(p.eq).map((x) => x.d)))].sort().reverse();
  const by = ps.map((p) => new Map(dailyRows(p.eq).map((x) => [x.d, x])));
  const T = all ? days : days.slice(0, 10);
  if (!days.length) return '<p class="note" style="padding:0 18px 14px">第二個交易日收盤後開始有每日損益。</p>';
  return `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>日期</th>${ps.map((p, i) => `<th><span class="ar-dot" style="background:${AR_COL[i]}"></span>${esc(p.name)}</th>`).join("")}<th>加權指數</th><th>當天第一</th></tr></thead><tbody>
    ${T.map((d) => { const xs = by.map((m) => m.get(d)); const mr = (xs.find((x) => x && x.mr != null) || {}).mr;
      const top = xs.reduce((a, x, i) => x && (a < 0 || x.r > xs[a].r) ? i : a, -1);
      return `<tr><td>${dayStr(d)}</td>${xs.map((x) => `<td>${x ? `${smoney(x.pnl)}<br>${pcS(x.r)}` : "—"}</td>`).join("")}<td>${pcS(mr)}</td><td>${top >= 0 && xs[top].pnl ? esc(ps[top].name) : "—"}</td></tr>`; }).join("")}
    </tbody></table></div>${days.length > T.length ? `<p style="padding:10px 18px"><button class="btn sm" id="ardlall">顯示全部 ${days.length} 天</button></p>` : ""}`;
}
async function vArena(tok) {
  const [R, WR, FR] = await Promise.all(["arena", "warena", "farena"].map((k) => api(k, { fresh: true }).catch(() => null)));
  if (tok !== routeToken) return;
  if (!R || !R.p) { view.innerHTML = `<h1 class="grad">人格競賽</h1><div class="card empty"><h2>準備中</h2><p>下次收盤後資料更新時，六個人格就會開戶並送出第一批委託。</p></div>`; return; }
  const dt = (s) => s ? esc(s.slice(5).replace("-", "/")) : "—";
  const stk = (c, n) => `<a href="#/stock/${c}"><b>${esc(n)}</b></a><br><span class="muted small">${esc(c)}</span>`;
  // 權證：顯示權證名稱，連到它的股票
  const wtk = (x) => `<b>${esc(x.n)}</b><br><span class="muted small">${x.t === "P" ? '<span class="down">認售</span>' : '<span class="up">認購</span>'}・<a href="#/stock/${x.u}">${esc(x.un || x.u)}</a></span>`;
  const ftk = (x) => `<b>${esc(x.n)}</b><br><span class="muted small">${esc(x.d || x.dir || "")}</span>`;
  const psOf = (k) => k === "wt" ? ((WR && WR.p) || []) : k === "ft" ? ((FR && FR.p) || []) : R.p.filter((p) => p.kind === k);
  view.innerHTML = `<h1 class="grad">人格競賽</h1>
  <p class="lead">當沖、短線、權證、期貨各有<b>三個個性不同的模擬交易員</b>，各 100 萬元，照自己的做法自動下單、互相比成績，<b>目標是投資報酬率最高</b>：每個人格保留自己的典型做法，在這個做法裡持續找更賺錢的規則。三種典型是「<b>照模型、只做最有把握的幾檔</b>」「<b>追強勢</b>」「<b>買跌深</b>」，用來長期觀察哪一種做法在台股比較有效。權證組只買賣權證、期貨組只交易微型臺指期貨，做法和股票組對應，用來看「同一種想法換成有槓桿的商品」是加分還是扣分。和「機器人模擬」的兩個帳戶完全分開。</p>
  <div class="section filters"><div class="seg" id="artab"><button data-k="dt">當沖</button><button data-k="st">短線</button><button data-k="wt">權證</button><button data-k="ft">期貨</button></div></div>
  <div id="arbody"></div>
  <details class="card more-info section"><summary>比賽規則</summary><ul>
    <li><b>以投資報酬率為目標持續優化</b>（2026/12/8 起）：每個人格保留自己的典型做法（照模型集中、追強勢、買跌深），在這個做法裡調整挑股條件、檔數、資金、持有天數、停損停利、進出場時機等。改規則前一定先用過去的資料回測（只用當時已知的資料、扣掉成本），<b>報酬明顯變好、最大回落沒有明顯變大</b>才上線，避免只是挑到運氣好的參數。</li>
    <li>帳戶<b>不重設</b>、過去的成交不改寫；每次改規則都寫在該人格卡片的「改版紀錄」，改版前後的成績可以分開看。</li>
    <li>每週第一次更新時，每個人格會<b>自己整理上週的成績與心得</b>（賺賠情況、適合什麼行情、常沒成交的原因），寫在各自的卡片上。</li>
    <li>成交方式、費用、公平性和「機器人模擬」完全一樣：委託在收盤後決定、隔天開盤後不改；開盤價／收盤價用集合競價撮合，漲停買不到、跌停賣不掉；手續費 0.1425% × 6 折、證交稅 一般 0.3%／當沖 0.15%。</li>
    <li>只挑 20 天平均每天成交 1 億元以上、股價 10 元以上的股票，不買 ETF 與處置股。</li>
    ${WR && WR.common ? `<li><b>權證組</b>（${dayFull(WR.start)} 開賽）：權證只有收盤行情，所以只做「收盤後決定、下一個交易日收盤成交、抱幾天」的短線，不做當沖。</li>${WR.common.map((x) => `<li>${esc(x)}</li>`).join("")}` : ""}
    ${FR && FR.common ? `<li><b>期貨組</b>（${dayFull(FR.start)} 開賽）：三個人格都只交易微型臺指期貨，可以做多也可以做空。</li>${FR.common.map((x) => `<li>${esc(x)}</li>`).join("")}` : ""}
  </ul></details>
  <p class="disclaimer">這是模擬成績，不是投資建議；真實下單會有滑價、排隊買不到等差異。樣本少時成績起伏很大，請看長期。</p>`;
  const draw = () => {
    $$("#artab button").forEach((b) => b.classList.toggle("on", b.dataset.k === arKind));
    const isWt = arKind === "wt", isFt = arKind === "ft", ps = psOf(arKind), isDt = arKind === "dt", G = isWt ? WR : isFt ? FR : R;
    const KN = { dt: "當沖", st: "短線", wt: "權證", ft: "期貨" }[arKind];
    if (!ps.length) { $("#arbody").innerHTML = `<div class="card empty section"><h2>${KN}組準備中</h2><p>下次收盤後資料更新時，三個${KN}人格就會開戶並送出第一批委託。</p></div>`; return; }
    const itm = (x) => isWt ? wtk(x) : isFt ? ftk(x) : stk(x.c, x.n);
    const IT = isWt ? "權證" : isFt ? "商品" : "股票";
    const rank = ps.map((p, i) => [p, i]).sort((a, b) => b[0].stats.ret - a[0].stats.ret);
    const board = `<div class="tbl-wrap"><table class="tbl ar-lead"><thead><tr><th>名次</th><th style="text-align:left">人格</th><th>總資產</th><th>累計報酬</th><th>比加權指數</th><th>今天</th><th>交易筆數</th><th>最大回落</th></tr></thead><tbody>
      ${rank.map(([p, i], k) => { const s = p.stats, vs = s.bench != null ? s.ret - s.bench : null; return `<tr><td>${k + 1}</td><td class="txt"><span class="ar-dot" style="background:${AR_COL[i]}"></span><b>${esc(p.name)}</b><br><span class="muted small">${esc(p.style)}${isFt ? "・微型臺指" : `・每天最多 ${p.max} 檔`}</span></td>
        <td>${money(s.equity)}</td><td>${pcS(s.ret)}</td><td>${vs == null ? "—" : pcS(vs)}</td><td>${s.today_n ? `${smoney(s.today_pnl)}<br><span class="muted small">${s.today_n} 筆</span>` : '<span class="muted">—</span>'}</td>
        <td>${s.n}${s.win != null ? `<br><span class="muted small">賺錢 ${pctTxt(s.win)}</span>` : ""}</td><td>${pcS(s.mdd)}</td></tr>`; }).join("")}</tbody></table></div>`;
    const card = (p, i) => {
      const rv = p.rev || [], s = p.stats;
      const pend = p.pending.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>${IT}</th><th>動作</th><th style="text-align:left">為什麼</th></tr></thead><tbody>${p.pending.map((o) => `<tr><td>${itm(o)}</td><td>${isFt ? `<span class="${o.tgt > 0 ? "up" : o.tgt < 0 ? "down" : "muted"}">${o.tgt > 0 ? "做多" : o.tgt < 0 ? "做空" : "空手"}</span>` : o.side === "B" ? '<span class="up">買進</span>' : `<span class="down">${isDt ? "先賣" : "賣出"}</span>`}</td><td class="txt">${esc(o.why || "")}<br><span class="muted small">${esc(o.plan || "")}</span></td></tr>`).join("")}</tbody></table></div>` : `<p class="note">${isDt ? "下一個交易日沒有符合條件的股票，整天空手。" : "下一個交易日沒有委託。"}</p>`;
      const pos = !isDt ? (p.pos.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>${IT}</th><th>${isFt ? "進場價" : "買進價"}</th><th>${isWt ? "買價" : isFt ? "結算價" : "現價"}</th><th>未實現</th><th>${isFt ? "進場" : "已抱"}</th></tr></thead><tbody>${p.pos.map((x) => `<tr><td>${itm(x)}</td><td>${fmtPx(x.px)}</td><td>${fmtPx(x.last)}</td><td>${smoney(x.upnl)}<br>${pcS(x.uret)}</td><td>${isFt ? dt(x.at) : `${x.held} 天`}${isWt && x.days_left != null ? `<br><span class="muted small">剩 ${x.days_left} 天到期</span>` : ""}${x.sell ? `<br><span class="down small">${esc(x.sell)}</span>` : ""}</td></tr>`).join("")}</tbody></table></div>` : `<p class="note">${isFt ? "目前空手。" : "目前沒有持股。"}</p>`) : "";
      const trades = p.trades.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>${IT}</th><th>進場</th><th>出場</th><th>損益</th></tr></thead><tbody>${p.trades.slice(0, 15).map((t) => `<tr><td>${itm(t)}${isWt || isFt ? "" : `<br><span class="muted small">${esc(t.dir)}</span>`}</td><td>${dt(t.in_at)}<br>${fmtPx(t.in_px)}</td><td>${dt(t.out_at)}<br>${fmtPx(t.out_px)}</td><td>${smoney(t.pnl)}<br>${pcS(t.ret)}</td></tr>`).join("")}</tbody></table></div>` : '<p class="note">還沒有完成的交易。</p>';
      const revHtml = (r) => `<div class="ar-rev"><div class="ar-rh">${esc(r.week.replace("-W", " 年第 "))} 週・整理到 ${dayStr(r.upto)}</div><ul>${r.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul></div>`;
      return `<section class="card ar-card"><h3><span class="ar-dot" style="background:${AR_COL[i]}"></span>${esc(p.name)} <span class="muted small">${esc(p.style)}</span></h3>
        <p class="ar-line">${esc(p.line)}</p>
        <div class="kv mini"><div><span>總資產</span><b>${money(s.equity)}</b></div><div><span>累計</span><b>${pcS(s.ret)}</b></div><div><span>賺錢比例</span><b>${s.win == null ? "—" : pctTxt(s.win)}</b></div><div><span>手續費＋稅</span><b>${money(s.fees + s.taxes)}</b></div></div>
        <h4 style="margin:14px 0 0">我的策略整理<span class="muted small">（每週自己整理一次）</span></h4>
        ${rv.length ? revHtml(rv[0]) : `<div class="ar-rev"><ul><li>我的做法：${esc(p.line)}。</li><li>${dayFull(p.start)} 開戶，第一週結束後會整理第一篇。</li></ul></div>`}
        <details class="more-info"><summary>我的規則</summary><ul>${p.rules.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></details>
        ${(p.changes || []).length ? `<details class="more-info"><summary>改版紀錄（${p.changes.length}）</summary><ul>${p.changes.slice().reverse().map((x) => `<li><b>${esc(x.d)}</b>　${esc(x.t)}</li>`).join("")}</ul></details>` : ""}
        <details class="more-info"><summary>下一個交易日的委託（${p.pending.length}）</summary>${pend}</details>
        ${isDt || (isFt && p.mode === "dt") ? "" : `<details class="more-info"><summary>${isFt ? "目前部位" : "目前庫存"}（${p.pos.length}）</summary>${pos}</details>`}
        <details class="more-info"><summary>交易紀錄（${p.trades.length}）</summary>${trades}</details>
        ${rv.length > 1 ? `<details class="more-info"><summary>以前的策略整理（${rv.length - 1}）</summary>${rv.slice(1).map(revHtml).join("")}</details>` : ""}
      </section>`;
    };
    $("#arbody").innerHTML = `<section class="card section"><div class="card-h"><h2>${KN}排行榜</h2><span class="note">結算到 ${dayFull(G.day)}・${dayFull(G.start)} 開賽</span></div>
      ${board}<div id="archart" style="margin-top:12px"></div></section>
      <details class="card flush section" open><summary style="padding:14px 18px"><b>每日收益</b>（三個人格每天收盤結算的損益）</summary><div id="ardl">${arDaily(ps, false)}</div></details>
      <div class="ar-grid section">${ps.map(card).join("")}</div>`;
    arChart($("#archart"), ps);
    const b = $("#ardlall"); if (b) b.onclick = () => { $("#ardl").innerHTML = arDaily(ps, true); };
  };
  $$("#artab button").forEach((b) => b.onclick = () => { arKind = b.dataset.k; store.set("arKind", arKind); draw(); });
  draw();
  onResize(() => location.hash === "#/arena" && psOf(arKind).length && arChart($("#archart"), psOf(arKind)));
}

// ---- 盤中即時觀察（試算，不是正式成交）：雲端讀 live 分支、電腦版讀 /api/robot_live
let rbLive = null, rbLiveTimer = null;
function rbLiveUrl() {
  const m = location.host.match(/^([^.]+)\.github\.io$/);
  const owner = m ? m[1] : "snowerlyz", repo = (location.pathname.split("/")[1]) || "twc-bde2c10948";
  return `https://raw.githubusercontent.com/${owner}/${repo}/live/robot_live.json?t=${Date.now()}`;
}
async function rbLiveLoad() {
  try {
    if (IS_STATIC) { const r = await fetch(rbLiveUrl(), { cache: "no-store" }); rbLive = r.ok ? await r.json() : null; }
    else rbLive = await api("robot_live", { fresh: true });
  } catch { rbLive = null; }
  rbLiveRender();
}
function rbLiveStart() {
  clearInterval(rbLiveTimer);
  rbLiveLoad();
  rbLiveTimer = setInterval(() => {
    if (!location.hash.startsWith("#/robot")) { clearInterval(rbLiveTimer); return; }
    if (document.hidden) return;
    const t = new Date(Date.now() + 8 * 3600e3).toISOString().slice(11, 16);
    if (t >= "08:45" && t <= "13:50") rbLiveLoad();
  }, 60000);
}
function rbLiveRender() {
  const box = $("#rblive"); if (!box) return;
  const L = rbLive, today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10).replace(/-/g, "");
  if (!L || L.day !== today || !L.acct || ["done", "holiday"].includes(L.phase)) { box.innerHTML = ""; return; }
  const A = L.acct[rbAcct]; if (!A) { box.innerHTML = ""; return; }
  const isDt = rbAcct === "dt";
  const pc = (x) => x == null ? "—" : `<span class="${cls(x)}">${x > 0 ? "+" : ""}${(x * 100).toFixed(2)}%</span>`;
  const chg = (now, ref) => now && ref ? pc(now / ref - 1) : "";
  const age = (Date.now() + 8 * 3600e3 - Date.parse(L.gen.replace(" ", "T") + "Z")) / 60000;
  const late = L.phase === "open" && age > 8;
  const stk = (c, n) => `<a href="#/stock/${c}"><b>${esc(n)}</b></a><br><span class="muted small">${esc(c)}</span>`;
  const sp = (t) => `<span class="pill ${/買/.test(t) ? "p-up2" : "p-dn2"}" style="height:20px;min-width:0;font-size:12px">${esc(t)}</span>`;
  const tpnl = {}; for (const t of A.trades) tpnl[t.c] = t;
  const stc = (r) => r.k === "done" ? (/成交/.test(r.st) ? `<b class="up">成交</b>${r.at ? `<br><span class="muted small">${esc(r.at.slice(11))}</span>` : ""}` : `<span class="muted">${esc(r.st)}</span>`)
    : r.k === "wait" ? `<span style="color:var(--brass)">${esc(r.st)}</span>` : `<span class="muted">${esc(r.st)}</span>`;
  const rows = A.orders.map((r) => `<tr${r.k === "skip" ? ' class="muted"' : ""}><td>${stk(r.c, r.n)}</td><td>${sp(r.act)}${r.role ? `<br><span class="muted small">${r.role === "backup" ? "備選" : "主單"}</span>` : ""}</td>
    <td class="txt">${stc(r)}</td><td>${r.px != null ? fmtPx(r.px) : "—"}</td><td>${r.now != null ? fmtPx(r.now) : "—"}<br>${chg(r.now, r.ref)}</td>
    <td>${isDt && tpnl[r.c] && /先賣|先買|買進|備選/.test(r.act) && r.px != null ? smoney(tpnl[r.c].pnl) + "<br>" + pc(tpnl[r.c].ret) : "—"}</td></tr>`).join("");
  const pos = !isDt && A.pos.length ? `<details class="section"><summary style="padding:8px 18px"><b>庫存現價</b>（${A.pos.length} 檔）</summary><div class="tbl-wrap"><table class="tbl"><thead><tr><th>股票</th><th>股數</th><th>買進價</th><th>現價（今天漲跌）</th><th>未實現損益</th></tr></thead><tbody>
    ${A.pos.map((p) => `<tr><td>${stk(p.c, p.n)}${p.new ? '<br><span class="muted small">今天收盤買進（試算）</span>' : ""}</td><td>${p.qty.toLocaleString()}</td><td>${fmtPx(p.px)}</td><td>${fmtPx(p.now)}<br>${chg(p.now, p.ref)}</td><td>${smoney(p.upnl)}<br>${pc(p.uret)}</td></tr>`).join("")}</tbody></table></div></details>` : "";
  box.innerHTML = `<section class="card flush section" style="border-color:var(--brass)">
    <div class="card-h" style="padding:14px 18px 6px"><h3>今天盤中（即時試算）</h3><span class="note">${esc(L.phase_txt)}</span></div>
    <div class="kv" style="padding:0 18px">
      <div><span>現在總資產（試算）</span><b>${money(A.eq)}</b><em class="rbn">今天 ${smoney(A.pnl)}・累計 ${pc(A.ret)}</em></div>
      <div><span>加權指數</span><b>${L.taiex ? fmtPx(L.taiex.now) : "—"}</b><em class="rbn">${L.taiex ? `今天 ${pc(L.taiex.chg)}` : ""}</em></div>
      <div><span>更新時間</span><b>${esc(L.gen.slice(11, 16))}</b><em class="rbn">${late ? '<span class="down">更新延遲中</span>' : esc(L.src || "")}</em></div>
    </div>
    ${L.err ? `<p class="note down" style="padding:0 18px">抓不到即時行情：${esc(L.err)}</p>` : ""}
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>股票</th><th>動作</th><th style="text-align:left">目前狀態</th><th>成交價</th><th>現價</th><th>試算損益</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${pos}
    <p class="note" style="padding:6px 18px 14px">用即時行情套用和收盤後結算相同的規則，算出「到目前為止」的情況；收盤價的委託在 13:30 前用目前價格試算。正式成交與損益以收盤後的結算為準（收盤集合競價的價格可能不同）。${IS_STATIC ? "雲端約每 2～5 分鐘更新一次（GitHub 排程偶爾延遲）。" : ""}</p></section>`;
}
