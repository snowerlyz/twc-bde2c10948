# -*- coding: utf-8 -*-
"""權證人格競賽的單元測試（假行情＋假權證行情，不連網）：python3 test/warena_test.py"""
import datetime as dt_
import json
import os
import random
import sys
import tempfile
from collections import Counter

os.environ["TWC_DATA"] = tempfile.mkdtemp()
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app"))
import arena  # noqa: E402
import robot  # noqa: E402
import warena  # noqa: E402
from util import write_json  # noqa: E402

random.seed(5)
NDAY = 120
days = []
d = dt_.date(2026, 6, 1)
while len(days) < NDAY:
    if d.weekday() < 5:
        days.append(d.strftime("%Y%m%d"))
    d += dt_.timedelta(days=1)
codes = ["%04d" % (2101 + i) for i in range(40)]
raw = {}
for j, c in enumerate(codes):
    px, o, cl, ref, hi, lo, v, val = 50.0, [], [], [], [], [], [], []
    for t in range(NDAY):
        ref.append(px)
        op = px * (1 + random.uniform(-0.02, 0.02))
        r = random.uniform(-0.05, 0.05)
        if random.random() < 0.08:
            r = random.choice([0.08, -0.08, 0.1, -0.1])
        px = min(max(op * (1 + r), ref[-1] * 0.9), ref[-1] * 1.1)
        o.append(round(op, 2))
        cl.append(round(px, 2))
        hi.append(round(max(op, px) * 1.005, 2))
        lo.append(round(min(op, px) * 0.995, 2))
        q = random.uniform(1e6, 3e6) * (3 if abs(r) > 0.04 else 1)
        v.append(q)
        val.append(q * px)
    raw[c] = {"o": o, "c": cl, "ref": ref, "h": hi, "l": lo, "v": v, "val": val}

LAST = "20271231"               # 權證最後交易日（測試期間都還沒到）
SHORT = days[60]                # 這檔權證 60 天後到期（測試「剩 20 天先賣」與到期結算）


def snapshot(t, gap_bid):
    w, wmap = {}, {}
    for c in codes:
        S = raw[c]["c"][t]
        for typ in "CP":
            for k, (K, last) in enumerate([(50.0, LAST), (52.0, SHORT)]):
                code = "%s%s%d" % (c, typ, k)
                if last < days[t]:
                    continue
                intr = max(0.0, (S - K) if typ == "C" else (K - S)) * 0.1
                P = round(intr + 0.4, 2)
                b, a = round(P * 0.99, 2), P
                if gap_bid and k == 0 and typ == "C" and int(c) % 3 == 0:
                    b = a = None                # 沒有報價：買不到、賣不掉
                w[code] = {"n": "權%s%s%d" % (c, typ, k), "t": typ, "u": c, "k": K, "r": 0.1, "last": last, "c": P, "b": b, "a": a, "v": 1000, "s": S}
                dl = (dt_.date(int(last[:4]), int(last[4:6]), int(last[6:])) - dt_.date(int(days[t][:4]), int(days[t][4:6]), int(days[t][6:]))).days
                if b:
                    wmap.setdefault(c, {"calls": [], "puts": []})["calls" if typ == "C" else "puts"].append(
                        {"c": code, "n": w[code]["n"], "b": b, "a": a, "spread": (a - b) / a, "days": dl, "lev": 5.0, "q": 80 - k})
    return w, wmap


class FD:
    pass


def make_D(T):
    D = FD()
    D.days, D.T, D.codes = days[:T], T, codes
    D.names = {c: "股" + c for c in codes}
    D.raw = {c: {k: x[:T] for k, x in s.items()} for c, s in raw.items()}
    D.mkt = {"taiex": [20000 + 10 * t for t in range(T)]}
    return D


def signals(T):
    rnd = random.Random(T)
    stocks = [{"c": c, "n": "股" + c, "ra": rnd.choice("BbNNSs") + rnd.choice("bNs") + rnd.choice("BbNS"), "s": [50, 50, 60]} for c in codes]
    res = {"_recs": {c: {"hs": {"short": {"pb": rnd.random()}}} for c in codes}}
    return stocks, res


ok = True
MISS = 50     # 雲端漏跑：這天沒有執行
STALE = 80    # 權證行情是舊的
LATE = 90     # 雲端延遲到隔天 13:00 之後
for T in range(1, NDAY + 1):
    if T - 1 == MISS:
        continue
    day = days[T - 1]
    base = dt_.datetime.strptime(day, "%Y%m%d")
    late = T - 1 == LATE
    warena.now_tw = (lambda nxt=dt_.datetime.strptime(days[T], "%Y%m%d"): nxt.replace(hour=13, minute=20)) if late else \
        (lambda base=base: base.replace(hour=18, minute=30))
    w, wmap = snapshot(T - 1, T % 7 == 0)
    write_json(warena.SNAP, {"day": days[T - 2] if T - 1 == STALE else day, "w": w}, gz=True)
    D = make_D(T)
    stocks, res = signals(T)
    out = warena.run(D, res, stocks, wmap)
    if out is None:
        print("不應回傳 None", day)
        ok = False
        break
    if late and any(o["side"] == "B" for p in out["p"] for o in p["pending"]):
        print("雲端延遲到 13:00 後，不應產生買進委託")
        ok = False
    if T - 1 == STALE and (out["plan_note"] is None or any(p["pending"] for p in out["p"])):
        print("權證行情不是當天的，不應產生委託")
        ok = False
    out2 = warena.run(D, res, stocks, wmap)
    if [p["stats"] for p in out2["p"]] != [p["stats"] for p in out["p"]]:
        print("重跑結果不同", day)
        ok = False

for pth in (robot.PATH, arena.PATH):
    if os.path.exists(pth):
        print("權證人格競賽不應建立或改動", pth)
        ok = False
st = json.load(open(warena.PATH))
miss = Counter()
for p in out["p"]:
    pp = warena.PBY[p["id"]]
    a = st["acct"][p["id"]]
    s = p["stats"]
    ins = Counter(tr["in_day"] for tr in a["trades"])
    for o in a["orders"]:
        if o.get("st", "").startswith("沒有"):
            miss[o["st"]] += 1
    print(p["name"], "筆數", s["n"], "報酬 %.2f%%" % (s["ret"] * 100), "每天最多", max(ins.values()) if ins else 0, "持有", len(a["pos"]))
    if ins and max(ins.values()) > pp["max"]:
        print("  一天成交超過上限", pp["max"])
        ok = False
    if s["n"] == 0:
        print("  測試資料應該要有交易")
        ok = False
    if any(x["qty"] % 1000 for x in a["pos"]) or any(x["qty"] % 1000 for x in a["trades"]):
        print("  應以張為單位")
        ok = False
    eq = s["cash"] + sum(x["qty"] * x["last"] for x in a["pos"])
    if abs(eq - s["equity"]) > 2 or s["cash"] < -1:
        print("  權益或現金不正確", eq, s["equity"], s["cash"])
        ok = False
    for tr in a["trades"]:
        gap = days.index(tr["out_day"]) - days.index(tr["in_day"])
        if "抱滿" in tr["exit_why"] and gap < pp["hold"] + 1 and not any(days.index(tr["in_day"]) <= z <= days.index(tr["out_day"]) for z in (MISS, STALE)):
            print("  持有天數錯誤", tr["in_day"], tr["out_day"], tr["exit_why"])
            ok = False
        if gap > pp["hold"] + 8:
            print("  持有太久", tr["in_day"], tr["out_day"], tr["exit_why"])
            ok = False
    for x in a["pos"]:
        if x["c"].endswith("1") and days[-1] > SHORT:
            print("  已到期的權證還在庫存", x["c"])
            ok = False
    print("  出場原因", dict(Counter(tr["exit_why"].split("（")[0] for tr in a["trades"])))
    if len(p["rev"]) < 15:
        print("  每週策略整理數量不對", len(p["rev"]))
        ok = False
print("沒成交原因", dict(miss))
if not out["p"][0]["pos"]:
    print("最後一天應該還有庫存")
    ok = False
if warena._exit_rule(warena.PBY["wt_rev"], {"last": 1.0, "px": 1.0, "held": 1, "days_left": 15}) is None or \
        warena._exit_rule(warena.PBY["wt_rev"], {"last": 0.6, "px": 1.0, "held": 1, "days_left": 90}) is None or \
        warena._exit_rule(warena.PBY["wt_rev"], {"last": 1.0, "px": 1.0, "held": 1, "days_left": 90}) is not None:
    print("出場規則（快到期、停損）不對")
    ok = False
if not any("買不到" in k for k in miss) or not any("漏跑" in k for k in miss):
    print("測試應涵蓋：沒有賣價買不到、雲端漏跑")
    ok = False
print("PASS" if ok else "FAIL")
sys.exit(0 if ok else 1)
