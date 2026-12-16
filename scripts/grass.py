"""Grass types for every course: greens and fairways, with how sure we are.

scripts/course_grass.json holds what has been looked up, by course name as it appears in events.csv:
  "confirmed"  the club or its architect says so, or two independent sources agree
  "listed"     one course directory lists it (GolfPass / GolfN data; can predate a regrassing)
  "likely"     widely reported, or the regional rule below
Any course not in the file gets the regional rule, so new courses are covered the day they appear.
Edit course_grass.json to add or correct a course; the next build picks it up.
"""
import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
LINKS_RE = re.compile(r"Dundonald|Lytham|Portmarnock|Prince's|Hunstanton|County Down|Hillside|Panmure|Bandon|Conwy|St George|Royal Hague|Tralee|Royal Troon|Carnoustie|St Andrews(?! G)|Kingsbarns|Links\b(?! on the Bayou| at Oklahoma)", re.I)

COOL = set("IL WI MN MI OH IN NY MA PA NJ CT IA NE CO ME NH VT RI ND SD MT WY ID UT".split())
PNW = {"OR", "WA"}
DESERT = {"AZ", "NV", "NM"}
TRANSITION = set("KY MO KS VA MD DE WV".split())
UPPER_SOUTH = set("NC TN OK AR".split())
DEEP_SOUTH = set("FL LA MS AL GA SC HI".split())
NORTH_EUROPE = {"England", "Scotland", "Wales", "Ireland", "Northern Ireland", "Sweden", "Belgium", "Netherlands", "Germany", "Denmark", "Norway", "Finland", "Austria", "Switzerland", "Czech Republic", "Canada"}
HOT_ABROAD = {"Morocco", "Saudi Arabia", "United Arab Emirates", "Qatar", "Bahrain", "Bahamas", "Mexico", "Thailand", "Kenya", "South Africa", "Australia", "Oman", "Egypt", "Dominican Republic", "Puerto Rico"}


def group(s):
    """The family a grass belongs to, for filters and breakdowns."""
    t = (s or "").lower()
    for k, g in (("paspalum", "Paspalum"), ("kikuyu", "Kikuyu"), ("zoysia", "Zoysia"), ("fescue", "Fescue"), ("poa", "Poa annua"),
                 ("bermuda", "Bermuda"), ("tif", "Bermuda"), ("verde", "Bermuda"), ("champion", "Bermuda"), ("ultradwarf", "Bermuda"),
                 ("bent", "Bentgrass"), ("blue", "Bluegrass"), ("rye", "Ryegrass")):
        if k in t:
            return g
    return "Unknown"


def rule(course, st, ctry, lat):
    """Regional default: what most courses in that climate use."""
    if LINKS_RE.search(course or ""):
        return "Fine fescue/bentgrass", "Fine fescue", "links course (by name)"
    if ctry in ("United States", "") and st:
        if st in COOL: return "Bentgrass", "Bentgrass", f"cool-season region ({st})"
        if st in PNW: return "Poa annua", "Poa/ryegrass", f"Pacific Northwest ({st})"
        if st == "CA": return "Poa annua", "Ryegrass/kikuyu", "coastal California"
        if st in DESERT: return "Bentgrass", "Bermuda (overseeded)", f"desert Southwest ({st})"
        if st in TRANSITION: return "Bentgrass", "Bentgrass/zoysia", f"transition zone ({st})"
        if st in UPPER_SOUTH: return "Bentgrass", "Bermuda", f"upper South ({st})"
        if st == "TX": return ("Bentgrass", "Bermuda", "north Texas") if lat and lat > 32.4 else ("Bermuda (ultradwarf)", "Bermuda", "south Texas")
        if st in DEEP_SOUTH: return "Bermuda (ultradwarf)", "Bermuda", f"warm-season South ({st})"
        return "Bentgrass", "Bentgrass", f"{st}"
    if ctry in NORTH_EUROPE: return "Poa annua/bentgrass", "Ryegrass/bentgrass", f"northern Europe ({ctry})"
    if ctry in ("Spain", "Portugal"): return ("Bentgrass", "Bermuda", f"Mediterranean coast ({ctry})") if lat and lat < 39.2 else ("Bentgrass", "Ryegrass", f"inland/northern {ctry}")
    if ctry in ("Italy", "France"): return ("Bentgrass", "Bermuda", f"southern {ctry}") if lat and lat < 43.8 else ("Poa annua/bentgrass", "Ryegrass/bentgrass", f"northern {ctry}")
    if ctry in ("Japan", "South Korea", "Korea"): return "Bentgrass", "Zoysia", f"{ctry}"
    if ctry == "China": return ("Paspalum", "Paspalum", "tropical China") if lat and lat < 24 else ("Bentgrass", "Zoysia", "China")
    if ctry in HOT_ABROAD or (lat and abs(lat) < 32): return "Bermuda (ultradwarf)", "Paspalum", f"hot climate ({ctry or 'abroad'})"
    return "Bentgrass", "Ryegrass/bentgrass", ctry or "unknown region"


def load():
    p = os.path.join(HERE, "course_grass.json")
    return json.load(open(p, encoding="utf-8")).get("courses", {}) if os.path.exists(p) else {}


def for_events(events):
    """{course: {g, f, gg, fg, conf, src, note, basis}} for every course in the events list."""
    known, out = load(), {}
    for e in events:
        c = (e.get("course") or "").strip()
        if not c or c in out: continue
        try: lat = abs(float(e.get("lat") or ""))
        except ValueError: lat = None
        k = known.get(c)
        if k:
            out[c] = {"g": k["greens"], "f": k["fairways"], "conf": k.get("conf", "listed"), "src": k.get("src", ""), "note": k.get("note", ""), "basis": "looked up"}
        else:
            g, f, why = rule(c, e.get("state", ""), e.get("country", ""), lat)
            out[c] = {"g": g, "f": f, "conf": "likely", "src": "", "note": f"Regional rule: {why}", "basis": "rule"}
        out[c]["gg"], out[c]["fg"] = group(out[c]["g"]), group(out[c]["f"])
    return out
