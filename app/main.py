# -*- coding: utf-8 -*-
"""台股羅盤 主程式

  python main.py serve      啟動網頁（預設 http://localhost:8787），並在背景自動補資料
  python main.py update     抓取最新資料並重新分析（給每日排程用）
  python main.py analyze    只重新分析，不抓資料
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import json
import threading
import time
import traceback

from util import DB, RESULTS, log, now_tw, read_json, write_json, LOGS

RESULT_VERSION = 2
STATUS_PATH = os.path.join(RESULTS, "status.json")
LOCK_PATH = os.path.join(DB, "update.lock")
_status_lock = threading.Lock()
_status = {"state": "idle"}


def set_status(**kw):
    with _status_lock:
        _status.update(kw)
        _status["at"] = now_tw().strftime("%Y-%m-%d %H:%M:%S")
        snap = dict(_status)
    try:
        write_json(STATUS_PATH, snap)
    except Exception:
        pass


def get_status():
    s = read_json(STATUS_PATH, {}) or {}
    return s


def _pid_alive(pid):
    """檢查上次更新的程式是否還在執行（視窗被關掉時，舊的鎖不應擋住新的更新）。"""
    try:
        pid = int(pid)
    except (TypeError, ValueError):
        return False
    if pid == os.getpid():
        return True
    if os.name == "nt":
        try:
            import ctypes
            k = ctypes.windll.kernel32
            h = k.OpenProcess(0x1000, False, pid)
            if not h:
                return False
            code = ctypes.c_ulong()
            k.GetExitCodeProcess(h, ctypes.byref(code))
            k.CloseHandle(h)
            return code.value == 259
        except Exception:
            return True
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


def _acquire_lock():
    if os.path.exists(LOCK_PATH):
        try:
            age = time.time() - os.path.getmtime(LOCK_PATH)
            with open(LOCK_PATH) as f:
                pid = f.read().strip()
        except OSError:
            age, pid = 0, None
        if age < 3 * 3600 and _pid_alive(pid):
            return False
    with open(LOCK_PATH, "w") as f:
        f.write(str(os.getpid()))
    return True


def _touch_lock():
    try:
        os.utime(LOCK_PATH, None)
    except OSError:
        pass


def _release_lock():
    try:
        os.remove(LOCK_PATH)
    except OSError:
        pass


def _missing_otc(D):
    """最新交易日證交所行情已有、上櫃行情檔卻不存在（抓取失敗）。"""
    try:
        from collector import part_path
        d = D.days[-1]
        return os.path.exists(part_path("twse_px", d)) and not os.path.exists(part_path("tpex_px", d))
    except Exception:
        return False


def _keep_results(mod, name, summ):
    """不結算時，照現有帳戶狀態寫出網頁資料（不改 db 裡的帳戶）。"""
    st = read_json(mod.PATH, None)
    if st:
        write_json(os.path.join(RESULTS, name + ".json"), summ(st))


def analyze(prog=None):
    # 每次分析都重新載入程式，更新程式檔後不必重開台股羅盤
    import importlib
    import engine as _e
    import derivs as _d
    import daytrade as _dt
    importlib.reload(_e)
    importlib.reload(_d)
    importlib.reload(_dt)
    from engine import run_engine, stock_detail, HN, ENGINE_VERSION
    from derivs import evaluate_warrants, evaluate_futures, hist_vol

    res, D, A_all = run_engine(prog)
    stocks = res["stocks"]
    try:
        dt, dt_scores = _dt.run(D, A_all, (lambda m: prog.set(msg=m)) if prog else None)
    except Exception as e:
        log("當沖模型失敗：%s\n%s" % (e, traceback.format_exc()))
        dt, dt_scores = None, {}
    for r in stocks:
        if r["c"] in dt_scores:
            r["dt"] = dt_scores[r["c"]]
    # 類股、國際股市、消息影響、盤後報告
    try:
        import sector as _sec
        importlib.reload(_sec)
        if prog:
            prog.set(msg="分析類股與國際股市")
        sec_res, glob_res, report = _sec.build(D, A_all, res, stocks, dt)
        write_json(os.path.join(RESULTS, "sectors.json"), sec_res)
        write_json(os.path.join(RESULTS, "global.json"), glob_res)
        write_json(os.path.join(RESULTS, "report.json"), report)
    except Exception as e:
        sec_res = None
        log("類股／國際分析失敗：%s\n%s" % (e, traceback.format_exc()))
    # 前瞻實測先對答案（只用以前存的預測），讓買賣建議能依真實準確度把關
    live = None
    try:
        import predlog as _pl
        importlib.reload(_pl)
        live = _pl.evaluate(D, A_all)
    except Exception as e:
        log("前瞻實測失敗：%s\n%s" % (e, traceback.format_exc()))
    # 買賣建議（只在實測有效的地方才建議；門檻每天依實測自動挑；準確度不合格自動改中立）
    recs = None
    try:
        import rec as _rec
        importlib.reload(_rec)
        if prog:
            prog.set(msg="產生買賣建議")
        tpath = os.path.join(DB, "tuning.json")
        tun_all = read_json(tpath, {}) or {}
        recs, tun = _rec.build(D, A_all, res, stocks, tun_all, live)
        tun_all = read_json(tpath, {}) or {}
        tun_all["rec"] = tun
        write_json(tpath, tun_all)
        write_json(os.path.join(RESULTS, "recs.json"), recs)
    except Exception as e:
        log("買賣建議失敗：%s\n%s" % (e, traceback.format_exc()))
    # 大跌風險（加權指數）與每檔和大盤的連動
    risk_out = None
    try:
        import risk as _rk
        importlib.reload(_rk)
        risk_out, beta = _rk.build(D, A_all, D.codes)
        for r in stocks:
            if r["c"] in beta:
                r["be"] = beta[r["c"]]
    except Exception as e:
        log("大跌風險失敗：%s\n%s" % (e, traceback.format_exc()))
    # 大跌之後：剛急跌時，歷史上同級急跌之後怎麼走、各種應對方式的結果
    crash_out = None
    try:
        import crash as _cr
        importlib.reload(_cr)
        crash_out = _cr.build(D)
    except Exception as e:
        log("大跌之後失敗：%s\n%s" % (e, traceback.format_exc()))
    # 法規與重大消息（限空令、重大企業消息等；事件庫 app/events.json）
    events_out = None
    try:
        import events as _ev
        importlib.reload(_ev)
        events_out = _ev.build(D)
    except Exception as e:
        log("法規與重大消息失敗：%s\n%s" % (e, traceback.format_exc()))
    # 國內外情勢與今日盤勢一句話（開盤前依隔夜美股與大跌風險）
    try:
        import situ as _si
        importlib.reload(_si)
        si = _si.build(D, risk_out, crash_out)
        write_json(os.path.join(RESULTS, "situ.json"), si)
        write_json(os.path.join(DB, "brief.json"), si.get("brief") or {})
    except Exception as e:
        log("國內外情勢失敗：%s\n%s" % (e, traceback.format_exc()))
    # 前瞻實測：存下今天的預測，並替以前存的預測對答案
    try:
        import predlog as _pl
        importlib.reload(_pl)
        _pl.save(D, res, stocks, dt, (sec_res or {}).get("sectors"), recs, risk_out)
        write_json(os.path.join(RESULTS, "live.json"), live if live is not None else _pl.evaluate(D, A_all))
    except Exception as e:
        log("前瞻實測失敗：%s\n%s" % (e, traceback.format_exc()))
    # 2026-12-18：最新交易日證交所行情有了、上櫃行情卻沒抓到時，股票帳戶（機器人、股票與權證人格）這次先不結算，
    # 否則上櫃股票的委託會被當成「當天沒有交易」而永久記錯；等下一次更新抓齊再結算（期貨組不受影響）。
    miss_otc = _missing_otc(D)
    if miss_otc:
        log("最新交易日 %s 的上櫃行情還沒抓到：機器人與股票、權證人格競賽這次先不結算，等下次更新" % D.days[-1])
    # 機器人模擬下單（當沖、短線各 100 萬；依評分自動下單，下一個交易日用開盤／收盤價撮合）
    try:
        import robot as _rb
        importlib.reload(_rb)
        if not miss_otc:
            _rb.run(D, res, stocks, dt, recs)
        else:
            _keep_results(_rb, "robot", lambda st: _rb.summary(st, D))
    except Exception as e:
        log("機器人模擬下單失敗：%s\n%s" % (e, traceback.format_exc()))
    # 人格競賽（當沖、短線各三種交易人格；和機器人帳戶分開，db/arena.json）
    try:
        import arena as _ar
        importlib.reload(_ar)
        if not miss_otc:
            _ar.run(D, res, stocks, dt, A_all)
        else:
            _keep_results(_ar, "arena", _ar.summary)
    except Exception as e:
        log("人格競賽失敗：%s\n%s" % (e, traceback.format_exc()))
    by_code = {r["c"]: r for r in stocks}
    mkt = res["market"]

    def score_of(code):
        if code in ("IX0001", "TAIEX"):
            return [mkt["horizons"][h]["score"] for h in HN]
        r = by_code.get(code)
        return r["s"] if r else None

    def close_of(code):
        r = by_code.get(code)
        return r["px"] if r else None

    def hv_of(code):
        if code in ("IX0001",):
            return hist_vol(D.mkt["taiex"])
        i = D.idx.get(code)
        if i is None:
            return None
        return hist_vol(A_all[i])

    name_to_code = {v: k for k, v in D.names.items()}
    name_to_code["臺股指數"] = "IX0001"
    if prog:
        prog.set(msg="評估權證")
    wmap, wpicks = evaluate_warrants(D.days[-1], hv_of, score_of, name_to_code)
    # 權證人格競賽（三種人格只買賣權證；和股票人格競賽、機器人分開，db/warena.json）
    try:
        import warena as _wa
        importlib.reload(_wa)
        if not miss_otc:
            _wa.run(D, res, stocks, wmap)
        else:
            _keep_results(_wa, "warena", _wa.summary)
    except Exception as e:
        log("權證人格競賽失敗：%s\n%s" % (e, traceback.format_exc()))
    if prog:
        prog.set(msg="評估期貨")
    fut = evaluate_futures(D, mkt, score_of, close_of)
    # 期貨人格競賽（三種人格只交易微型臺指期貨；和其他帳戶分開，db/farena.json）
    try:
        import farena as _fa
        importlib.reload(_fa)
        _fa.run(D, res, mkt["horizons"]["short"]["score"])
    except Exception as e:
        log("期貨人格競賽失敗：%s\n%s" % (e, traceback.format_exc()))

    # ---- 寫出結果
    if prog:
        prog.set(msg="寫入結果")
    sdir = os.path.join(RESULTS, "stock")
    os.makedirs(sdir, exist_ok=True)
    for code, (i, hz) in res["details"].items():
        det = stock_detail(code, i, hz, D, res["FA"], A_all)
        w = wmap.get(code)
        if w:
            det["warrants"] = {"n_call": w["n_call"], "n_put": w["n_put"],
                               "calls": w["calls"][:5], "puts": w["puts"][:5]}
        det["fut"] = next((f for f in fut["stock"] if f["stock"] == code), None)
        det["dt"] = dt_scores.get(code)
        det["rec"] = (res.get("_recs") or {}).get(code)
        write_json(os.path.join(sdir, code + ".json"), det)
    wdir = os.path.join(RESULTS, "warrants")
    os.makedirs(wdir, exist_ok=True)
    for u, w in wmap.items():
        if u:
            write_json(os.path.join(wdir, u + ".json"), w)
    write_json(os.path.join(RESULTS, "warrant_picks.json"), {"day": D.days[-1], "picks": wpicks,
                                                             "underlyings": sorted(
                                                                 [{"u": u, "n": (by_code.get(u) or {}).get("n") or ("臺股指數" if u == "IX0001" else u),
                                                                   "nc": w["n_call"], "np": w["n_put"]} for u, w in wmap.items() if u],
                                                                 key=lambda x: -(x["nc"] + x["np"]))})
    write_json(os.path.join(RESULTS, "futures.json"), fut)
    if dt:
        write_json(os.path.join(RESULTS, "daytrade.json"), dt)
    res["model"]["market_check"] = mkt.get("check")
    res["model"]["market_rel"] = {hn: {k: mkt["horizons"][hn].get(k) for k in ("raw", "rel", "rel_corr", "score", "base_up")} for hn in HN}
    write_json(os.path.join(RESULTS, "model.json"), res["model"])
    write_json(os.path.join(DB, "ml_status.json"), {"day": D.days[-1], "ml": res["model"].get("ml"),
                                                    "ic": {hn: res["model"]["horizons"][hn].get("ic_avg") for hn in HN}})
    tun = read_json(os.path.join(DB, "tuning.json"), {}) or {}
    write_json(os.path.join(RESULTS, "tuning.json"), tun)
    snapinfo = read_json(os.path.join(DB, "snapshot", "info.json"), {}) or {}
    latest = {
        "day": D.days[-1], "days": D.T, "first_day": D.days[0],
        "generated": now_tw().strftime("%Y-%m-%d %H:%M"),
        "market": dict({k: v for k, v in mkt.items() if k != "check"}, risk=risk_out, crash=crash_out, events=events_out),
        "industries": res["industries"],
        "stocks": stocks,
        "model": {hn: {k: res["model"]["horizons"][hn][k] for k in ("label", "top_hit", "base_hit", "spread_avg", "spread_win", "eval_days", "ic_avg", "rel")}
                  for hn in HN},
        "snapshot": snapinfo,
        "version": RESULT_VERSION,
        "engine": ENGINE_VERSION,
        "n_warrants": sum(w["n_call"] + w["n_put"] for w in wmap.values()),
    }
    write_json(os.path.join(RESULTS, "latest.json"), latest)
    log("分析完成：%s，%d 檔股票" % (D.days[-1], len(stocks)))
    return latest


def update(full=True, total_days=500, chip_days=500):
    from collector import Progress, run_collect
    if not _acquire_lock():
        log("另一個更新正在進行，略過")
        return False
    errors_all = []

    def cb(s):
        _touch_lock()
        set_status(state="running", phase=s.get("phase"), done=s.get("done"), total=s.get("total"),
                   msg=s.get("msg"), errors=s.get("errors", [])[-5:])

    prog = Progress(cb)
    set_status(state="running", phase="collect", msg="開始更新", started=now_tw().strftime("%Y-%m-%d %H:%M:%S"),
               done=0, total=1, errors=[])
    ok = True
    try:
        def on_stage(stage, changed):
            latest = read_json(os.path.join(RESULTS, "latest.json"), {}) or {}
            try:
                import importlib
                import engine as _e
                importlib.reload(_e)
                ev = _e.ENGINE_VERSION
            except Exception:
                ev = None
            if not changed and latest.get("version") == RESULT_VERSION and latest.get("engine") == ev:
                return
            try:
                analyze(prog)
                set_status(ready=True)
            except Exception as e:
                log("分析失敗：%s\n%s" % (e, traceback.format_exc()))
                prog.error("分析失敗：%s" % e)

        run_collect(prog, total_days=total_days if full else 70, chip_days=chip_days,
                    quick_days=70, on_stage=on_stage)
        errors_all = prog.state.get("errors", [])
    except Exception as e:
        ok = False
        log("更新失敗：%s\n%s" % (e, traceback.format_exc()))
        errors_all = prog.state.get("errors", []) + [str(e)]
    finally:
        _release_lock()
        set_status(state="idle", phase="done", msg="更新完成" if ok else "更新失敗",
                   finished=now_tw().strftime("%Y-%m-%d %H:%M:%S"), errors=errors_all[-5:])
    return ok


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else "serve"
    if cmd == "update":
        update()
    elif cmd == "analyze":
        analyze()
    elif cmd == "serve":
        from server import serve
        port = int(os.environ.get("TWC_PORT", "8787"))
        serve(port, update)
    else:
        print(__doc__)


if __name__ == "__main__":
    main()
