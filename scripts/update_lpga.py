"""Pull new LPGA Tour and major-championship results for Carolina.

  python scripts/update_lpga.py                    # current season
  python scripts/update_lpga.py --season 2027
  python scripts/update_lpga.py --dry-run
  python scripts/update_lpga.py --no-lpga-com      # ESPN only (skip hole-by-hole from lpga.com)

Two free, keyless sources:
  1. ESPN's public sports API finds every LPGA event she played (majors included, since all five
     women's majors are on the LPGA schedule) and gives the finish, round scores, course, city and
     the course's par and yardage hole by hole:
        sports.core.api.espn.com/v2/sports/golf/leagues/lpga/seasons/{season}/athletes/5201213/eventlog
  2. LPGA.com's own results and scorecard feeds give her hole-by-hole scores and prize money:
        lpga.com/-/tournaments/results?code={CODE}&year={season}
        lpga.com/-/tournaments/scorecard?tournamentId=..&roundNum=..&entryId=..
     These need the LPGA's four-letter tournament code. Codes the dashboard has seen are kept in
     raw/lpga_codes.json; a brand-new event is matched by name, and if no code is found the event is
     still added from ESPN (round scores only) with a note telling you which code to add.

New events go to raw/lpga_events.json and raw/lpga_cards.txt. ESPN event ids already handled are
remembered in raw/espn_seen.json so each run only looks at new ones.
"""
import argparse, difflib, re
from datetime import date
from common import set_upcoming, get_json, load_json, save_json, near, log, RAW
import os

ESPN_ID = "5201213"
LPGA_ID = 104972
CORE = "https://sports.core.api.espn.com/v2/sports/golf/leagues/lpga"
LPGA = "https://www.lpga.com/-/tournaments"
TURNED_PRO = "2025-12-01"          # LPGA Q-Series Final; earlier starts were as an amateur
MAJORS = ("chevron championship", "women's pga", "u.s. women's open", "us women's open", "evian championship", "aig women's open")


def ref(url):
    return url.replace("http://", "https://")


def norm(name):
    s = re.sub(r"\(.*?\)", "", name.lower())
    s = re.sub(r"\b(pres\.?|presented|powered|by|for|the|lpga|championship|classic|open|at)\b", " ", s)
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def code_for(name, codes):
    if not codes: return None
    n = norm(name)
    best = max(codes, key=lambda k: difflib.SequenceMatcher(None, n, k).ratio())
    return codes[best] if difflib.SequenceMatcher(None, n, best).ratio() >= 0.6 else None


def espn_event(eid):
    ev = get_json(f"{CORE}/events/{eid}?lang=en")
    comp = f"{CORE}/events/{eid}/competitions/{eid}/competitors/{ESPN_ID}"
    return ev, comp


def from_espn(eid, season):
    ev, comp = espn_event(eid)
    st = get_json(comp + "/status?lang=en")
    ls = get_json(comp + "/linescores?lang=en")
    rounds = [it for it in ls.get("items", []) if (it.get("value") or 0) > 0]
    rounds.sort(key=lambda it: it.get("period", 0))
    scores = [int(it["value"]) for it in rounds]
    m = re.search(r"courses/(\d+)", (st.get("course") or {}).get("$ref", ""))
    cid = (rounds[0].get("courseId") if rounds else None) or (m[1] if m else None)
    course = get_json(f"{CORE}/events/{eid}/courses/{cid}?lang=en") if cid else {}
    holes = sorted(course.get("holes", []), key=lambda h: h["number"])
    par = [h.get("shotsToPar") for h in holes]
    yards = [h.get("totalYards") for h in holes]
    pos = ((st.get("position") or {}).get("displayName") or "").upper()
    tname = ((st.get("type") or {}).get("name") or "").upper()
    if "WITHDRAW" in tname or pos in ("WD", "W/D"): pos = "WD"
    elif "CUT" in tname or pos in ("CUT", "MC", "MDF"): pos = "MC"
    elif "DISQ" in tname or pos == "DQ": pos = "DQ"
    completed = bool((st.get("type") or {}).get("completed"))
    tp = sum(scores) - sum(par[:18]) * len(scores) if len(par) == 18 else None
    addr = course.get("address") or {}
    loc = ", ".join(x for x in (addr.get("city"), addr.get("state") if addr.get("country") in ("USA", "United States") else addr.get("country")) if x)
    return {"espn": str(eid), "name": ev.get("name", ""), "start": ev.get("date", "")[:10], "end": (ev.get("endDate") or ev.get("date", ""))[:10],
            "course": course.get("name", ""), "loc": loc, "pos": pos, "scores": scores, "total": sum(scores), "toPar": tp,
            "par": ",".join(map(str, par)) if len(par) == 18 else "", "yards": ",".join(map(str, yards)) if all(yards) and len(yards) == 18 else "",
            "completed": completed}


def lpga_com(code, season):
    """Her results line + hole-by-hole from lpga.com, or None if the feed is not reachable."""
    res = get_json(f"{LPGA}/results?code={code}&year={season}", referer="https://www.lpga.com/")["result"]
    me = next((e for e in res.get("entries", []) if (e.get("player") or {}).get("playerId") == LPGA_ID), None)
    if not me: return None
    tid = res["tournament"]["tournamentId"]
    cards = []
    for i, _ in enumerate(me.get("scores") or [], start=1):
        sc = get_json(f"{LPGA}/scorecard?tournamentId={tid}&roundNum={i}&entryId={me['entryId']}", referer="https://www.lpga.com/")
        c = (sc.get("result", {}).get("scorecards") or [None])[0]
        if not c: continue
        pars = [h["par"] for h in c["holes"]][:18]
        byh = {s["holeNum"]: s["score"] for s in c["scores"]}
        if len(pars) == 18 and all(str(byh.get(h, "")).isdigit() for h in range(1, 19)):
            cards.append((i, pars, [int(byh[h]) for h in range(1, 19)]))
    money = re.sub(r"[^0-9.]", "", me.get("prizeMoney") or "") or "0"
    return {"tid": tid, "entryId": me["entryId"], "pos": me.get("position", ""), "scores": [int(x) for x in me.get("scores") or [] if str(x).isdigit()],
            "money": float(money), "cards": cards, "amateur": bool((me.get("player") or {}).get("isAmateur"))}


def card_line(key, rn, pars, scores):
    o, i = sum(scores[:9]), sum(scores[9:])
    return f"{key} R{rn} P:{''.join(map(str, pars))} S:{','.join(map(str, scores))} {o}/{i}={o + i}"


def run(season, dry=False, use_lpga_com=True, include_live=False):
    lpga = load_json("lpga_events.json", [])
    let = load_json("let_cards.json", {})
    seen = load_json("espn_seen.json", {})
    codes = load_json("lpga_codes.json", None)
    if codes is None:   # seed from what we already have: normalised name -> code
        codes = {norm(e["name"]): e["key"].split("-")[0] for e in lpga}
    log_ = get_json(f"{CORE}/seasons/{season}/athletes/{ESPN_ID}/eventlog?lang=en")
    allit = log_.get("events", {}).get("items", [])
    items = [it for it in allit if it.get("played")]
    upcoming = []
    for it in allit:                      # entered but not yet played -> "Next start" card
        if it.get("played"): continue
        try:
            up_id = re.search(r"events/(\d+)", it["event"]["$ref"])[1]
            ev, _ = espn_event(up_id)
        except Exception as ex:   # noqa: BLE001
            log(f"  ? upcoming event not readable ({ex})"); continue
        if ev.get("date", "")[:10] >= date.today().isoformat():
            upcoming.append({"name": ev.get("name", ""), "start": ev.get("date", "")[:10],
                             "end": (ev.get("endDate") or "")[:10], "tour": "LPGA", "src": "ESPN", "espn": up_id})
    set_upcoming("LPGA", upcoming, dry)
    new, cards = [], []
    for it in items:
        eid = re.search(r"events/(\d+)", it["event"]["$ref"])[1]
        if eid in seen: continue
        ev, _ = espn_event(eid)
        start = ev.get("date", "")[:10]
        dup = next((e for e in lpga if near(e["start"], start)), None)
        if dup:
            seen[eid] = dup["key"]; continue
        e = from_espn(eid, season)
        if not e["completed"] and not include_live:
            log(f"  wait {e['name']}: still in progress"); continue
        code = code_for(e["name"], codes)
        lc = None
        if code and use_lpga_com:
            try:
                lc = lpga_com(code, season)
            except Exception as ex:   # noqa: BLE001
                log(f"  ! {e['name']}: lpga.com not reachable ({ex}); keeping ESPN round scores")
        key = f"{code or 'ESPN' + eid}-{season}"
        is_major = any(m in e["name"].lower() for m in MAJORS)
        row = {"key": key, "name": e["name"], "tour": "LPGA", "start": e["start"], "end": e["end"], "course": e["course"],
               "loc": e["loc"], "pos": e["pos"], "scores": e["scores"], "total": e["total"], "toPar": e["toPar"],
               "par": e["par"], "yards": e["yards"], "espn": eid}
        if is_major: row["major"] = True
        if e["start"] < TURNED_PRO: row["amateur"] = True
        if lc:
            row.update(money=lc["money"], tid=lc["tid"], entryId=lc["entryId"])
            if lc["scores"] and lc["scores"] != e["scores"]:
                log(f"  ! {e['name']}: ESPN {e['scores']} vs lpga.com {lc['scores']}; using lpga.com")
                row["scores"], row["total"] = lc["scores"], sum(lc["scores"])
            for rn, pars, sc in lc["cards"]:
                cards.append(card_line(key, rn, pars, sc))
            if len(lc["cards"]) != len(row["scores"]):
                log(f"  ! {e['name']}: {len(lc['cards'])} of {len(row['scores'])} scorecards on lpga.com")
        elif not code:
            row["note"] = "Added from ESPN; add the LPGA tournament code to raw/lpga_codes.json for hole-by-hole."
            log(f"  ? {e['name']}: no LPGA code known; add  \"{norm(e['name'])}\": \"CODE\"  to raw/lpga_codes.json and rerun")
        if row["toPar"] is None and lc and lc["cards"]:
            row["toPar"] = sum(sum(sc) - sum(p) for _, p, sc in lc["cards"])
        new.append(row); seen[eid] = key
        tp = "" if row["toPar"] is None else " (%+d)" % row["toPar"]
        extra = (" · major" if is_major else "") + (" · %d scorecards" % len(lc["cards"]) if lc else "")
        log("  + %s (%s): %s, %s = %s%s%s" % (row["name"], row["start"], row["pos"], "-".join(map(str, row["scores"])), row["total"], tp, extra))
    if not dry:
        if new:
            lpga = sorted(lpga + new, key=lambda e: e["start"], reverse=True)
            save_json("lpga_events.json", lpga)
            if cards:
                with open(os.path.join(RAW, "lpga_cards.txt"), "a", encoding="utf-8") as f:
                    f.write("\n".join(cards) + "\n")
        save_json("espn_seen.json", seen)
        save_json("lpga_codes.json", codes)
    return new


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--season", type=int, default=date.today().year)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--no-lpga-com", action="store_true", help="ESPN only; skip lpga.com scorecards")
    ap.add_argument("--include-live", action="store_true", help="also add an event that is still being played")
    a = ap.parse_args()
    log(f"LPGA {a.season}:")
    n = run(a.season, a.dry_run, not a.no_lpga_com, a.include_live)
    log(f"LPGA: {len(n)} new event(s){' (dry run, nothing written)' if a.dry_run and n else ''}")
