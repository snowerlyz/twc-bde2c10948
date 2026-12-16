# -*- coding: utf-8 -*-
"""權證人格競賽（2026-12-05 起，使用者要求「人格比賽加一組專門買賣權證的，同樣三個人格，標的只挑權證」）。

和股票的人格競賽（arena.py）、機器人（robot.py）完全分開：狀態存在 db/warena.json、網頁資料 results/warena.json，
不讀也不改 db/arena.json、db/robot.json。三種典型和股票的人格競賽一一對應（模型集中／動能／反轉），
同樣的挑股邏輯換成「買該股票的權證」，所以可以直接比較「同一種做法用權證（槓桿）是更好還是更差」。

資料限制：權證只有每天收盤後的行情（收盤價、最後揭示買價／賣價、成交量），沒有開盤價與盤中價，
所以只能做「收盤後決定、下一個交易日收盤成交、抱幾天」的短線，不能當沖。

三個人格（各 100 萬，規則開戶前定好；2026-12-08 起使用者要求以投資報酬率最高為目標持續優化——改規則要先回測驗證，記在研究筆記與下方 CHANGES，帳戶不重設）：
- 選股家（模型派・集中，每天最多 3 檔）：短線評價看好、中期不是看淡的股票買認購；短線評價看淡、中期不是看好的買認售。
  依跑贏大盤機率排序（看好取最高、看淡取最低），每檔約總資產 1/15，抱 5 個交易日。
  2026-12-11 起加權指數收盤在 20 日均線之下時不買新的認購。
- 追風者（動能派）：股票今天漲 4% 以上、收在高點附近、量是平常 2 倍 → 買認購；
  今天跌 4% 以上、收在低點附近、量是平常 2 倍 → 買認售。依量增倍數每天最多 3 檔、每檔 1/15，抱 3 個交易日。
- 抄底者（反轉派）：股票今天跌 5% 以上 → 買認購，賭反彈。依跌幅每天最多 3 檔、每檔 1/15，抱 3 個交易日。
  2026-12-14 起只買「跌之前還在 60 日均線之上」的股票（多頭裡的回檔，不接一路崩跌的）。
共同：
- 股票條件同股票人格競賽：20 天平均成交 1 億以上、股價 10 元以上、不是 ETF 與處置股。
- 挑哪一檔權證（三人相同、事前定好）：同一檔股票同方向的權證中，要有買價和賣價、買賣價差 3% 以內、
  離到期 60 天以上、實質槓桿 3～10 倍，取權證品質分數（價格貴不貴、價差、天數、價內外、時間耗損、槓桿）最高的一檔。
- 成交：下一個交易日收盤時，買進用「最後揭示賣價」、賣出用「最後揭示買價」（等於付出買賣價差，比用收盤價保守）；
  沒有賣價就買不到、沒有買價就賣不掉（隔天再賣）。以「張」（1000 單位）為單位。
- 出場：抱滿天數；或用買價算虧損 30% 以上停損；或離到期剩 20 天以內。收盤判斷、下一個交易日收盤賣出。
- 費用：手續費 0.1425% × 6 折（最低 20 元）、權證證交稅 0.1%。總資產用「最後揭示買價」計算（馬上賣掉能拿回的錢）。
- 公平性：委託在收盤後決定，下一個交易日 9:00 後不改；雲端延遲到下一個交易日 13:00 之後才產生就不下單。
  雲端漏跑的日子沒有當天權證行情，那天到期的委託作廢、持股天數照交易日計算。
"""
import math
import os

import arena as ar
import robot as rb
from util import DB, RESULTS, now_tw, read_json, write_json

PATH = os.path.join(DB, "warena.json")
SNAP = os.path.join(DB, "snapshot", "warrants.json.gz")
TAX_W = 0.001
STOP = -0.30
MIN_DAYS = 60
EXIT_DAYS = 20
KEEP = 1500

# 改版紀錄（2026-12-08 使用者要求「以獲得最佳投報率為主，持續優化」）：每次改某個人格的規則，在這裡加一筆
# {"d": "YYYY-MM-DD", "t": "白話說明改了什麼、回測結果"}，網頁「改版紀錄」會顯示；帳戶不重設，改版前後成績分開看。
CHANGES = {
    "wt_snipe": [{"d": "2026-12-11", "t": "加權指數收盤在 20 日均線之下（大盤走弱）時不買新的認購權證，已買的照原規則出場。"
                  "沒有歷史權證行情，只能用標的股票報酬乘槓桿、扣價差與時間耗損估算（約 15 個月，2025-09～2026-12）："
                  "以 5 倍槓桿估算，總報酬 −85% → −42%、最近 60 天 −69% → −12%、最大回落 −95% → −79%；"
                  "標的股票本身平均每筆 +0.52% → +0.74%。估算仍是虧損、而且前半段（大盤上漲時）槓桿較低的估算會少賺，照實顯示。"},
                 {"d": "2026-12-16", "t": "挑股的排序跟著評價一起改：不再偏向成交大、跟大盤連動高的大型股，改成直接依綜合分數排名。權證沒有歷史行情可以回測，效果要靠之後的實際成績看。"}],
    "wt_rev": [{"d": "2026-12-14", "t": "只買「跌之前（昨天收盤）還在 60 日均線之上」的股票：接多頭裡的回檔，不接一路崩跌的股票。"
                "沒有歷史權證行情，用標的股票報酬乘槓桿、扣價差與時間耗損估算（約 23 個月，2025-01～2026-12）："
                "以 5 倍槓桿估算，總報酬 −95% → −80%、最近 60 天 −81% → −67%、前後半段都變好，最大回落沒有變大；"
                "標的股票本身（不加槓桿）總報酬 +28% → +58%、平均每筆 +0.44% → +0.71%。估算仍是大幅虧損，照實顯示。"},
               {"d": "2026-12-16", "t": "列為對照組：用標的股票估算（不是真的權證回測），這種做法改版後仍大幅虧損（5 倍槓桿估 −80%、3 倍估 −50%），暫停再優化，帳戶照常交易、留著對照，12/23 期末評分時再檢討。"}],
}

P = [
    {"id": "wt_snipe", "kind": "wt", "name": "選股家", "style": "模型派・集中", "max": 3, "slots": 15, "hold": 5, "mkt_ma": 20,
     "line": "只用評價最好（或最差）的 3 檔以內股票，買它的權證抱 5 天；大盤走弱時不買認購",
     "rules": ["每天收盤後從短線評價「建議買／相對看好」、中期不是看淡的股票中，依跑贏大盤機率挑最高的；短線「建議賣／相對看淡」、中期不是看好的，挑機率最低的買認售。合計每天最多 3 檔。",
               "加權指數收盤在 20 日均線之下（大盤走弱）時，不買新的認購權證（2026-12-11 起；估算顯示大盤走弱時用槓桿買漲虧損最多）。",
               "每檔約總資產 1/15，下一個交易日收盤買進，抱 5 個交易日。",
               "和股票人格「精選家」用同樣的挑股方法，用來比較權證的槓桿是加分還是扣分。"]},
    {"id": "wt_mom", "kind": "wt", "name": "追風者", "style": "動能派・只看價量", "max": 3, "slots": 15, "hold": 3,
     "line": "股票放量大漲就買認購、放量大跌就買認售，賭走勢延續",
     "rules": ["看漲：股票今天漲 4% 以上、收在今天高低價的上 40% 以內、成交量至少是近 20 天平均的 2 倍 → 買認購。",
               "看跌：今天跌 4% 以上、收在下 40% 以內、量是平常 2 倍 → 買認售。",
               "依量增倍數每天最多 3 檔、每檔約總資產 1/15；下一個交易日收盤買進，抱 3 個交易日。不看模型分數。"]},
    {"id": "wt_rev", "kind": "wt", "name": "抄底者", "style": "反轉派・只看價格", "max": 3, "slots": 15, "hold": 3, "ma_ok": 60,
     "line": "原本還在漲勢中的股票今天跌很兇，就買它的認購權證，賭跌深反彈",
     "rules": ["條件：股票今天跌 5% 以上（含跌停）→ 買認購。",
               "而且跌之前（昨天收盤）還在 60 日均線之上——只接多頭裡的回檔，不接一路崩跌的股票（2026-12-14 起；估算顯示這樣虧損少很多）。",
               "依跌幅每天最多 3 檔、每檔約總資產 1/15；下一個交易日收盤買進，抱 3 個交易日。",
               "不看模型分數；和股票人格「接刀客」同一種想法，用來比較權證是放大獲利還是放大虧損。"]},
]
PBY = {p["id"]: p for p in P}
COMMON = ["挑權證：同一檔股票同方向的權證中，要有買價和賣價、買賣價差 3% 以內、離到期 60 天以上、實質槓桿 3～10 倍，取品質分數最高的一檔（三個人格相同）。",
          "成交：下一個交易日收盤，買進用最後揭示賣價、賣出用最後揭示買價（等於付出價差）；沒有賣價買不到、沒有買價賣不掉。以張（1000 單位）為單位。",
          "出場：抱滿天數；或依買價算虧損 30% 以上停損；或離到期剩 20 天以內。收盤判斷、下一個交易日收盤賣。",
          "費用：手續費 0.1425% × 6 折、權證證交稅 0.1%。總資產用最後揭示買價計算。"]


def isnan(x):
    return x is None or x != x


def _q(w):
    """今天的報價：(買價, 賣價)；沒有就是 None。"""
    b, a = w.get("b"), w.get("a")
    return (b if b and b > 0 else None), (a if a and a > 0 else None)


def _pick_w(wmap, u, typ):
    lst = ((wmap or {}).get(u) or {}).get("calls" if typ == "C" else "puts") or []
    ok = [r for r in lst if r.get("b") and r.get("a") and r.get("spread") is not None and r["spread"] <= 0.03
          and (r.get("days") or 0) >= MIN_DAYS and r.get("lev") and 3 <= r["lev"] <= 10]
    ok.sort(key=lambda r: -(r.get("q") or 0))
    return ok[0] if ok else None


def _mkt_weak(D, t, n):
    """加權指數收盤在 n 日均線之下（n 為 None 時不檢查）。2026-12-11 起選股家用：大盤走弱時不買認購。"""
    if not n:
        return False
    tx = (getattr(D, "mkt", None) or {}).get("taiex") or []
    if t < n - 1 or t >= len(tx):
        return False
    w = tx[t - n + 1:t + 1]
    if any(isnan(x) for x in w):
        return False
    return tx[t] < sum(w) / n


def _cands(pid, D, stocks, res):
    """回傳 [(排序值, 股票代號, 'C'/'P', 理由)]，排序值小的優先。"""
    t = D.T - 1
    out = []
    if pid == "wt_snipe":
        rr = (res or {}).get("_recs") or {}
        al = getattr(D, "alerts", None) or {}
        disp = al.get("disp") or {}
        univ = set(ar._universe(D))
        weak = _mkt_weak(D, t, PBY[pid].get("mkt_ma"))
        for r in stocks or []:
            c = r["c"]
            if r.get("etf") or r.get("rn") or c in disp or c not in univ:
                continue
            ra = r.get("ra") or "NNN"
            pb = (((rr.get(c) or {}).get("hs") or {}).get("short") or {}).get("pb")
            if pb is None:
                continue
            pr = (((rr.get(c) or {}).get("hs") or {}).get("short") or {}).get("p") or 0      # 2026-12-16：依綜合分數排名排序（機率四捨五入後常同分）
            if ra[0] in "Bb" and ra[1] not in "Ss" and not weak:
                out.append(((0 if ra[0] == "B" else 1), -pr, c, "C", "短線%s，跑贏大盤機率 %.0f%%" % ("建議買" if ra[0] == "B" else "相對看好", pb * 100)))
            elif ra[0] in "Ss" and ra[1] not in "Bb":
                out.append(((0 if ra[0] == "S" else 1), pr, c, "P", "短線%s，跑贏大盤機率只有 %.0f%%" % ("建議賣" if ra[0] == "S" else "相對看淡", pb * 100)))
        out.sort()
        return [(k, x[2], x[3], x[4]) for k, x in enumerate(out)]
    for c in ar._universe(D):
        s = D.raw[c]
        cl, ref, hi, lo, v = s["c"][t], s["ref"][t], s["h"][t], s["l"][t], s.get("v")
        if isnan(ref) or ref <= 0 or isnan(cl):
            continue
        r1 = cl / ref - 1
        if pid == "wt_mom":
            if abs(r1) < 0.04 or isnan(hi) or isnan(lo) or hi <= lo or not v:
                continue
            clv = (cl - lo) / (hi - lo)
            v20 = ar._sma(v, 20, t - 1) if t >= 1 else float("nan")
            if isnan(v20) or v20 <= 0 or v[t] < 2 * v20:
                continue
            if r1 > 0 and clv >= 0.6:
                out.append((-v[t] / v20, c, "C", "股票今天漲 %.1f%%、收在高點附近、量是平常的 %.1f 倍" % (r1 * 100, v[t] / v20)))
            elif r1 < 0 and clv <= 0.4:
                out.append((-v[t] / v20, c, "P", "股票今天跌 %.1f%%、收在低點附近、量是平常的 %.1f 倍" % (-r1 * 100, v[t] / v20)))
        elif pid == "wt_rev":
            if r1 <= -0.05:
                ma = PBY[pid].get("ma_ok")
                if ma:      # 2026-12-14 起：跌之前（昨天收盤）要在 60 日均線之上
                    m = ar._sma(s["c"], ma, t - 1) if t >= 1 else float("nan")
                    if isnan(m) or ref < m:
                        continue
                out.append((r1, c, "C", "股票今天跌 %.1f%%（跌之前還在 %d 日均線之上），賭反彈" % (-r1 * 100, ma) if ma else
                            "股票今天跌 %.1f%%，賭反彈" % (-r1 * 100)))
    out.sort(key=lambda x: x[0])
    return out


def _picks(pp, D, stocks, res, wmap, held_u):
    got = []
    for _, c, typ, why in _cands(pp["id"], D, stocks, res):
        if (c, typ) in held_u:
            continue
        w = _pick_w(wmap, c, typ)
        if not w:
            continue
        got.append((c, typ, why, w))
        held_u.add((c, typ))
        if len(got) >= pp["max"]:
            break
    return got


# ====================================================================== 撮合（下一個交易日收盤）

def _sell(a, p, day, px, why):
    qty = p["qty"]
    amt = px * qty
    f = rb.fee(amt)
    tx = int(math.floor(amt * TAX_W))
    a["cash"] += amt - f - tx
    a["fees"] += f
    a["taxes"] += tx
    pnl = amt - f - tx - p["cost"]
    o = {"id": rb._oid(a), "sig": p.get("exit_sig") or day, "made": p.get("exit_made") or p["made"], "c": p["c"], "n": p["n"],
         "u": p["u"], "un": p["un"], "t": p["t"], "side": "S", "kind": "close", "act": "賣出", "why": why}
    rb._finish(a, o, day, "成交", px, qty, f, tx)
    a["trades"].append({"c": p["c"], "n": p["n"], "u": p["u"], "un": p["un"], "t": p["t"],
                        "dir": "認購" if p["t"] == "C" else "認售", "in_day": p["day"], "in_at": p["at"], "in_px": p["px"],
                        "out_day": day, "out_at": "%s 13:30" % rb._fmt_day(day), "out_px": px, "qty": qty,
                        "pnl": round(pnl), "ret": round(pnl / p["cost"], 5), "why": p.get("why"), "exit_why": why, "made": p["made"]})


def _settle(a, D, t, W, ok):
    """t＝要結算的交易日；W＝當天權證行情（ok＝行情確實是當天的）。"""
    day = D.days[t]
    pend = a["pending"]
    a["pending"] = []
    keep = []
    for p in a["pos"]:
        w = W.get(p["c"]) if ok else None
        if p.get("sell") and (p.get("exit_made") or "") < "%s 09:00" % rb._fmt_day(day):
            b = _q(w)[0] if w else None
            if b:
                _sell(a, p, day, b, p["sell"])
                continue
            if ok and not w and p.get("last_day") and day > p["last_day"]:
                # 已過最後交易日、行情裡沒有了：以股票收盤價估算到期結算價值（現金結算）
                s = D.raw.get(p["u"]) or {}
                S = (s.get("c") or [float("nan")] * (t + 1))[t]
                iv = 0.0
                if not isnan(S) and p.get("k") and p.get("r"):
                    iv = max(0.0, (S - p["k"]) if p["t"] == "C" else (p["k"] - S)) * p["r"]
                _sell(a, p, day, round(iv, 4), "到期結算（以股票收盤價估算）")
                continue
        keep.append(p)
    a["pos"] = keep
    for o in [x for x in pend if x["side"] == "B"]:
        if rb._late(o, day):
            rb._finish(a, o, day, "沒有下單（雲端更新延遲，收盤前沒來得及送出）")
            continue
        if o.get("sig") and t > 0 and D.days[t - 1] != o["sig"]:
            rb._finish(a, o, day, "沒有成交（雲端漏跑，沒有當天權證行情）")
            continue
        w = W.get(o["c"]) if ok else None
        if not ok:
            rb._finish(a, o, day, "沒有成交（雲端漏跑，沒有當天權證行情）")
            continue
        ask = _q(w)[1] if w else None
        if not ask:
            rb._finish(a, o, day, "沒有成交（收盤沒有賣出報價，買不到）")
            continue
        if any(p["c"] == o["c"] for p in a["pos"]):
            rb._finish(a, o, day, "沒有下單（已經持有）")
            continue
        lots = int(min(o["amt"], a["cash"]) // (ask * 1000 * (1 + rb.FEE * rb.DISC) + 20))
        qty = lots * 1000
        if qty <= 0:
            rb._finish(a, o, day, "沒有成交（資金不足）")
            continue
        f = rb.fee(ask * qty)
        a["cash"] -= ask * qty + f
        a["fees"] += f
        rb._finish(a, dict(o, act="買進"), day, "成交", ask, qty, f, 0)
        a["pos"].append({"c": o["c"], "n": o["n"], "u": o["u"], "un": o["un"], "t": o["t"], "k": o.get("k"), "r": o.get("r"),
                         "last_day": o.get("last_day"), "qty": qty, "px": ask, "cost": ask * qty + f, "day": day,
                         "at": "%s 13:30" % rb._fmt_day(day), "held": 0, "why": o.get("why"), "made": o["made"],
                         "last": (_q(w)[0] or ask)})
    # 持有中：用當天的買價計價
    for p in a["pos"]:
        if p["day"] in D.days:
            p["held"] = t - D.days.index(p["day"])
        w = W.get(p["c"]) if ok else None
        if w:
            b = _q(w)[0]
            if b:
                p["last"] = b
            p["days_left"] = None
            if p.get("last_day"):
                import datetime as _d
                p["days_left"] = (_d.date(int(p["last_day"][:4]), int(p["last_day"][4:6]), int(p["last_day"][6:]))
                                  - _d.date(int(day[:4]), int(day[4:6]), int(day[6:]))).days


def _equity(a):
    return a["cash"] + sum(p["qty"] * p["last"] for p in a["pos"])


def _exit_rule(pp, p):
    ret = p["last"] / p["px"] - 1 if p["px"] else 0
    if p.get("held", 0) >= pp["hold"]:
        return "到期賣出（抱滿 %d 個交易日）" % pp["hold"]
    if ret <= STOP:
        return "停損（用買價算虧 %.0f%%）" % (-ret * 100)
    if p.get("days_left") is not None and p["days_left"] <= EXIT_DAYS:
        return "權證剩 %d 天到期，先賣掉" % p["days_left"]
    return None


# ====================================================================== 主程式

def run(D, res, stocks, wmap):
    snap = read_json(SNAP, {}) or {}
    W = snap.get("w") or {}
    last = D.T - 1
    day = D.days[last]
    ok = snap.get("day") == day and bool(W)
    now = now_tw()
    st = read_json(PATH, None)
    if not st:
        if not ok:
            return None
        st = {"ver": 1, "start": day, "last": None, "acct": {}}
    A = st["acct"]
    for pp in P:
        if pp["id"] not in A:
            A[pp["id"]] = rb._new_acct(day, "st")
            A[pp["id"]]["start"] = day
    tx = D.mkt["taiex"]
    if st["last"] and st["last"] > day:
        return None
    if st["last"] and st["last"] < day:
        for pp in P:
            a = A[pp["id"]]
            _settle(a, D, last, W, ok)
            a["eq"].append([day, round(_equity(a)), None if isnan(tx[last]) else round(tx[last], 2)])
        st["last"] = day
    elif not st["last"]:
        st["last"] = day
    _reviews(st, D)
    for pp in P:
        a = A[pp["id"]]
        if not a["eq"]:
            a["eq"].append([day, a["init"], None if isnan(tx[last]) else round(tx[last], 2)])
    locked = st.get("plan_day") == day and now.strftime("%Y%m%d") > day and now.weekday() < 5 and now.hour >= 9
    if not locked:
        made = now.strftime("%Y-%m-%d %H:%M")
        nx = now.strftime("%Y%m%d") > day and now.weekday() < 5
        late = nx and now.strftime("%H:%M") >= rb.DEADLINE["close"]
        for pp in P:
            a = A[pp["id"]]
            eqv = _equity(a)
            out = []
            for p in a["pos"]:
                why = _exit_rule(pp, p) if ok else None
                p["sell"] = why
                if why:
                    p["exit_sig"], p["exit_made"] = day, made
                    out.append({"id": "", "sig": day, "made": made, "c": p["c"], "n": p["n"], "u": p["u"], "un": p["un"], "t": p["t"],
                                "side": "S", "kind": "close", "why": why, "plan": "收盤用最後揭示買價賣出", "qty": p["qty"]})
            if ok and not late:
                held_u = {(p["u"], p["t"]) for p in a["pos"]}
                for k, (c, typ, why, w) in enumerate(_picks(pp, D, stocks, res, wmap, held_u)):
                    raw = W.get(w["c"]) or {}
                    out.append({"id": rb._oid(a), "sig": day, "made": made, "c": w["c"], "n": w["n"], "u": c, "un": ar._name(D, c),
                                "t": typ, "k": raw.get("k"), "r": raw.get("r"), "last_day": raw.get("last"),
                                "side": "B", "kind": "close", "amt": round(eqv / pp["slots"]), "role": "main", "rank": k + 1,
                                "why": "%s；權證槓桿 %.1f 倍、價差 %.1f%%、剩 %d 天" % (why, w["lev"], w["spread"] * 100, w["days"]),
                                "plan": "收盤用最後揭示賣價買進（沒有賣價就放棄）"})
            a["pending"] = out
        st["plan_note"] = ("權證行情不是今天的（%s），今天不產生新委託" % snap.get("day") if not ok else
                           "這份收盤資料到 %s 才分析完成，來不及在下一個交易日收盤前送出" % made if late else None)
        st["plan_day"] = day
    for a in A.values():
        a["orders"] = a["orders"][-KEEP:]
        a["trades"] = a["trades"][-KEEP:]
    write_json(PATH, st)
    out = summary(st)
    write_json(os.path.join(RESULTS, "warena.json"), out)
    return out


def _reviews(st, D):
    """每週第一次執行時，替每個人格寫週記（沿用 arena._review 的寫法，當作短線帳戶）。"""
    wk_now = ar._week(D.days[-1])
    rv = st.setdefault("rev", {})
    if st.get("rev_week") == wk_now:
        return
    prev = [d for d in D.days if ar._week(d) < wk_now]
    if not prev:
        st["rev_week"] = wk_now
        return
    upto = prev[-1]
    wk = ar._week(upto)
    for pp in P:
        a = st["acct"].get(pp["id"])
        if not a or a["start"] > upto:
            continue
        lst = rv.setdefault(pp["id"], [])
        if lst and lst[-1]["week"] == wk:
            continue
        lst.append(ar._review(dict(pp, kind="st"), a, D, wk, upto))
        rv[pp["id"]] = lst[-26:]
    st["rev_week"] = wk_now


def summary(st):
    out = {"start": st["start"], "day": st["last"], "plan_day": st.get("plan_day"), "plan_note": st.get("plan_note"),
           "generated": now_tw().strftime("%Y-%m-%d %H:%M"), "common": COMMON, "p": []}
    for pp in P:
        a = st["acct"][pp["id"]]
        pos = []
        for p in a["pos"]:
            mv = p["qty"] * p["last"]
            f = rb.fee(mv)
            txx = int(math.floor(mv * TAX_W))
            pos.append({"c": p["c"], "n": p["n"], "u": p["u"], "un": p["un"], "t": p["t"], "qty": p["qty"], "px": p["px"],
                        "last": p["last"], "mv": round(mv), "upnl": round(mv - f - txx - p["cost"]),
                        "uret": round((mv - f - txx) / p["cost"] - 1, 5), "at": p["at"], "held": p.get("held", 0),
                        "days_left": p.get("days_left"), "sell": p.get("sell")})
        pend = [{x: o.get(x) for x in ("c", "n", "u", "un", "t", "side", "kind", "why", "plan", "amt", "qty")} for o in a["pending"]]
        s = rb._stats(a, None)
        s["today_n"] = sum(1 for tr in a["trades"] if tr["out_day"] == st["last"])
        s["today_pnl"] = sum(tr["pnl"] for tr in a["trades"] if tr["out_day"] == st["last"])
        out["p"].append({k: pp[k] for k in ("id", "kind", "name", "style", "max", "line", "rules")} | {"changes": CHANGES.get(pp["id"], []),
            "start": a["start"], "stats": s, "pos": pos, "pending": pend, "rev": (st.get("rev") or {}).get(pp["id"], [])[::-1],
            "trades": a["trades"][-200:][::-1], "orders": a["orders"][-200:][::-1], "eq": a["eq"][-500:]})
    return out
