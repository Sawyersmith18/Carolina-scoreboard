"""Find Carolina's Spanish federation (RFEG) scorecards on mitarjeta.golf and save them hole by hole.

  python scripts/fetch_rfeg.py --from 1 --to 160            # scan tournament ids 1-160 (2015-2021 seasons)
  python scripts/fetch_rfeg.py --from 1 --to 160 --write    # also add the cards it can match to a WAGR event

The RFEG's live-scoring site keeps every national championship since 2015, with each player's card:
  leaderboard   https://mitarjeta.golf/torneos/clasificacion/{id}
  her card      https://mitarjeta.golf/ficha/{ficha id}      (linked from her name on the leaderboard)
Tournament ids run in date order (65 = Nov 2019 Stroke Play, 69 = Feb 2020 Copa de la Reina,
77 = Jul 2020 Spanish Amateur). The scan writes everything it finds to raw/rfeg_found.json so you can
review it; with --write, cards whose round totals match a WAGR event in data/events.csv are appended
to raw/rfeg_mitarjeta.txt (the file build_data.py reads). Match-play brackets are listed but not
written; copy those into raw/match_play.txt by hand. Be polite: one page a second.
"""
import argparse, csv, html, os, re, time
from html.parser import HTMLParser
from common import ROOT, RAW, get_text, load_json, save_json, log

SITE = "https://mitarjeta.golf"
NAME = re.compile(r"CHACARRA COTO,\s*CAROLINA", re.I)   # her name only (Eugenio López-Chacarra Coto also plays RFEG events)


class Tables(HTMLParser):
    """Collects every table row as a list of cell texts, plus headings, links and the text order."""
    def __init__(self):
        super().__init__(); self.rows, self.cur, self.cell, self.links, self.heads, self.text = [], None, None, [], [], []
        self._a = None; self._h = None
    def handle_starttag(self, t, a):
        a = dict(a)
        if t == "tr": self.cur = []
        elif t in ("td", "th") and self.cur is not None: self.cell = []
        elif t == "a": self._a = [a.get("href", ""), []]
        elif t in ("h1", "h2", "h3", "h4"): self._h = []
    def handle_endtag(self, t):
        if t in ("td", "th") and self.cell is not None and self.cur is not None:
            self.cur.append(" ".join("".join(self.cell).split())); self.cell = None
        elif t == "tr" and self.cur is not None:
            self.rows.append(self.cur); self.text.append(("row", self.cur)); self.cur = None
        elif t == "a" and self._a:
            self.links.append((self._a[0], " ".join("".join(self._a[1]).split()))); self._a = None
        elif t in ("h1", "h2", "h3", "h4") and self._h is not None:
            h = " ".join("".join(self._h).split()); self.heads.append(h); self.text.append(("h", h)); self._h = None
    def handle_data(self, s):
        if self.cell is not None: self.cell.append(s)
        if self._a: self._a[1].append(s)
        if self._h is not None: self._h.append(s)
        if self.cur is None and self.cell is None and s.strip() and re.match(r"\s*Ronda \d", s): self.text.append(("h", s.strip()))


def parse(url):
    p = Tables(); p.feed(get_text(url)); return p


def leaderboard(tid):
    p = parse(f"{SITE}/torneos/clasificacion/{tid}")
    title = p.heads[0] if p.heads else ""
    mine = next(((h, t) for h, t in p.links if NAME.search(t) and "/ficha/" in h), None)
    row = next((r for r in p.rows if any(NAME.search(c) for c in r)), None)
    return title, mine, row, p


def card(ficha):
    """-> course pars (18) and {round: 18 scores} from a player's ficha page."""
    p = parse(f"{SITE}{ficha}")
    pars, rounds, rnd = None, {}, None
    for kind, v in p.text:
        if kind == "h":
            m = re.search(r"Ronda (\d)", v)
            if m: rnd = int(m[1])
            continue
        cells = [c for c in v if c != ""]
        if not cells: continue
        nums = [int(x) for x in cells[1:] if x.isdigit()]
        if cells[0].lower() == "par" and len(nums) >= 21: pars = nums[:9] + nums[10:19]
        if cells[0].lower() == "golpes" and len(nums) >= 21 and rnd:
            rounds[rnd] = nums[:9] + nums[10:19]
    return pars, rounds


def main(a):
    found = load_json("rfeg_found.json", {})
    for tid in range(a.start, a.end + 1):
        if str(tid) in found and not a.refresh: continue
        try:
            title, mine, row, _ = leaderboard(tid)
        except Exception as e:   # noqa: BLE001
            log(f"  {tid}: {e}"); time.sleep(1); continue
        rec = {"title": title}
        if mine or row:
            rec.update(ficha=mine[0] if mine else "", row=row or [])
            if mine:
                time.sleep(1)
                try:
                    pars, rounds = card(mine[0])
                    rec.update(pars=pars, rounds={str(k): v for k, v in rounds.items()})
                except Exception as e:   # noqa: BLE001
                    rec["error"] = str(e)
            log(f"  {tid}: {title}  ->  {' '.join(row or [])[:90]}  cards: {len(rec.get('rounds') or {})}")
        found[str(tid)] = rec
        save_json("rfeg_found.json", found)
        time.sleep(1)
    if a.write: write(found)


def write(found):
    """Append cards whose round totals equal a WAGR event's round scores."""
    with open(os.path.join(ROOT, "data", "events.csv"), encoding="utf-8") as f:
        evs = [e for e in csv.DictReader(f) if e["wagr_event_id"] and e["r1"]]
    have = open(os.path.join(RAW, "rfeg_mitarjeta.txt"), encoding="utf-8").read()
    out = []
    for tid, rec in found.items():
        rs, pars = rec.get("rounds"), rec.get("pars")
        if not rs or not pars: continue
        tots = [sum(rs[k]) for k in sorted(rs, key=int)]
        ev = next((e for e in evs if [int(e[f"r{i}"]) for i in range(1, 5) if e[f"r{i}"]] == tots), None)
        if not ev:
            log(f"  {tid} {rec['title']}: rounds {tots} match no WAGR event; not written"); continue
        wid = ev["wagr_event_id"]
        if f"C|{wid}|" in have: continue
        fmt = lambda v: ",".join(map(str, v[:9] + [sum(v[:9])] + v[9:] + [sum(v[9:]), sum(v)]))
        out.append(f"# {rec['title']}: {SITE}{rec['ficha']}")
        for k in sorted(rs, key=int):
            out.append(f"C|{wid}|{k}|{ev['course'] or rec['title']}|{fmt(pars)}|{fmt(rs[k])}")
        log(f"  + {ev['event']} ({ev['date']}): {len(rs)} cards")
    if out:
        with open(os.path.join(RAW, "rfeg_mitarjeta.txt"), "a", encoding="utf-8") as f:
            f.write("\n".join(out) + "\n")
        log("added; also add CARD_SRC entries in build_data.py if you want the source link per event")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--from", dest="start", type=int, default=1)
    ap.add_argument("--to", dest="end", type=int, default=160)
    ap.add_argument("--write", action="store_true")
    ap.add_argument("--refresh", action="store_true", help="re-read tournaments already scanned")
    main(ap.parse_args())
