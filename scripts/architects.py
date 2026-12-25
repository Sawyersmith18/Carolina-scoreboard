"""Course architects, for the By architect stats (and, later, course-type modelling: an architect's courses
tend to play alike).

scripts/course_architects.json holds what has been looked up, by course name as it appears in events.csv.
Edit it to add or correct a course; the next build picks it up. Courses not in it show as "Not looked up yet".
python scripts/architects.py --requests  writes maps/requests_architects.csv: every course both players have
played that still needs a sourced architect, for a research pass.
"""
import csv
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))


def load():
    p = os.path.join(HERE, "course_architects.json")
    return json.load(open(p, encoding="utf-8")).get("courses", {}) if os.path.exists(p) else {}


FIRMS = {"Coore & Crenshaw", "Mackenzie & Ebert"}   # partnerships that work as one name


def designers(a):
    """Every designer credited on a course: 'Pete Dye & P.B. Dye' -> ['Pete Dye', 'P.B. Dye'], firms kept whole."""
    out = []
    for part in re.split(r"\s*;\s*", a or ""):
        if part in FIRMS: out.append(part); continue
        out += [x.strip() for x in re.split(r"\s*(?:&|,| and )\s*", part) if x.strip()]
    return list(dict.fromkeys(out))


def lead(a):
    d = designers(a)
    return d[0] if d else a


def for_events(events):
    """{course: {a, lead, note, conf, src}} for every course in the events list that has been looked up."""
    known, out = load(), {}
    by_norm = {_norm(k): k for k in known if known[k].get("architect")}
    for e in events:
        c = (e.get("course") or "").strip()
        if not c or c in out: continue
        kk = c if (known.get(c) or {}).get("architect") else by_norm.get(_norm(c))   # "Arlington Lakes Golf Club" = "Arlington Lakes GC"
        if not kk: continue
        k = known[kk]
        also = [n for x in k.get("also", []) for n in designers(x)]
        out[c] = {"a": k["architect"], "all": list(dict.fromkeys(designers(k["architect"]) + also)), "also": also, "note": k.get("note", ""), "conf": k.get("conf", "likely"), "src": k.get("src", "")}
    return out


def _norm(s):
    s = re.sub(r"\(.*?\)", "", (s or "").lower())
    s = re.sub(r"golf (club|course)|country club|g&cc|\bgc\b|\bcc\b|golf|club|\bthe\b", " ", s)
    return re.sub(r"[^a-z]+", " ", s).strip()


def schedule_courses(root):
    """Course names on the stored 2027 schedules (LPGA, Epson, LET)."""
    out = []
    for f in ("schedule_2027.json", "schedule_epson.json", "schedule_let_2027.json"):
        p = os.path.join(root, "raw", f)
        if os.path.exists(p):
            try: out += [(e.get("course") or "").strip() for e in json.load(open(p, encoding="utf-8")).get("events", [])]
            except Exception: pass
    return [c for c in out if c and not re.search(r"to be (announced|confirmed)|tba|tbc", c, re.I)]


def for_page(root, events):
    """for_events, plus the 2027 schedule courses (so the predictor can use a course's designers before she plays it).
    A schedule course matches the list by exact name, else by its name without words like 'Golf Club'."""
    out = for_events(events)
    known = load(); by_norm = {_norm(k): k for k in known}
    for c in schedule_courses(root):
        if c in out: continue
        k = c if c in known else by_norm.get(_norm(c))
        if k and known[k].get("architect"):
            v = known[k]; also = [n for x in v.get("also", []) for n in designers(x)]
            out[c] = {"a": v["architect"], "all": list(dict.fromkeys(designers(v["architect"]) + also)), "also": also, "note": v.get("note", ""), "conf": v.get("conf", "likely"), "src": v.get("src", "")}
    return out


def schedule_requests(root):
    known = load(); by_norm = {_norm(k) for k in known}
    p = os.path.join(root, "raw")
    rows = []
    for f, tour in (("schedule_2027.json", "LPGA"), ("schedule_epson.json", "Epson"), ("schedule_let_2027.json", "LET")):
        fp = os.path.join(p, f)
        if not os.path.exists(fp): continue
        for e in json.load(open(fp, encoding="utf-8")).get("events", []):
            c = (e.get("course") or "").strip()
            if not c or re.search(r"to be (announced|confirmed)|tba|tbc", c, re.I): continue
            if c in known or _norm(c) in by_norm: continue
            rows.append([c, e.get("loc", ""), tour, e.get("ev", ""), e.get("d", "")])
    out = os.path.join(os.path.dirname(HERE), "maps", "requests_architects_schedule.csv")
    with open(out, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh); w.writerow(["course", "location", "tour", "event", "date"]); w.writerows(rows)
    print(f"architects: {len(rows)} schedule courses need an architect -> {out}")


def requests(roots):
    """Every course either player has played, with what is known so far, for a research pass."""
    known, rows = load(), {}
    for root in roots:
        evs = list(csv.DictReader(open(os.path.join(root, "data", "events.csv"), encoding="utf-8")))
        who = "Caroline Smith" if "caroline" in root else "Carolina López-Chacarra"
        for e in evs:
            c = (e.get("course") or "").strip()
            if not c: continue
            r = rows.setdefault(c, {"course": c, "location": e.get("location", ""), "players": set(), "events": set(), "years": set()})
            r["players"].add(who); r["events"].add(e.get("event", "")); r["years"].add((e.get("date") or "")[:4])
    out = os.path.join(os.path.dirname(HERE), "maps", "requests_architects.csv")
    with open(out, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["course", "location", "players", "years", "events", "architect_so_far", "conf_so_far", "note_so_far"])
        for c, r in sorted(rows.items()):
            k = known.get(c) or known.get({_norm(x): x for x in known}.get(_norm(c)), {}) or {}
            if k.get("conf") in ("confirmed", "listed") and k.get("src"): continue
            w.writerow([c, r["location"], " / ".join(sorted(r["players"])), " ".join(sorted(r["years"])), " | ".join(sorted(r["events"]))[:300],
                        k.get("architect", ""), k.get("conf", ""), k.get("note", "")])
    print(f"architects: wrote {out}")


if __name__ == "__main__":
    if "--schedule" in sys.argv:
        schedule_requests(os.path.dirname(HERE))
    if "--requests" in sys.argv:
        requests([os.path.dirname(HERE)] + [a for a in sys.argv[1:] if not a.startswith("--")])
