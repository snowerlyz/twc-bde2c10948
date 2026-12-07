# -*- coding: utf-8 -*-
"""期貨人格競賽（2026-12-05 起，使用者要求「增加期貨，同樣 100 萬額度，同樣做人格競賽」）。

和股票／權證人格競賽、機器人完全分開：狀態 db/farena.json、網頁資料 results/farena.json，不讀也不改其他帳戶。
三個人格都只交易「微型臺指期貨」（TMF，每點 10 元；一口約 40 萬元，100 萬可以細分口數），
用期交所每天的日行情（開盤、最高、最低、收盤、結算價）撮合。三種典型和股票組對應（模型／動能／反轉）：
- 看盤師（模型派）：大盤模型短期分數 ≥55（看漲）就做多、≤45（看跌）就做空、中間空手；每天收盤後重新判斷，下一個交易日開盤調整。
- 順勢者（動能派・趨勢）：加權指數收盤在 20 日均線之上就做多、之下就做空（一直在場內）；下一個交易日開盤調整。
- 反彈客（反轉派・當沖）：加權指數今天漲 1% 以上，下一個交易日開盤做空、收盤平倉；跌 1% 以上就開盤做多、收盤平倉；其他日子空手。
共同（開賽前定好；2026-12-08 起使用者要求以投資報酬率最高為目標持續優化——改規則要先回測驗證，記在研究筆記與下方 CHANGES，帳戶不重設）：
- 部位：契約總值＝總資產的 2 倍（口數＝總資產×2÷（價格×10），無條件捨去；保證金約只要契約總值的一成左右，2 倍不會被追繳）。
  同方向時口數不變就不調整；虧損後槓桿超過 3 倍才減碼回 2 倍，獲利後口數可以加到 2 倍。
- 月份：成交量最大、而且當天不是最後結算日的月份；持有的月份不是它時，收盤換月（舊的收盤平倉、新的收盤建倉）。
- 撮合：開盤價、收盤價都是集合競價，假設全部成交；只用一般交易時段，不做夜盤。
- 費用：手續費每口每邊 20 元、期交稅 契約金額的十萬分之 2。總資產每天用結算價計算未實現損益。
- 公平性：收盤後決定，下一個交易日 8:45 開盤後不改；雲端延遲到開盤後才產生，就不調整部位（不補單）。
"""
import math
import os

import arena as ar
import robot as rb
from util import DB, RESULTS, now_tw, read_json, write_json

PATH = os.path.join(DB, "farena.json")
CID, CNAME, PV = "TMF", "微型臺指", 10      # 商品代號、名稱、每點價值
LEV = 2.0
FEE_LOT = 20
TAX_F = 0.00002
OPEN_AT, CLOSE_AT = "08:45", "13:45"
KEEP = 1500

# 改版紀錄（2026-12-08 使用者要求「以獲得最佳投報率為主，持續優化」）：每次改某個人格的規則，在這裡加一筆
# {"d": "YYYY-MM-DD", "t": "白話說明改了什麼、回測結果"}，網頁「改版紀錄」會顯示；帳戶不重設，改版前後成績分開看。
CHANGES = {}

P = [
    {"id": "ft_model", "kind": "ft", "name": "看盤師", "style": "模型派・波段", "mode": "swing", "max": 1,
     "line": "照大盤模型的判斷做多或做空，模型沒意見就空手",
     "rules": ["每天收盤後看大盤模型的短期分數：55 分以上（看漲）做多、45 分以下（看跌）做空、中間空手。",
               "下一個交易日開盤價調整部位，可以抱過夜；契約總值約總資產 2 倍。",
               "用來檢驗「大盤模型」實際照做的成績。"]},
    {"id": "ft_trend", "kind": "ft", "name": "順勢者", "style": "動能派・波段", "mode": "swing", "max": 1,
     "line": "指數在 20 日均線上就做多、跌破就做空，一直跟著趨勢走",
     "rules": ["每天收盤後看加權指數：收盤在 20 日均線之上做多、之下做空，一直在場內。",
               "下一個交易日開盤價調整部位，可以抱過夜；契約總值約總資產 2 倍。",
               "不看模型分數；這是最典型的趨勢跟隨做法。"]},
    {"id": "ft_rev", "kind": "ft", "name": "反彈客", "style": "反轉派・當沖", "mode": "dt", "max": 1,
     "line": "大盤今天漲多了，明天就當沖做空；跌多了就當沖做多",
     "rules": ["加權指數今天漲 1% 以上：下一個交易日開盤做空、收盤平倉；跌 1% 以上：開盤做多、收盤平倉。",
               "其他日子空手，從不抱過夜；契約總值約總資產 2 倍。",
               "不看模型分數；和股票人格「接刀客」同一種想法（漲多會拉回、跌深會反彈）。"]},
]
PBY = {p["id"]: p for p in P}
COMMON = ["只交易微型臺指期貨（每點 10 元），月份用成交量最大、當天不是最後結算日的那個月份，收盤換月。",
          "部位：契約總值約總資產 2 倍（口數無條件捨去）；虧損後槓桿超過 3 倍才減碼回 2 倍。保證金只要契約總值的一成左右，所以不會被追繳。",
          "撮合用期交所日行情的開盤價、收盤價（集合競價），只做一般時段、不做夜盤；每天用結算價計算未實現損益。",
          "費用：手續費每口每邊 20 元、期交稅十萬分之 2。委託在收盤後決定，開盤（8:45）後不改，雲端延遲就不補單。"]


def isnan(x):
    return x is None or x != x


def _recs(D, t):
    return (D.fut.get(t) or {}).get(CID) or []


def _front(D, t):
    """當天交易的月份：成交量最大、結算價不是 0（0＝最後結算日）的那一列。"""
    best = None
    for r in _recs(D, t):
        if not r[6] or not r[4]:
            continue
        if best is None or (r[5] or 0) > (best[5] or 0):
            best = r
    return best


def _row(D, t, month):
    for r in _recs(D, t):
        if r[0] == month:
            return r
    return None


def _cost(px, lots):
    return FEE_LOT * lots, int(round(px * PV * lots * TAX_F))


def _mname(m):
    return "%s %s 年 %d 月" % (CNAME, m[:4], int(m[4:]))


def _new_acct(day):
    return {"kind": "ft", "init": rb.INIT, "cash": rb.INIT, "start": day, "pos": None, "pending": [], "orders": [],
            "trades": [], "eq": [], "seq": 0, "fees": 0, "taxes": 0}


def _oid(a):
    a["seq"] += 1
    return "F%05d" % a["seq"]


def _close(a, day, px, at, why):
    """平倉全部部位，損益記到現金。"""
    p = a["pos"]
    lots = abs(p["q"])
    f, tx = _cost(px, lots)
    pnl = (px - p["px"]) * PV * p["q"]
    a["cash"] += pnl - f - tx
    a["fees"] += f
    a["taxes"] += tx
    net = pnl - f - tx - p["fee_in"]
    base = p["px"] * PV * lots / LEV          # 這筆用掉的資金（契約總值 ÷ 槓桿）
    o = {"id": _oid(a), "sig": day, "made": p.get("exit_made") or p["made"], "c": CID, "n": _mname(p["m"]),
         "side": "S" if p["q"] > 0 else "B", "act": "平倉%s %d 口" % ("多單" if p["q"] > 0 else "空單", lots), "why": why}
    o.update({"fill_day": day, "st": "成交", "px": px, "qty": lots, "fee": f, "tax": tx, "at": "%s %s" % (rb._fmt_day(day), at)})
    a["orders"].append(o)
    a["trades"].append({"c": CID, "n": _mname(p["m"]), "dir": "做多" if p["q"] > 0 else "做空", "qty": lots,
                        "in_day": p["day"], "in_at": p["at"], "in_px": p["px"],
                        "out_day": day, "out_at": "%s %s" % (rb._fmt_day(day), at), "out_px": px,
                        "pnl": round(net), "ret": round(net / base, 5) if base else 0, "why": p.get("why"), "exit_why": why, "made": p["made"]})
    a["pos"] = None


def _reduce(a, day, px, n, at, why):
    """平掉一部分口數（依比例分攤進場成本）。"""
    p = a["pos"]
    if not px or n <= 0:
        return
    if n >= abs(p["q"]):
        _close(a, day, px, at, why)
        return
    sgn = 1 if p["q"] > 0 else -1
    part = dict(p, q=sgn * n, fee_in=p["fee_in"] * n / abs(p["q"]))
    p["fee_in"] -= part["fee_in"]
    p["q"] -= sgn * n
    keep, a["pos"] = p, part
    _close(a, day, px, at, why)
    a["pos"] = keep


def _open(a, day, month, q, px, at, o):
    lots = abs(q)
    f, tx = _cost(px, lots)
    a["cash"] -= f + tx
    a["fees"] += f
    a["taxes"] += tx
    a["pos"] = {"m": month, "q": q, "px": px, "mark": px, "day": day, "at": "%s %s" % (rb._fmt_day(day), at),
                "fee_in": f + tx, "why": o.get("why"), "made": o["made"]}
    oo = dict(o, c=CID, n=_mname(month), side="B" if q > 0 else "S", act="%s %d 口" % ("做多" if q > 0 else "做空", lots))
    oo.update({"fill_day": day, "st": "成交", "px": px, "qty": lots, "fee": f, "tax": tx, "at": "%s %s" % (rb._fmt_day(day), at)})
    a["orders"].append(oo)


def _settle(pp, a, D, t):
    """結算第 t 個交易日：開盤依委託調整、收盤（當沖平倉、換月）、用結算價計價。"""
    day = D.days[t]
    pend, a["pending"] = a["pending"], []
    for o in pend:
        if o["made"] >= "%s %s" % (rb._fmt_day(day), OPEN_AT):
            a["orders"].append(dict(o, fill_day=day, st="沒有下單（雲端更新延遲，開盤前沒來得及送出）"))
            continue
        tgt = o["tgt"]
        cur = a["pos"]
        fr = _front(D, t)
        if cur and (tgt == 0 or (tgt > 0) != (cur["q"] > 0) or cur["m"] != (fr[0] if fr else cur["m"])):
            r = _row(D, t, cur["m"])
            if r and r[1]:
                same = tgt and (tgt > 0) == (cur["q"] > 0)
                _close(a, day, r[1], OPEN_AT, "換月（%s 月轉 %s 月）" % (cur["m"][4:], fr[0][4:]) if same and fr else
                       (o.get("exit_why") or "訊號改變"))
            cur = a["pos"]
        if tgt == 0:
            if not cur:
                a["orders"].append(dict(o, fill_day=day, st="空手（沒有訊號）"))
            continue
        if not fr or not fr[1]:
            a["orders"].append(dict(o, fill_day=day, st="沒有成交（當天沒有行情）"))
            continue
        if cur:
            if cur["q"] == tgt:
                continue
            if abs(tgt) < abs(cur["q"]):            # 減碼（虧損後槓桿超過 3 倍）：平掉多出來的口數
                _reduce(a, day, fr[1] if cur["m"] == fr[0] else (_row(D, t, cur["m"]) or [0, 0])[1], abs(cur["q"]) - abs(tgt), OPEN_AT, "減碼（槓桿太高）")
                continue
            # 加碼：同方向、同月份，只補差額
            add = tgt - cur["q"]
            f, tx = _cost(fr[1], abs(add))
            a["cash"] -= f + tx
            a["fees"] += f
            a["taxes"] += tx
            cur["px"] = (cur["px"] * cur["q"] + fr[1] * add) / tgt
            cur["q"] = tgt
            cur["fee_in"] += f + tx
            oo = dict(o, c=CID, n=_mname(fr[0]), side="B" if add > 0 else "S", act="加碼%s %d 口" % ("做多" if add > 0 else "做空", abs(add)))
            oo.update({"fill_day": day, "st": "成交", "px": fr[1], "qty": abs(add), "fee": f, "tax": tx, "at": "%s %s" % (rb._fmt_day(day), OPEN_AT)})
            a["orders"].append(oo)
            continue
        _open(a, day, fr[0], tgt, fr[1], OPEN_AT, o)
    # 收盤
    cur = a["pos"]
    if cur:
        r = _row(D, t, cur["m"])
        if pp["mode"] == "dt":
            if r and r[4]:
                _close(a, day, r[4], CLOSE_AT, "當沖收盤平倉")
        else:
            fr = _front(D, t)
            if fr and fr[0] != cur["m"] and r and r[4] and fr[4]:
                q, why, made = cur["q"], cur.get("why"), cur["made"]
                _close(a, day, r[4], CLOSE_AT, "換月（%s 月轉 %s 月）" % (cur["m"][4:], fr[0][4:]))
                _open(a, day, fr[0], q, fr[4], CLOSE_AT, {"id": _oid(a), "sig": day, "made": made, "why": why})
                cur = a["pos"]
                r = fr
            if cur and r:
                mk = r[6] or r[4]
                if mk:
                    cur["mark"] = mk


def _equity(a):
    p = a["pos"]
    return a["cash"] + ((p["mark"] - p["px"]) * PV * p["q"] if p else 0)


def _signal(pid, D, t, mscore):
    """回傳 (方向 1／-1／0, 理由)。"""
    tx = D.mkt["taiex"]
    if pid == "ft_model":
        if mscore is None:
            return 0, "沒有大盤模型分數"
        if mscore >= 55:
            return 1, "大盤模型短期分數 %.0f（看漲）" % mscore
        if mscore <= 45:
            return -1, "大盤模型短期分數 %.0f（看跌）" % mscore
        return 0, "大盤模型短期分數 %.0f（沒有明確方向）" % mscore
    if pid == "ft_trend":
        m20 = ar._sma(tx, 20, t)
        if isnan(m20) or isnan(tx[t]):
            return 0, "資料不足"
        return (1, "加權指數 %.0f 在 20 日均線 %.0f 之上" % (tx[t], m20)) if tx[t] >= m20 else \
            (-1, "加權指數 %.0f 在 20 日均線 %.0f 之下" % (tx[t], m20))
    if pid == "ft_rev":
        if t < 1 or isnan(tx[t]) or isnan(tx[t - 1]) or not tx[t - 1]:
            return 0, "資料不足"
        r = tx[t] / tx[t - 1] - 1
        if r >= 0.01:
            return -1, "加權指數今天漲 %.1f%%，賭明天拉回" % (r * 100)
        if r <= -0.01:
            return 1, "加權指數今天跌 %.1f%%，賭明天反彈" % (-r * 100)
        return 0, "加權指數今天漲跌 %.1f%%，不到 1%%" % (r * 100)
    return 0, ""


def _plan(pp, a, D, t, mscore, made):
    d, why = _signal(pp["id"], D, t, mscore)
    fr = _front(D, t)
    lots = int(_equity(a) * LEV // (fr[4] * PV)) if fr and fr[4] else 0
    tgt = d * lots
    cur = a["pos"]
    exit_why = None
    if cur and (tgt == 0 or (tgt > 0) != (cur["q"] > 0)):
        exit_why = "訊號改變：" + why
    if cur and tgt and (tgt > 0) == (cur["q"] > 0) and abs(tgt) <= abs(cur["q"]) <= 1.5 * abs(tgt):
        tgt = cur["q"]                       # 同方向、口數沒有變多（槓桿在 3 倍內）就維持，不多付成本
    if cur:
        cur["exit_made"] = made
    if pp["mode"] == "dt" and tgt == 0:
        return [{"id": _oid(a), "sig": D.days[t], "made": made, "tgt": 0, "why": why, "plan": "下一個交易日空手"}]
    plan = ("開盤%s %d 口、收盤平倉" % ("做多" if tgt > 0 else "做空", abs(tgt)) if pp["mode"] == "dt" else
            "維持%s %d 口" % ("多單" if tgt > 0 else "空單", abs(tgt)) if cur and tgt == cur["q"] else
            "開盤減碼為%s %d 口（槓桿太高）" % ("多單" if tgt > 0 else "空單", abs(tgt)) if cur and tgt and (tgt > 0) == (cur["q"] > 0) and abs(tgt) < abs(cur["q"]) else
            "開盤平倉、空手" if tgt == 0 else
            "開盤調整為%s %d 口" % ("多單" if tgt > 0 else "空單", abs(tgt)))
    return [{"id": _oid(a), "sig": D.days[t], "made": made, "tgt": tgt, "why": why, "exit_why": exit_why, "plan": plan,
             "n": _mname(fr[0]) if fr else CNAME, "act": plan}]


# ====================================================================== 主程式

def run(D, res, mscore):
    if not getattr(D, "fut", None) or not _front(D, D.T - 1):
        return None
    st = read_json(PATH, None)
    last = D.T - 1
    day = D.days[last]
    now = now_tw()
    if not st:
        st = {"ver": 1, "start": day, "last": None, "acct": {}}
    A = st["acct"]
    for pp in P:
        if pp["id"] not in A:
            A[pp["id"]] = _new_acct(day)
    tx = D.mkt["taiex"]
    if st["last"] and st["last"] > day:
        return None
    if st["last"] and st["last"] in D.days and st["last"] < day:
        for t in range(D.days.index(st["last"]) + 1, last + 1):
            for pp in P:
                a = A[pp["id"]]
                _settle(pp, a, D, t)
                a["eq"].append([D.days[t], round(_equity(a)), None if isnan(tx[t]) else round(tx[t], 2)])
        st["last"] = day
    elif not st["last"]:
        st["last"] = day
    _reviews(st, D)
    for pp in P:
        a = A[pp["id"]]
        if not a["eq"]:
            a["eq"].append([day, a["init"], None if isnan(tx[last]) else round(tx[last], 2)])
    locked = st.get("plan_day") == day and now.strftime("%Y%m%d") > day and now.weekday() < 5 and now.strftime("%H:%M") >= OPEN_AT
    if not locked:
        made = now.strftime("%Y-%m-%d %H:%M")
        late = now.strftime("%Y%m%d") > day and now.weekday() < 5 and now.strftime("%H:%M") >= OPEN_AT
        for pp in P:
            a = A[pp["id"]]
            a["pending"] = [] if late else _plan(pp, a, D, last, mscore, made)
        st["plan_note"] = "這份收盤資料到 %s 才分析完成，來不及在下一個交易日開盤前調整部位" % made if late else None
        st["plan_day"] = day
    for a in A.values():
        a["orders"] = a["orders"][-KEEP:]
        a["trades"] = a["trades"][-KEEP:]
    write_json(PATH, st)
    out = summary(st)
    write_json(os.path.join(RESULTS, "farena.json"), out)
    return out


def _reviews(st, D):
    """每週第一次執行時寫週記（沿用 arena._review；當沖人格當作當沖帳戶、波段當作短線帳戶）。"""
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
        lst.append(ar._review(dict(pp, kind="dt" if pp["mode"] == "dt" else "st"), a, D, wk, upto))
        rv[pp["id"]] = lst[-26:]
    st["rev_week"] = wk_now


def summary(st):
    out = {"start": st["start"], "day": st["last"], "plan_day": st.get("plan_day"), "plan_note": st.get("plan_note"),
           "generated": now_tw().strftime("%Y-%m-%d %H:%M"), "common": COMMON, "p": []}
    for pp in P:
        a = st["acct"][pp["id"]]
        p = a["pos"]
        pos = []
        if p:
            up = (p["mark"] - p["px"]) * PV * p["q"]
            base = p["px"] * PV * abs(p["q"]) / LEV
            pos.append({"c": CID, "n": _mname(p["m"]), "d": "%s %d 口" % ("做多" if p["q"] > 0 else "做空", abs(p["q"])),
                        "qty": abs(p["q"]), "px": p["px"], "last": p["mark"], "mv": round(p["mark"] * PV * abs(p["q"])),
                        "upnl": round(up), "uret": round(up / base, 5) if base else 0, "at": p["at"], "held": 0, "day": p["day"]})
        pend = [{"c": CID, "n": o.get("n") or CNAME, "d": o.get("act") or o.get("plan"), "side": "B" if (o.get("tgt") or 0) > 0 else "S",
                 "why": o.get("why"), "plan": o.get("plan"), "tgt": o.get("tgt")} for o in a["pending"]]
        a2 = dict(a, pos=[])
        s = rb._stats(a2, None)
        s["equity"] = round(_equity(a)) if not a["eq"] else a["eq"][-1][1]
        s["ret"] = round(s["equity"] / a["init"] - 1, 5)
        s["cash"] = round(a["cash"])
        s["today_n"] = sum(1 for tr in a["trades"] if tr["out_day"] == st["last"])
        s["today_pnl"] = sum(tr["pnl"] for tr in a["trades"] if tr["out_day"] == st["last"])
        out["p"].append({k: pp[k] for k in ("id", "kind", "name", "style", "max", "line", "rules")} | {"changes": CHANGES.get(pp["id"], []),
            "mode": pp["mode"], "start": a["start"], "stats": s, "pos": pos, "pending": pend,
            "rev": (st.get("rev") or {}).get(pp["id"], [])[::-1],
            "trades": a["trades"][-200:][::-1], "orders": a["orders"][-200:][::-1], "eq": a["eq"][-500:]})
    return out


def backtest(D, mscore_of, t0):
    """研究用：從第 t0 天起照同樣規則跑一遍（不寫檔），回傳每個人格的帳戶。mscore_of(t)->分數或 None。"""
    A = {pp["id"]: _new_acct(D.days[t0]) for pp in P}
    for t in range(t0, D.T):
        for pp in P:
            a = A[pp["id"]]
            if t > t0:
                _settle(pp, a, D, t)
            a["eq"].append([D.days[t], round(_equity(a)), D.mkt["taiex"][t]])
            a["pending"] = _plan(pp, a, D, t, mscore_of(t), "0000-00-00 00:00")
    return A
