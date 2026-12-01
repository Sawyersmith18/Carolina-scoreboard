"""Pull new Ladies European Tour results for Carolina from the LET's own scoring feed (OCS).

  python scripts/update_let.py                 # current season
  python scripts/update_let.py --season 2027
  python scripts/update_let.py --dry-run       # show what would be added, write nothing

What it does
  1. Reads her season page feed:  api.euro.ocs-software.com/let/cache/let/{season}/{season}-players-912803
     (one entry per tournament she entered; W = withdrew, E = entered)
  2. Skips tournaments already in raw/let_cards.json (same start date +/-2 days), withdrawals and
     events without a published result.
  3. For each new one, reads the scorecard feed  .../{season}-{code}-cards-912803.json  and stores
     hole scores, putts, fairways, greens and strokes gained per round in raw/let_cards.json.
  4. Tournaments co-sanctioned with the LPGA (Scottish Open, AIG Women's Open, ...) are stored as
     stats-only entries linked to the LPGA event (the LPGA updater owns the result itself).
Run scripts/update.py afterwards (or instead) to rebuild the CSVs and the dashboard.
"""
import argparse, re
from datetime import date, timedelta
from common import set_upcoming, get_json, load_json, save_json, known_starts, near, slug, log

PLAYER = "912803"
BASE = "https://api.euro.ocs-software.com/let/cache/let"
MONTHS = {m: i + 1 for i, m in enumerate("january february march april may june july august september october november december".split())}


def tlist(feed):
    t = (feed.get("tourns") or {}).get("tourn_details") or []
    return t if isinstance(t, list) else [t]      # a single tournament comes back as an object, not a list


def ddmmyy(s):
    dd, mm, yy = s.split("/")
    return date(2000 + int(yy), int(mm), int(dd))


def end_date(course_dates, start):
    """'Hulencourt .. 2nd - 5th July 2026' or '30th July - 2nd August 2026' -> date; fallback start+3."""
    s = (course_dates or "").lower()
    m = re.search(r"(\d+)\w*\s*(?:([a-z]+)\s*)?-\s*(\d+)\w*\s+([a-z]+)\s+(\d{4})", s)
    if m and m[4] in MONTHS:
        try: return date(int(m[5]), MONTHS[m[4]], int(m[3]))
        except ValueError: pass
    return start + timedelta(days=3)


def csv18(v):
    return ",".join(x.strip() for x in (v or "").strip().rstrip(",").split(",")[:18])


def csv21(v):
    return ",".join(x.strip() for x in (v or "").strip().rstrip(",").split(","))


def pos_text(p, cut):
    p = (p or "").strip()
    if cut == "Y": return "MC"
    if p.endswith("="): return "T" + p[:-1]
    return p


def money(v):
    try: return round(float((v or "0").replace(",", "")), 2)
    except ValueError: return 0


def parse_card(card):
    """OCS card json -> dict(par, yards, rounds{n: {score, putts, fw, gir, sg}}, course_name, course_dates)."""
    rounds = {}
    for n in range(1, 6):
        sc = csv21(card.get(f"score_R{n}"))
        if len(sc.split(",")) != 21 or not sc.split(",")[20].strip(): continue
        r = {"score": sc}
        for key, src in (("putts", "putts_R"), ("fw", "fairway_R"), ("gir", "green_in_reg_R")):
            v = csv21(card.get(src + str(n)))
            if v.strip(","): r[key] = v
        sg = [card.get(f"sg_{k}_R{n}", "").strip() for k in ("total", "drive", "approach", "short", "putting")]
        if any(sg): r["sg"] = "|".join(sg)
        rounds[str(n)] = r
    return {"par": csv18(card.get("course_par")), "yards": csv18(card.get("course_length_yards")),
            "rounds": rounds, "course_name": (card.get("course_name") or "").strip(),
            "course_dates": card.get("course_dates", ""), "multi": card.get("multi_course") == "Y"}


def check(entry):
    """Every round adds up: holes = OUT/IN/TOT; rounds = total."""
    tot = 0
    for n, r in entry["rounds"].items():
        v = [int(x) for x in r["score"].split(",")]
        assert sum(v[:9]) == v[9] and sum(v[10:19]) == v[19] and v[9] + v[19] == v[20], (entry.get("name"), n)
        tot += v[20]
    if "total" in entry: assert tot == entry["total"], (entry.get("name"), tot, entry["total"])


def run(season, dry=False):
    feed = get_json(f"{BASE}/{season}/{season}-players-{PLAYER}")
    let = load_json("let_cards.json", {})
    lpga = load_json("lpga_events.json", [])
    venues = load_json("venues.json", {})
    let_courses = venues.setdefault("let_courses", {})
    starts = known_starts()
    added, upcoming = [], []
    for t in tlist(feed):
        name = t.get("tourn_name", "").strip()
        try:
            st = ddmmyy(t["tourn_start"])
        except (KeyError, ValueError):
            st = None
        if st and st >= date.today() and t.get("result_found") != "Y":   # entered, not played yet
            upcoming.append({"name": name, "start": st.isoformat(), "tour": "LET", "src": "LET scoring feed", "code": t.get("tourn_code", ""),
                             "status": "" if t.get("entry_code") == "E" else (t.get("entry_text") or t.get("entry_code") or "")})
        if t.get("entry_code") != "E":
            log(f"  skip {name}: entry code {t.get('entry_code')} ({t.get('entry_text', '')})"); continue
        if t.get("result_found") != "Y" or t.get("scores_found") != "Y":
            log(f"  skip {name}: no result yet"); continue
        start = ddmmyy(t["tourn_start"])
        if any(src == "let" and near(s, start.isoformat()) for src, _, s, _ in starts):
            continue                                            # already have it
        lp = next((e for e in lpga if near(e["start"], start.isoformat())), None)
        if lp and any(c.get("lpga_key") == lp["key"] for c in let.values()):
            continue                                            # LET stats already linked to that LPGA event
        code = t["tourn_code"]
        card = None
        if t.get("card_found") == "Y":
            try:
                card = parse_card(get_json(f"{BASE}/{season}/{season}-{code}-cards-{PLAYER}.json"))
            except Exception as e:   # noqa: BLE001 - keep going with the result line
                log(f"  ! {name}: scorecard not available ({e})")
        key = f"LET{code}-{season}"
        if lp or t.get("tourn_class") == "CRK":
            if not lp:
                log(f"  ! {name}: co-sanctioned with the LPGA but the LPGA event is not in raw/lpga_events.json yet; "
                    "run update_lpga.py first, then this again"); continue
            if not card: continue
            entry = {"lpga_key": lp["key"], "par": card["par"], "yards": card["yards"], "rounds": card["rounds"]}
            log(f"  + {name}: LET stats linked to LPGA {lp['key']}")
        else:
            rs = [int(t[f"r{i}_score"]) for i in range(1, 6) if (t.get(f"r{i}_score") or "").strip()]
            pos = pos_text(t.get("final_pos"), t.get("cut"))
            end = end_date(card and card["course_dates"], start)
            cn = card["course_name"] if card else ""
            v = let_courses.get(cn)
            if cn and not v:
                log(f"  ? new LET course '{cn}': add it to raw/venues.json -> let_courses (course, location), "
                    "then run scripts/geocode.py for the map pin")
            entry = {"eid": f"{season}-let-{slug(name)}", "name": name, "tour": "LET", "start": start.isoformat(),
                     "end": end.isoformat(), "course": (v or {}).get("course", cn), "loc": (v or {}).get("location", ""),
                     "pos": pos, "toPar": int(t.get("t_vspar") or 0), "total": int(t.get("t_score") or sum(rs)),
                     "money_eur": money(t.get("winnings")), "scores": rs}
            if card:
                entry.update(par=card["par"], yards=card["yards"], rounds=card["rounds"])
                if len(card["rounds"]) != len(rs):
                    log(f"  ! {name}: {len(rs)} round scores but {len(card['rounds'])} scorecards; storing scores only")
                    entry.pop("rounds")
                else:
                    check(entry)
            log(f"  + {name} ({start}): {pos}, {'-'.join(map(str, rs))} = {entry['total']} ({entry['toPar']:+d})")
        added.append((key, entry))
    set_upcoming("LET", upcoming, dry)
    if added and not dry:
        for k, e in added: let[k] = e
        save_json("let_cards.json", let)
        save_json("venues.json", venues)
    return added


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--season", type=int, default=date.today().year)
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    log(f"LET {a.season}:")
    new = run(a.season, a.dry_run)
    log(f"LET: {len(new)} new event(s){' (dry run, nothing written)' if a.dry_run and new else ''}")
