"""Shared helpers for the update scripts: polite HTTP with a cache/fixture switch, dates, file paths."""
import gzip, json, os, re, sys, time, urllib.error, urllib.request
from datetime import date, datetime, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.environ.get("CC_RAW") or os.path.join(ROOT, "raw")
# Another player's dashboard (Caroline's) can borrow this repository's stored fields, so the players both have met tie her
# events to the LPGA scale. CC_SHARED names the folder that holds a copy of this repository's raw/ and data/.
SHARED = os.environ.get("CC_SHARED") or ""


def shared_raw(name):
    """raw/<name>, or the shared copy when this player has none of her own."""
    own = os.path.join(RAW, name)
    return own if os.path.exists(own) or not SHARED else os.path.join(SHARED, "raw", name)


def player_config():
    p = os.path.join(ROOT, "player.json")
    if not os.path.exists(p): return {}
    with open(p, encoding="utf-8") as f: return json.load(f)


HER_NAME = player_config().get("name") or "Carolina López-Chacarra"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36"

# When CC_FIXTURES points at a folder, get_json() reads <folder>/<safe url>.json instead of the network.
FIXTURES = os.environ.get("CC_FIXTURES")



def local_events():
    """Local junior days (raw/manual_events.csv, local = Y): they count in titles, finishes, rounds and the head-to-head, never in strokes against the field, ratings, the model or travel."""
    import csv
    p = os.path.join(RAW, "manual_events.csv")
    if not os.path.exists(p): return set()
    with open(p, encoding="utf-8") as f: return {r["event_id"] for r in csv.DictReader(f) if r.get("local") == "Y"}


def junior_fields():
    """Local junior days plus the junior championships (Madrid and Spanish, under-10 to under-16): their fields say nothing about pro scoring, so
    ratings, the skill model and the situation and travel splits leave them out. wagr-38591 is the 2017 Madrid junior championship, which WAGR lists itself."""
    import csv
    p = os.path.join(RAW, "manual_events.csv")
    if not os.path.exists(p): return set()
    with open(p, encoding="utf-8") as f:
        return {"wagr-38591"} | {r["event_id"] for r in csv.DictReader(f) if r.get("local") == "Y" or (r.get("category") == "Junior" and r.get("tour", "").startswith(("Madrid Golf Federation", "Royal Spanish Golf Federation", "Valencian Golf Federation")))}


SCHOOL = ("Junior", "Junior high", "High school")


def data_rows(name):
    """data/<name> as dicts, followed by the shared repository's rows for events this player doesn't have."""
    import csv
    out, own = [], set()
    for root in [ROOT] + ([SHARED] if SHARED else []):
        p = os.path.join(root, "data", name)
        if not os.path.exists(p): continue
        with open(p, newline="", encoding="utf-8") as f: rows = list(csv.DictReader(f))
        out += [r for r in rows if r["event_id"] not in own]
        own |= {r["event_id"] for r in rows}
    return out


def field_files(model=False):
    """Stored fields that count: every raw/field file except local junior days (model=True: except all junior_fields())."""
    import glob
    skip = junior_fields() if model else local_events()
    if not (model and SHARED):
        return [f for f in sorted(glob.glob(os.path.join(RAW, "field", "*.json.gz"))) if os.path.basename(f)[:-8] not in skip]
    # the joint fit: her fields plus the shared ones, each event once (an event both played can carry two ids), no school or junior golf
    import csv
    meta = {r["event_id"]: r for r in data_rows("events.csv")}
    with open(os.path.join(SHARED, "raw", "manual_events.csv"), encoding="utf-8") as f:
        skip |= {r["event_id"] for r in csv.DictReader(f) if r.get("local") == "Y"}
    out, seen = [], []
    for folder in (RAW, os.path.join(SHARED, "raw")):
        for f in sorted(glob.glob(os.path.join(folder, "field", "*.json.gz"))):
            eid = os.path.basename(f)[:-8]; m = meta.get(eid)
            if eid in skip or not m or m["category"] in SCHOOL: continue
            with gzip.open(f, "rt", encoding="utf-8") as g: js = json.load(g)
            who = {(re.sub(r"[^a-z]", "", (p.get("name") or "").lower().split(" ")[-1]), (p["rounds"].get("1") or {}).get("score")) for p in js["players"]}
            d = date.fromisoformat(m["date"])
            if any(e == eid or (abs((d - d2).days) <= 3 and len(who & w2) >= 0.5 * min(len(who), len(w2))) for e, d2, w2 in seen): continue
            seen.append((eid, d, who)); out.append(f)
    return out


def fixture_name(url):
    return re.sub(r"[^A-Za-z0-9]+", "_", url.split("://", 1)[-1]).strip("_")[:180] + ".json"


def _body(r):
    """Response bytes, un-gzipped when the server (or a Wayback 'id_' capture) hands back a compressed body."""
    b = r.read()
    return gzip.decompress(b) if b[:2] == b"\x1f\x8b" else b


def get_json(url, tries=3, referer=None):
    if FIXTURES:
        path = os.path.join(FIXTURES, fixture_name(url))
        if not os.path.exists(path):
            raise FileNotFoundError(f"no fixture for {url} ({path})")
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    headers = {"User-Agent": UA, "Accept": "application/json, text/plain, */*", "Accept-Language": "en-GB,en;q=0.9"}
    if referer: headers["Referer"] = referer
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(_body(r).decode("utf-8-sig"))
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as e:
            last = e
            time.sleep(1.5 * (i + 1))
    raise RuntimeError(f"could not fetch {url}: {last}")


def get_text(url, tries=3, headers=None):
    if FIXTURES:
        path = os.path.join(FIXTURES, fixture_name(url).replace(".json", ".html"))
        with open(path, encoding="utf-8") as f:
            return f.read()
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "es-ES,es;q=0.9,en;q=0.8", **(headers or {})})
            with urllib.request.urlopen(req, timeout=30) as r:
                return _body(r).decode("utf-8", "replace")
        except (urllib.error.URLError, TimeoutError) as e:
            last = e
            time.sleep(1.5 * (i + 1))
    raise RuntimeError(f"could not fetch {url}: {last}")


def iso(d):
    return d.isoformat() if isinstance(d, date) else d


def d(s):
    return datetime.strptime(s[:10], "%Y-%m-%d").date()


def near(a, b, days=2):
    return abs((d(a) - d(b)).days) <= days


def load_json(name, default=None):
    path = os.path.join(RAW, name)
    if not os.path.exists(path): return default
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def save_json(name, obj):
    path = os.path.join(RAW, name)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)
        f.write("\n")
    os.replace(tmp, path)


def known_starts():
    """Start dates of every pro event already in the raw data (LPGA + LET), for de-duplication."""
    out = []
    for e in load_json("lpga_events.json", []):
        out.append(("lpga", e["key"], e["start"], e["name"]))
    for k, c in load_json("let_cards.json", {}).items():
        if c.get("start"): out.append(("let", k, c["start"], c.get("name", k)))
    return out


def slug(s):
    s = re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")
    return re.sub(r"-(pres|presented|powered|by|for|the)-.*$", "", s)[:40]


def log(*a):
    print(*a, file=sys.stderr)


def set_upcoming(tour, items, dry=False):
    """Store the next announced starts for one tour in raw/upcoming.json (read by build_site.py for the Next start card)."""
    up = load_json("upcoming.json", {})
    up[tour] = sorted(items, key=lambda x: x["start"])
    up.setdefault("checked", {})[tour] = date.today().isoformat()
    if not dry: save_json("upcoming.json", up)
    for x in up[tour]: log(f"  next: {x['start']} {x['name']} ({tour}{', ' + x['status'] if x.get('status') else ''})")


def data_date():
    """The date of her latest stored round: recency weights count from here, not from the day a script runs,
    so a rerun with no new golf rebuilds byte-identical files (nothing to commit, nothing to deploy)."""
    import csv
    from datetime import date as _d
    p = os.path.join(ROOT, "data", "rounds.csv")
    try:
        ds = [r["date"] for r in csv.DictReader(open(p, encoding="utf-8")) if r.get("date")]
        return _d.fromisoformat(max(ds)[:10]) if ds else _d.today()
    except (OSError, ValueError):
        return _d.today()
