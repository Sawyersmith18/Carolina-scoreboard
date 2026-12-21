"""Will she get in? The chance of a start in each 2027 planner event, from her status (raw/entry_status.json)
and how deep each 2026 field went (scripts/entry_depth.json, built by scripts/entry_history.py).

  LET exempt      in every open field; majors go by their own criteria
  LET Category 16 the 2026 field at the same event: how many Q-School Category 16 players got in, and how deep
  Epson list      the 2026 field at the same event: how far down the January list it went, against her number
  LPGA local qualifying (no LPGA status): full-field events usually hold a qualifier (48 players at most,
                  LPGA members first, then the Epson list). The chance shown is of earning one of the two places
                  once in the qualifier: one simulated round against a Q-Series Final Qualifying field
  open entry / open qualifying / no status: said as such

build_site.py calls compute(); the planner reads D.entry."""
import difflib, json, os, random, re

HERE = os.path.dirname(os.path.abspath(__file__))
GENERIC = re.compile(r"championship|classic|open|womens?|ladies|presented|pres|driven|powered|tour|golf|lpga|international|the|by|at|of|and|de|du|la|le|series|city|county|club|resort|country|food", re.I)
NORTH_AMERICA = re.compile(r", ([A-Z]{2})$|USA|Canada|Mexico|Ontario|British Columbia|Quebec")
LQ_SPOTS, LQ_FIELD = 2, 48
MONTHS = {m: f"{i:02d}" for i, m in enumerate(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], 1)}


def _json(path, default=None):
    try:
        with open(path, encoding="utf-8") as f: return json.load(f)
    except (FileNotFoundError, ValueError):
        return default


def words(s):
    return {w for w in re.sub(r"[^a-z ]", " ", (s or "").lower().replace("'", "")).split() if len(w) >= 3 and not GENERIC.fullmatch(w)}


def match(ev, rows, key="ev"):
    """The 2026 edition of a 2027 event: most distinctive name words in common, then the closest name overall."""
    w, nm = words(ev["ev"]), (ev["ev"] or "").lower()
    best, bs = None, (0, False, 0)
    for r in rows:
        sh = len(w & words(r[key]))
        if not sh: continue
        mon = r.get("d", "")[5:7] or MONTHS.get((r.get("dates") or "")[:3], "")
        sc = (sh, mon == ev["d"][5:7], difflib.SequenceMatcher(None, nm, r[key].lower()).ratio())
        if sc > bs: best, bs = r, sc
    return best


def label(p):
    return "in" if p >= 0.9 else "likely" if p >= 0.7 else "bubble" if p >= 0.3 else "unlikely"


def lq_chance(root):
    """One round against a Q-Series Final Qualifying-strength field: the chance she is in the top two."""
    rt = _json(os.path.join(root, "data", "ratings.json"))
    if not rt or "2025-lpga-qsf" not in (rt.get("events") or {}): return None
    her = (rt.get("her") or {}).get("r_lpga") or (rt.get("her") or {}).get("r_pro")
    if her is None: return None
    field = [x[0] if isinstance(x, list) else x for x in rt["events"]["2025-lpga-qsf"]["ratings"]]
    sd = rt.get("sd_pro") or rt.get("sd_round") or 3.0
    rng, n, hit = random.Random(2027), 6000, 0
    for _ in range(n):
        me = her + rng.gauss(0, sd)
        ahead = sum(1 for _ in range(LQ_FIELD - 1) if rng.choice(field) + rng.gauss(0, sd) < me)
        hit += ahead < LQ_SPOTS
    return hit / n


def major_note(ev, tour_status):
    n = ev["ev"].lower()
    if "u.s. women" in n: return "Gets in through U.S. Women's Open qualifying (the qualifier is in this planner) or the USGA's exemptions."
    if "aig" in n or "british" in n: return "Gets in through the R&A's exemptions (rankings, Order of Merit places, past results) or Final Qualifying in championship week."
    if "evian" in n: return "Gets in through the championship's exemptions (world ranking, LPGA and LET Order of Merit places, past winners)."
    if "kpmg" in n or "chevron" in n: return "Gets in only through the championship's exemptions (LPGA status, world ranking, past winners); there is no open qualifying."
    return "Gets in through the event's own criteria."


def compute(root, planner, log=print):
    st = (_json(os.path.join(root, "raw", "entry_status.json")) or {})
    tours = st.get("tours") or {}
    if not tours or not planner: return None
    depth = _json(os.path.join(HERE, "entry_depth.json"), {}) or {}
    let26 = (depth.get("let_2026") or {}).get("events", [])
    ep26 = (depth.get("epson_2026") or {}).get("events", [])
    lq = None
    out = {}
    for ev in planner.get("events", []):
        t = ev["tour"]; s = tours.get(t) or {"route": "none"}; r = s.get("route")
        o = None
        if ev.get("type") == "major" and t in ("LPGA", "LET") and r != "exempt_majors":
            o = {"b": "criteria", "why": major_note(ev, s)}
        elif r == "open":
            o = {"p": 1.0, "b": "in", "why": "Open entry for members: enter by the deadline."}
        elif r == "qualifier":
            o = {"b": "qualifier", "why": "Open qualifying: she plays her way in on the day."}
        elif r == "none":
            o = {"p": 0.0, "b": "none", "why": s.get("text") or "No status on this tour."}
        elif r == "exempt":
            o = {"p": 0.98, "b": "in", "why": s.get("text") or "Exempt."}
        elif r == "cat16":
            rank = s.get("rank") or 99; m = match(ev, let26)
            if not m:
                o = {"p": 0.85, "b": "likely", "why": f"New or unnamed event: most regular 2026 LET fields went well past {rank}th in Category 16."}
            else:
                ranks = m.get("c16_ranks") or []; n_in = len(ranks); deep = m.get("c16_deepest") or 0
                cos = (m.get("c12_in") or 0) <= 6 and m.get("starters", 0) >= 132   # 2026 edition co-sanctioned with the LPGA: few LET places
                if n_in == 0: p, why = 0.03, f"No Category 16 player was in the 2026 {m['ev']} ({m['starters']} players): a limited field."
                elif cos and n_in < rank: p, why = 0.3, f"The 2026 {m['ev']} was co-sanctioned with the LPGA and took only {n_in} Category 16 player{'s' if n_in != 1 else ''}; if the 2027 event is LET-only it will go much deeper."
                elif n_in >= rank + 3: p, why = 0.95, f"{n_in} Category 16 players got into the 2026 {m['ev']} (as deep as {deep}th); she is {rank}th."
                elif n_in >= rank: p, why = 0.8, f"{n_in} Category 16 players got into the 2026 {m['ev']}; she is {rank}th, near that line."
                elif deep >= rank: p, why = 0.45, f"Only {n_in} Category 16 players got into the 2026 {m['ev']} ({m['starters']} players); some higher in the category skipped it."
                else: p, why = 0.15, f"The 2026 {m['ev']} took only {n_in} Category 16 players (the deepest {deep}th); she is {rank}th."
                o = {"p": p, "b": label(p), "why": why, "ref": m["ev"]}
        elif r == "list" and t == "Epson":
            n = s.get("n") or 999
            if re.search(r"tour championship", ev["ev"], re.I):
                o = {"b": "points", "why": "Only the top 80 on the season's points list play the Epson Tour Championship."}
            else:
                m = match(ev, ep26)
                ref = m or (min(ep26, key=lambda x: x["p90"]) if ep26 else None)
                if not ref: o = {"p": 0.9, "b": "in", "why": "No 2026 field to compare with."}
                else:
                    gap = ref["p90"] - n
                    p = 0.97 if gap >= 30 else 0.85 if gap >= 10 else 0.6 if gap >= 0 else 0.25
                    why = (f"The 2026 {ref['ev']} ({ref['starters']} players) went down to about No. {ref['p90']} on the January list; she is No. {n}." if m
                           else f"New event: the shallowest 2026 field still went down to about No. {ref['p90']}; she is No. {n}.")
                    o = {"p": p, "b": label(p), "why": why, "ref": ref["ev"]}
        elif r == "lq" and t == "LPGA":
            if ev.get("type") in ("limited", "team"):
                o = {"p": 0.0, "b": "none", "why": "Limited field with no local qualifier: only a sponsor invitation."}
            elif not NORTH_AMERICA.search(ev.get("loc") or ""):
                o = {"p": 0.0, "b": "none", "why": "Events outside North America rarely hold a local qualifier: only a sponsor invitation."}
            else:
                if lq is None: lq = lq_chance(root) or 0.0
                o = {"p": round(lq, 3), "b": "mq", "why": f"Local (Monday) qualifier: at most {LQ_FIELD} players, LPGA members first, then the Epson list (she is No. {tours.get('Epson', {}).get('n', '?')}). Once in, about {round(100 * lq)}% to take one of the {LQ_SPOTS} places (one round against a Q-Series-strength field)."}
        if o: out[ev["key"]] = o
    summary = [{"tour": k, "route": v.get("route"), "text": v.get("text"), "reshuffle": v.get("reshuffle")} for k, v in tours.items() if v.get("text")]
    log(f"entry odds: {len(out)} events" + (f"; local-qualifier chance {lq:.1%}" if lq is not None else ""))
    return {"as_of": st.get("as_of"), "status": summary, "events": out, "lq": lq,
            "sources": {"epson_lists": (depth.get("epson_2026") or {}).get("urls"), "let": "LET scoring feed, 2026 fields; 2025 Q-School order"}}
