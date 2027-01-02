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
from datetime import date


def _d(s):
    return date.fromisoformat(str(s)[:10])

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


def nice_stamp(s):
    """'NOV-30-2026' or '24/AUG/2026' -> 'Nov 30, 2026'."""
    m = re.match(r"([A-Z]{3})-(\d\d)-(20\d\d)$", s or "") or None
    if m: mon, d_, y = m.groups()
    else:
        m = re.match(r"(\d\d)-?/?([A-Z]{3})-?/?(20\d\d)$", (s or "").replace("/", "-"))
        if not m: return s
        d_, mon, y = m.groups()
    return f"{mon.title()} {int(d_)}, {y}"


def ordn(n):
    return f"{n}{'th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"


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
    tours = {k: dict(v) for k, v in (st.get("tours") or {}).items()}
    if not tours or not planner: return None
    who = st.get("who"); live = _json(os.path.join(HERE, "entry_live.json"), {}) or {}
    depth = _json(os.path.join(HERE, "entry_depth.json"), {}) or {}
    season = planner.get("season") or 2027
    notes = {}   # tour -> extra live lines for the status card
    # Epson: her number on the newest list the tour has published
    ep = ((live.get("epson") or {}).get("players") or {}).get(who)
    if ep and (tours.get("Epson") or {}).get("route") == "list":
        lv = live["epson"]; draft = "draft" in (lv.get("label") or "").lower()
        tours["Epson"].update({"n": ep["n"], "cat": ep["cat"], "cat_rank": ep["cat_rank"], "cat_size": ep["cat_size"]})
        tours["Epson"]["text"] = (f"No. {ep['n']} on the newest {season} Epson Tour priority list ({nice_stamp(lv.get('stamp')) or lv.get('seen')}{', draft' if draft else ''}), "
                                  f"Category {ep['cat']}, {ordn(ep['cat_rank'])} of {ep['cat_size']}." + (" The final list comes out in mid-January." if draft else ""))
        hist = ((live.get("epson_history") or {}).get(who) or [])
        if len(hist) > 1: notes["Epson"] = "Her number list by list: " + " → ".join(f"No. {h['n']} ({nice_stamp(h.get('stamp')) or h['seen']})" for h in hist[-6:]) + "."
    # LET: her exemption category on the member list, Order of Merit place, and each tournament's entry status
    lrec = next((r for r in (live.get("let") or {}).values() if r.get("who") == who), None) or {}
    cat = lrec.get("category"); m_ = re.match(r"(\d+)", cat or ""); catn = int(m_.group(1)) if m_ else None
    if cat and "LET" in tours:
        bits = [f"LET member list: category {cat}."]
        if lrec.get("oom") and lrec["oom"].get("pos"): bits.append(f"{lrec['oom'].get('name') or 'Order of Merit'}: {lrec['oom']['pos']}.")
        notes["LET"] = " ".join(bits)
        if tours["LET"].get("route") == "cat16" and catn and catn < 16 and catn != 14:
            tours["LET"].update({"route": "exempt", "p": 0.97, "text": f"LET category {cat} (moved up from Category 16)."})
    let_entries = []
    for e in lrec.get("entries") or []:
        mm = re.match(r"(\d\d)/(\d\d)/(\d\d)", e.get("tourn_start") or "")
        if mm: let_entries.append({**e, "d": f"20{mm.group(3)}-{mm.group(2)}-{mm.group(1)}"})
    # LPGA as a non-member: points this season, and the top-10 rule
    lp = [e for e in (_json(os.path.join(root, "raw", "lpga_events.json"), []) or []) if str(e.get("start", "")).startswith(str(season))]
    pts_by = lambda d_: sum(float(e.get("cme") or 0) for e in lp if (e.get("end") or e.get("start", ""))[:10] <= d_)
    pts_now = pts_by("9999")
    rs = depth.get("lpga_reshuffle") or {}
    lpga_ev = [e for e in planner.get("events", []) if e["tour"] == "LPGA"]
    aig = next((e for e in lpga_ev if re.search(r"\baig\b", e["ev"], re.I)), None)
    r1_d = (tours.get("LPGA") or {}).get("reshuffle1") or f"{season}-05-04"          # 2025: after the Black Desert Championship (May 1-4)
    r2_d = (tours.get("LPGA") or {}).get("reshuffle2") or ((aig or {}).get("end") or (aig or {}).get("d") or f"{season}-08-03")
    def band(pts, which):
        for b in (rs.get(which) or {}).get("bands") or []:
            lo = {"1-24": 0.001, "25-49": 25, "50+": 50}[b["points"]]; hi = {"1-24": 25, "25-49": 50, "50+": 1e9}[b["points"]]
            if lo <= pts < hi: return b["share"]
        return None
    lv_l = ((live.get("lpga_list") or {}).get("players") or {}).get(who)
    if (tours.get("LPGA") or {}).get("route") == "conditional":
        L_ = tours["LPGA"]
        if lv_l:
            L_["text"] = (f"No. {lv_l['n']}, category {lv_l['cat']}, on the {season} LPGA priority list ({live['lpga_list']['label']}).")
        f1, f2 = rs.get("first") or {}, rs.get("second") or {}
        pf = rs.get("points_by_finish") or {}
        b2 = lambda x: "; ".join(f"{b['points']} points: {round(100 * b['share'])}%" for b in x.get("bands") or [])
        notes["LPGA"] = (f"Reshuffle tracker: {pts_now:.0f} points so far this season. At each reshuffle, members in categories 15-20 who have points are re-ranked by points into one category, ahead of the Q-Series and 101-125 players. "
                         + (f"In {rs.get('season')}, the first reshuffle came after the {f1.get('after')} ({f1.get('dates')}); share of full fields those members then got into until the second: {b2(f1)}. After the second ({f2.get('after')}): {b2(f2)}. " if f1 else "")
                         + (f"For scale, 15th place is worth about {pf.get('15')} points, 30th about {pf.get('30')}, 10th about {pf.get('10')}." if pf else ""))
    last = max(lp, key=lambda x: x.get("start", "")) if lp else None
    pos_n = lambda e: int(re.sub(r"\D", "", str(e.get("pos") or "")) or 999)
    t10 = last if last and pos_n(last) <= 10 and not re.search(r"chevron|u\.?s\.? women|kpmg|evian|aig|british", last.get("name", ""), re.I) else None
    let26 = (depth.get("let_2026") or {}).get("events", [])
    ep26 = (depth.get("epson_2026") or {}).get("events", [])
    lq = None
    out = {}
    for ev in planner.get("events", []):
        t = ev["tour"]; s = tours.get(t); r = (s or {}).get("route")
        if not s: continue   # nothing recorded about her on this tour: no badge, rather than "no status"
        o = None
        if ev.get("type") == "major" and t in ("LPGA", "LET") and r != "exempt_majors":
            o = {"b": "criteria", "why": major_note(ev, s)}
        elif r == "open":
            if re.search(r"tour championship|longbridge cup", ev["ev"], re.I): o = {"b": "points", "why": "Season finale: the way in hasn't been published, and it may depend on the season's points."}
            else: o = {"p": 1.0, "b": "open", "why": "Open entry: she signs up before the deadline. The tour may ask for membership first."}
        elif r == "qualifier":
            o = {"b": "qualifier", "why": "Open qualifying: she plays her way in on the day."}
        elif r == "none":
            o = {"p": 0.0, "b": "none", "why": s.get("text") or "No status on this tour."}
        elif r == "exempt":
            o = {"p": s.get("p", 0.98), "b": "in", "why": s.get("text") or "Exempt."}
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
        elif r == "conditional" and t == "LPGA":
            full_na = ev.get("type") not in ("limited", "team") and NORTH_AMERICA.search(ev.get("loc") or "")
            if lv_l and isinstance(lv_l.get("cat"), int) and lv_l["cat"] < 15 and full_na:
                o = {"p": 0.9, "b": "in", "why": f"Category {lv_l['cat']} on the LPGA list: full fields reach that far."}
            elif not full_na:
                o = {"p": 0.0, "b": "none", "why": "Limited field or no local qualifier: only through her list number (too far down) or a sponsor invitation."}
            else:
                if lq is None: lq = lq_chance(root) or 0.0
                mq = {"p": round(lq, 3), "b": "mq", "why": f"Local (Monday) qualifier: 48 players at most, LPGA members before Epson players, so as a member she should get a spot. Once in, about {round(100 * lq)}% to take one of the {LQ_SPOTS} places."}
                which = None if ev["d"] <= r1_d else "first" if ev["d"] <= r2_d else "second"
                if not which: o = mq
                else:
                    cut = r1_d if which == "first" else r2_d
                    past = date.today().isoformat() > cut
                    pts = pts_by(cut) if past else pts_now
                    sh = band(pts, which)
                    if sh is None: o = {**mq, "b": "reshuffle", "p": None, "why": f"After the {'first' if which == 'first' else 'second'} reshuffle ({'around early May' if which == 'first' else 'after the AIG Women' + chr(39) + 's Open'}): depends on her points by then. With none, she is back to the Monday qualifier ({round(100 * lq)}% once in)."}
                    else: o = {"p": sh, "b": label(sh), "why": f"After the {which} reshuffle: with {pts:.0f} points {'at' if past else 'so far, if that holds at'} the reshuffle, conditional members got into about {round(100 * sh)}% of full fields in {rs.get('season')}."}
        elif r == "lq" and t == "LPGA":
            if ev.get("type") in ("limited", "team"):
                o = {"p": 0.0, "b": "none", "why": "Limited field with no local qualifier: only a sponsor invitation."}
            elif not NORTH_AMERICA.search(ev.get("loc") or ""):
                o = {"p": 0.0, "b": "none", "why": "Events outside North America rarely hold a local qualifier: only a sponsor invitation."}
            else:
                if lq is None: lq = lq_chance(root) or 0.0
                o = {"p": round(lq, 3), "b": "mq", "why": f"Local (Monday) qualifier: at most {LQ_FIELD} players, LPGA members first, then the Epson list (she is No. {tours.get('Epson', {}).get('n', '?')}). Once in, about {round(100 * lq)}% to take one of the {LQ_SPOTS} places (one round against a Q-Series-strength field)."}
        if t == "LET" and let_entries:   # the LET's own entry status for her, once she has entered
            le = min((x for x in let_entries if abs((_d(x["d"]) - _d(ev["d"])).days) <= 3), key=lambda x: abs((_d(x["d"]) - _d(ev["d"])).days), default=None)
            if le:
                code, txt = (le.get("entry_code") or "").upper(), le.get("entry_text") or ""
                if code in ("E", "Q") or re.search(r"entered|accepted", txt, re.I): o = {"p": 1.0, "b": "entered", "why": f"LET entry list: {txt}."}
                elif code == "W" or re.search(r"withdr", txt, re.I): o = {"p": 0.0, "b": "withdrawn", "why": f"LET entry list: {txt}."}
                elif txt:   # on the reserve list: the nearer the front, the likelier a withdrawal reaches her
                    rn = re.search(r"(\d+)", txt); k = int(rn.group(1)) if rn else None
                    p = 0.5 if k is None else 0.7 if k <= 3 else 0.5 if k <= 8 else 0.3 if k <= 15 else 0.1
                    o = {"p": p, "b": "reserve", "why": f"LET entry list: {txt}. Reserves get in as players withdraw before the start."}
        lf = (live.get("lpga_fields") or {}).get(ev["key"])
        if t == "LPGA" and lf and who in (lf.get("in") or {}):
            if lf["in"][who]: o = {"p": 1.0, "b": "entered", "why": f"In the posted field ({lf['n']} players, checked {lf['checked']})."}
            elif o and o.get("b") == "mq": o = {**o, "why": o["why"] + f" Not in the posted field yet ({lf['n']} players, checked {lf['checked']}); qualifier places are added after the Monday qualifier."}
        if t == "LPGA" and r == "lq" and t10 and o and o.get("b") in ("mq", "none"):
            gap = (_d(ev["d"]) - _d(t10.get("end") or t10["start"])).days
            if 1 <= gap <= 8 and ev.get("type") not in ("major", "team"):
                o = {"p": 1.0, "b": "in", "why": f"Top-10 finish at the {t10['name']} ({t10['pos']}): non-members in the top 10 get into the next week's event."}
        if o: out[ev["key"]] = o
    viz = {}
    if (tours.get("LPGA") or {}).get("route") == "conditional":
        viz["LPGA"] = {"type": "points", "pts": round(pts_now, 1), "bands": (rs.get("first") or {}).get("bands"), "r1": r1_d, "r2": r2_d,
                       "ref": rs.get("season"), "per_finish": rs.get("points_by_finish")}
    e_ = tours.get("Epson") or {}
    if e_.get("route") == "list" and ep26:
        import statistics as _st
        p90 = [x["p90"] for x in ep26]
        viz["Epson"] = {"type": "list", "n": e_.get("n"), "cat": e_.get("cat"), "cat_rank": e_.get("cat_rank"), "cat_size": e_.get("cat_size"),
                        "shallowest": min(p90), "typical": round(_st.median(p90)), "history": [{"n": h["n"], "when": nice_stamp(h.get("stamp")) or h["seen"]} for h in ((live.get("epson_history") or {}).get(who) or [])]}
    l_ = tours.get("LET") or {}
    if l_.get("route") == "cat16" and let26:
        import statistics as _st
        deep = [x["c16_deepest"] for x in let26 if x.get("c16_in", 0) >= 5]
        typ = round(_st.median(deep)) if deep else None
        # overall place on the LET's order of entry: everyone in a higher category plus her place in her own.
        # Counted from the tour's member list (entry_history.let_place) once it carries her category; until then the estimate in entry_status.json
        lp_ = (live.get("let_place") or {}).get(who) or {}; lp_ = lp_ if lp_.get("season") == season else {}
        def step(x):   # one row of the tracker
            rk = x.get("rank") or (l_.get("rank") if x.get("cat") == 16 else None)
            return {"when": x.get("seen") or x.get("checked"), "cat": x.get("cat"), "rank": rk, "size": x.get("size"), "overall": x.get("overall") or (x["ahead"] + rk if rk and x.get("ahead") else None), "oom": x.get("oom")}
        est = {"when": st.get("as_of"), "cat": 16, "rank": l_.get("rank"), "size": l_.get("size"), "overall": (l_["ahead"] + l_["rank"]) if l_.get("ahead") and l_.get("rank") else None, "est": True}
        now = step(lp_) if lp_ else est
        hist = [est] + [step(x) for x in (live.get("let_place_history") or {}).get(who) or [] if x.get("season") == season]
        viz["LET"] = {"type": "cat", "rank": now["rank"], "size": now["size"], "cat": now["cat"], "overall": now["overall"], "est": bool(now.get("est")),
                      "ahead": lp_.get("ahead") or l_.get("ahead"), "members": lp_.get("members") or l_.get("members"), "typical": typ,
                      "oom": now.get("oom") or (lrec.get("oom") or {}).get("pos"), "rerank": lp_.get("rerank"), "history": hist, "ref": l_.get("rerank_ref"), "category": cat}
    elif l_.get("route") == "exempt" and (cat or lrec.get("oom")):
        viz["LET"] = {"type": "exempt", "category": cat, "oom": (lrec.get("oom") or {}).get("pos")}
    summary = [{"tour": k, "route": v.get("route"), "text": v.get("text"), "reshuffle": v.get("reshuffle"), "live": notes.get(k), "viz": viz.get(k)} for k, v in tours.items() if v.get("text")]
    log(f"entry odds: {len(out)} events" + (f"; local-qualifier chance {lq:.1%}" if lq is not None else ""))
    return {"as_of": live.get("checked") or st.get("as_of"), "season": season, "status": summary, "events": out, "lq": lq,
            "sources": {"epson_lists": (depth.get("epson_2026") or {}).get("urls"), "let": "LET scoring feed, 2026 fields; 2025 Q-School order"}}
