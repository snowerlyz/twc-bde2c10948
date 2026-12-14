# -*- coding: utf-8 -*-
"""盤中行情收集（2026-12-14 起試跑，使用者要求「當沖能不能針對盤中操作」）。

盤中規則（盤中進場、停損停利、收盤前平倉）沒有歷史盤中行情就無法回測，所以先收集：
盤中每次執行抓一次「成交金額前 300 名的股票＋機器人與人格競賽的委託／庫存股票＋加權指數」的即時行情，
一行一筆附加到 <資料夾>/YYYYMMDD.jsonl（工作流程會壓縮後存到 ticks 分支，每天一個檔，保留歷史）。

每行：{"ts": "HH:MM:SS"（抓取時間）, "x": [加權指數, 昨收] , "q": {代號: [成交價, 開盤, 最高, 最低, 累計成交量(張), 行情時間]}}
只用來累積資料、日後回測；不影響任何帳戶。

用法：python app/tick_collect.py <資料夾> [robot.json] [arena.json]
"""
import gzip
import json
import os
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import robot_live as RL  # noqa: E402

TOP = 300


def _git_json(path):
    try:
        raw = subprocess.run(["git", "show", "origin/data:" + path], capture_output=True, check=True).stdout
        return json.loads(gzip.decompress(raw) if path.endswith(".gz") else raw)
    except Exception:
        return None


def universe(folder):
    """成交金額前 TOP 名（用 data 分支最新一天的收盤資料），同一天只算一次。"""
    cache = os.path.join(folder, "universe.json")
    if os.path.exists(cache):
        with open(cache, encoding="utf-8") as f:
            return json.load(f)
    rows, mkt = [], {}
    for part, m in (("twse_px", "tse"), ("tpex_px", "otc")):
        try:
            ls = subprocess.run(["git", "ls-tree", "--name-only", "origin/data", "db/parts/%s/" % part],
                                capture_output=True, check=True, text=True).stdout.split()
        except Exception:
            ls = []
        if not ls:
            continue
        j = _git_json(sorted(ls)[-1]) or {}
        for c, r in (j.get("px") or {}).items():
            if not (len(c) == 4 and c.isdigit()) or c.startswith("00"):
                continue
            val = (r + [None] * 7)[5] or 0
            rows.append((-val, c))
            mkt[c] = m
    rows.sort()
    u = {"codes": [c for _, c in rows[:TOP]], "mkt": mkt}
    with open(cache, "w", encoding="utf-8") as f:
        json.dump(u, f)
    return u


def main(folder, robot_path=None, arena_path=None):
    os.makedirs(folder, exist_ok=True)
    now = RL.now_tw()
    hm = now.strftime("%H:%M")
    if hm < "08:59" or hm > "13:36" or now.weekday() >= 5:
        print("不在盤中，不收集")
        return None
    u = universe(folder)
    codes = set(u["codes"])
    mkt = dict(u["mkt"])
    for p in (robot_path, arena_path):
        if p and os.path.exists(p):
            try:
                with open(p, encoding="utf-8") as f:
                    st = json.load(f)
                codes |= set(RL.codes_of(st))
                mkt.update(st.get("mkt") or {})
            except Exception:
                pass
    qf = RL.Quotes()
    try:
        q = qf.mis(sorted(codes), mkt)
    except Exception as e:
        print("證交所行情失敗：%s" % e)
        q = {}
    day = now.strftime("%Y%m%d")
    out = {}
    for c, x in q.items():
        if x.get("d") and x["d"] != day:      # 不是今天的行情（休市）就不存
            continue
        out[c] = [x.get("last"), x.get("o"), x.get("h"), x.get("l"), x.get("v"), x.get("t")]
    tx = None
    try:
        j = qf._get(RL.MIS % ("tse_t00.tw", int(time.time() * 1000)), "https://mis.twse.com.tw/stock/fibest.jsp")
        x = (j.get("msgArray") or [{}])[0]
        if (x.get("d") or day) == day:
            tx = [RL._f(x.get("z")), RL._f(x.get("y"))]
    except Exception:
        pass
    if not out and not tx:
        print("沒有今天的行情，不寫入")
        return None
    line = {"ts": now.strftime("%H:%M:%S"), "x": tx, "q": out}
    with open(os.path.join(folder, day + ".jsonl"), "a", encoding="utf-8") as f:
        f.write(json.dumps(line, ensure_ascii=False, separators=(",", ":")) + "\n")
    print("盤中行情 %d/%d 檔" % (len(out), len(codes)))
    return line


if __name__ == "__main__":
    main(*sys.argv[1:])
