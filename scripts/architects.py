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


FIRMS = {"Coore & Crenshaw"}   # partnerships that work as one name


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
    for e in events:
        c = (e.get("course") or "").strip()
        if not c or c in out or not (known.get(c) or {}).get("architect"): continue
        k = known[c]
        also = [n for x in k.get("also", []) for n in designers(x)]
        out[c] = {"a": k["architect"], "all": list(dict.fromkeys(designers(k["architect"]) + also)), "also": also, "note": k.get("note", ""), "conf": k.get("conf", "likely"), "src": k.get("src", "")}
    return out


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
            k = known.get(c, {})
            if k.get("conf") == "confirmed" and k.get("src"): continue
            w.writerow([c, r["location"], " / ".join(sorted(r["players"])), " ".join(sorted(r["years"])), " | ".join(sorted(r["events"]))[:300],
                        k.get("architect", ""), k.get("conf", ""), k.get("note", "")])
    print(f"architects: wrote {out}")


if __name__ == "__main__":
    if "--requests" in sys.argv:
        requests([os.path.dirname(HERE)] + [a for a in sys.argv[1:] if not a.startswith("--")])
