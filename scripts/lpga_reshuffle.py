"""LPGA reshuffle history, for the planner's reshuffle tracker (raw/entry/lpga_<year>.json).

Collects one full LPGA season: the priority list at the start, after the first reshuffle and after the
second, plus every field with each player's finish and points. From that, scripts/entry_history.py
--summarize works out how many points the conditional members (categories 15-20) had at each reshuffle
and how many full fields they got into afterwards.
Run in GitHub Actions:  python scripts/lpga_reshuffle.py [year]"""
import json, os, re, sys, time
from common import RAW, get_json, log

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from entry_history import pdf_text   # noqa: E402

L = "https://www.lpga.com"
LISTS = {
    2025: {"start": f"{L}/-/media/files/priority-list/2025/2025-lpga-tour-priority-list-draft_start-of-season.pdf",
           "reshuffle1": f"{L}/-/media/files/priority-list/2025/2025-lpga-tour-priority-list_reshuffle1.pdf",
           "reshuffle2": f"{L}/-/media/files/priority-list/2025/2025-lpga-tour-priority-list_080425.pdf",
           "september": f"{L}/-/media/files/priority-list/2025/2025-lpga-tour-priority-list9125.pdf"},
}
GUESS_2026 = [f"{L}/-/media/files/priority-list/2026/{n}" for n in (
    "2026-lpga-tour-priority-list-draft_start-of-season.pdf", "2026-lpga-tour-priority-list_start-of-season.pdf",
    "2026-lpga-tour-priority-list_reshuffle1.pdf", "2026-lpga-tour-priority-list_reshuffle2.pdf",
    "2027-lpga-tour-priority-list-draft_start-of-season.pdf")] + [f"{L}/-/media/files/priority-list/2027/2027-lpga-tour-priority-list-draft_start-of-season.pdf"]


def parse_numeric_list(text):
    """'367.  Name' rows under numbered category headings ('19. Points #126-150: ...')."""
    rows, cat = [], None
    for line in text.splitlines():
        m = re.match(r"\s*(\d{1,2})\.\s+([A-Z][^:]{2,80}):", line)
        if m and int(m.group(1)) <= 25 and not re.match(r"\s*\d{1,2}\.\s+[A-Z][a-z]+ [A-Z]", line.split(":")[0] + " x"):
            cat = int(m.group(1)); continue
        for num, name in re.findall(r"(\d{1,3})\.\s+([A-Z][^\d*]+?)(?=\s{2,}\d{1,3}\.|\s*\*|\s*$)", line):
            nm = re.sub(r"\s+", " ", name).strip()
            if nm and ":" not in nm and not re.search(r"Priority|Members|Players|List|Category|Tour|Points|Winner", nm):
                rows.append({"n": int(num), "name": nm, "cat": cat})
    seen, out = set(), []
    for r in sorted(rows, key=lambda r: r["n"]):
        if r["n"] not in seen: seen.add(r["n"]); out.append(r)
    return out


def season_fields(year):
    lst = get_json(f"{L}/-/tournaments/list?year={year}", tries=2, referer=L + "/")["result"]
    evs = [t for m in lst.get("months", []) for t in m.get("list", []) if t.get("tournamentCode")]
    out, shown = [], False
    for t in evs:
        try:
            res = get_json(f"{L}/-/tournaments/results?code={t['tournamentCode']}&year={year}", tries=2, referer=L + "/")["result"] or {}
        except Exception as ex:   # noqa: BLE001
            log(f"  {t.get('name')}: no results ({ex})"); time.sleep(1.5); continue
        if not shown and res.get("entries"):
            shown = True; log("  sample entry keys: " + json.dumps(sorted(res["entries"][0].keys())) + "\n  " + json.dumps(res["entries"][0])[:900])
        pl = []
        for en in res.get("entries") or []:
            p = en.get("player") or {}
            n = " ".join(x for x in (p.get("firstName"), p.get("lastName")) if x) or p.get("name", "")
            pts = next((en[k] for k in en if re.search(r"point", k, re.I) and isinstance(en[k], (int, float, str))), None)
            pl.append({"name": n, "pos": en.get("position") or en.get("pos"), "pts": pts, "started": bool([s for s in en.get("scores") or [] if str(s).isdigit()])})
        tour = res.get("tournament") or {}
        out.append({"code": t["tournamentCode"], "name": t.get("name"), "dates": t.get("dateRange"), "start": tour.get("startDate") or t.get("startDate"),
                    "players": pl})
        log(f"  {t.get('dateRange')} {t.get('name')}: {sum(1 for x in pl if x['started'])} starters")
        time.sleep(1.5)
    return out


def main():
    year = int(sys.argv[1]) if len(sys.argv) > 1 else 2025
    for u in GUESS_2026:
        try:
            t = pdf_text(u); log(f"FOUND {u}: {len(t)} chars")
        except Exception as ex:   # noqa: BLE001
            log(f"no {u.rsplit('/', 1)[-1]} ({str(ex)[:60]})")
        time.sleep(1.5)
    lists = {}
    for k, u in LISTS.get(year, {}).items():
        try:
            rows = parse_numeric_list(pdf_text(u)); lists[k] = {"url": u, "players": rows}
            cats = {}
            for r in rows: cats[r["cat"]] = cats.get(r["cat"], 0) + 1
            log(f"  list {k}: {len(rows)} players; by category {dict(sorted((str(a), b) for a, b in cats.items()))}")
        except Exception as ex:   # noqa: BLE001
            log(f"  list {k}: not readable ({ex})")
        time.sleep(1.5)
    out = {"season": year, "lists": lists, "events": season_fields(year)}
    os.makedirs(os.path.join(RAW, "entry"), exist_ok=True)
    with open(os.path.join(RAW, "entry", f"lpga_{year}.json"), "w", encoding="utf-8") as f: json.dump(out, f, ensure_ascii=False)
    log(f"lpga reshuffle: wrote raw/entry/lpga_{year}.json")


if __name__ == "__main__":
    main()
