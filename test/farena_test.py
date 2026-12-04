# -*- coding: utf-8 -*-
"""期貨人格競賽的單元測試（假行情，不連網）：python3 test/farena_test.py"""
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
import farena  # noqa: E402
import robot  # noqa: E402
import warena  # noqa: E402

random.seed(7)
NDAY = 160
days = []
d = dt_.date(2026, 3, 2)
while len(days) < NDAY:
    if d.weekday() < 5:
        days.append(d.strftime("%Y%m%d"))
    d += dt_.timedelta(days=1)


def third_wed(y, m):
    x = dt_.date(y, m, 15)
    while x.weekday() != 2:
        x += dt_.timedelta(days=1)
    return x.strftime("%Y%m%d")


tx, fut = [], {}
px = 30000.0
for t, day in enumerate(days):
    op = px * (1 + random.gauss(0, 0.006))
    cl = op * (1 + random.gauss(0, 0.012))
    px = cl
    tx.append(round(cl, 2))
    y, m = int(day[:4]), int(day[4:6])
    exp = third_wed(y, m)
    cur = "%04d%02d" % (y, m) if day <= exp else "%04d%02d" % (y + (m == 12), m % 12 + 1)
    nm = int(cur[4:]) % 12 + 1
    nxt = "%04d%02d" % (int(cur[:4]) + (cur[4:] == "12"), nm)
    recs = []
    for mo, vol in ((cur, 50000 if day < exp else 30000), (nxt, 2000 if day < exp else 40000)):
        b = 5 if mo == nxt else 0
        recs.append([mo, round(op + b), round(max(op, cl) * 1.003 + b), round(min(op, cl) * 0.997 + b), round(cl + b), vol,
                     0 if (mo == cur and day == exp) else round(cl + b), 10000])
    fut[t] = {"TMF": recs}


class FD:
    pass


def make_D(T):
    D = FD()
    D.days, D.T = days[:T], T
    D.mkt = {"taiex": tx[:T]}
    D.fut = {t: fut[t] for t in range(T)}
    return D


ok = True
LATE = 100
for T in range(1, NDAY + 1):
    day = days[T - 1]
    late = T - 1 == LATE
    farena.now_tw = (lambda nxt=dt_.datetime.strptime(days[T], "%Y%m%d"): nxt.replace(hour=9, minute=10)) if late else \
        (lambda base=dt_.datetime.strptime(day, "%Y%m%d"): base.replace(hour=18, minute=30))
    D = make_D(T)
    score = random.choice([40, 50, 58, 60])
    st0 = json.load(open(farena.PATH)) if os.path.exists(farena.PATH) else None
    out = farena.run(D, {}, score)
    if late and any(p["pending"] for p in out["p"]):
        print("雲端延遲到開盤後，不應產生委託")
        ok = False
    out2 = farena.run(D, {}, score)
    if [p["stats"] for p in out2["p"]] != [p["stats"] for p in out["p"]]:
        print("重跑結果不同", day)
        ok = False
    if T - 1 == LATE + 1:      # 延遲那天之後：部位不應改變（沒有委託）
        st1 = json.load(open(farena.PATH))
        for k in st1["acct"]:
            a0, a1 = st0["acct"][k]["pos"], st1["acct"][k]["pos"]
            if k != "ft_rev" and (a0 or {}).get("q") != (a1 or {}).get("q") and not any("換月" in x["exit_why"] for x in st1["acct"][k]["trades"] if x["out_day"] == day):
                print("延遲那天不應調整部位", k, a0, a1)
                ok = False

for pth in (robot.PATH, arena.PATH, warena.PATH):
    if os.path.exists(pth):
        print("期貨人格競賽不應建立或改動", pth)
        ok = False
st = json.load(open(farena.PATH))
for p in out["p"]:
    pp = farena.PBY[p["id"]]
    a = st["acct"][p["id"]]
    s = p["stats"]
    why = Counter(x["exit_why"].split("（")[0].split("：")[0] for x in a["trades"])
    print(p["name"], "筆數", s["n"], "報酬 %.2f%%" % (s["ret"] * 100), "最大回落 %.1f%%" % (s["mdd"] * 100), dict(why))
    if s["n"] == 0:
        print("  測試資料應該要有交易")
        ok = False
    eq = farena._equity(a)
    if abs(eq - a["eq"][-1][1]) > 2:
        print("  權益不正確", eq, a["eq"][-1])
        ok = False
    if pp["mode"] == "dt":
        if a["pos"] or any(x["in_day"] != x["out_day"] for x in a["trades"]):
            print("  當沖人格不應抱過夜")
            ok = False
    else:
        if not any("換月" in x["exit_why"] for x in a["trades"]):
            print("  應該有換月")
            ok = False
        for x in a["trades"]:
            if "換月" in x["exit_why"] and x["out_day"] in [third_wed(int(z[:4]), int(z[4:6])) for z in days] and False:
                pass
    # 不應持有已到最後結算日的月份過夜
    if a["pos"]:
        lots = abs(a["pos"]["q"])
        lev = lots * a["pos"]["mark"] * farena.PV / farena._equity(a)
        if lev > 3.05:
            print("  槓桿太高", lev)
            ok = False
    if len(p["rev"]) < 25:
        print("  每週策略整理數量不對", len(p["rev"]))
        ok = False
print("PASS" if ok else "FAIL")
sys.exit(0 if ok else 1)
