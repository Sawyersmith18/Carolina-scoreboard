"""Fill raw/weather.json with daily weather for each event that has a course pin and exact dates.

Source: Open-Meteo historical weather API (free, no key): daily max temperature, max wind, max gust and rain
at the course's coordinates for every day of the event. Runs as part of update.py; only events not yet
stored are fetched, a few dozen per run, so the first run backfills over several runs.

  python scripts/weather.py            # fetch up to 40 missing events
  python scripts/weather.py --limit 200
"""
import argparse, csv, os, sys
from datetime import date, timedelta
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import get_json, load_json, save_json, log, ROOT

API = ("https://archive-api.open-meteo.com/v1/archive?latitude={lat}&longitude={lon}&start_date={a}&end_date={b}"
       "&daily=temperature_2m_max,wind_speed_10m_max,wind_gusts_10m_max,precipitation_sum&timezone=auto&windspeed_unit=kmh")


def parse(js):
    d = js.get("daily") or {}
    keys = ("temperature_2m_max", "wind_speed_10m_max", "wind_gusts_10m_max", "precipitation_sum")
    return [{"d": t, "t": d[keys[0]][i], "w": d[keys[1]][i], "g": d[keys[2]][i], "r": d[keys[3]][i]}
            for i, t in enumerate(d.get("time") or [])]


def run(limit=40):
    store = load_json("weather.json", {})
    path = os.path.join(ROOT, "data", "events.csv")
    if not os.path.exists(path):
        log("weather: build data first"); return 0
    todo = [e for e in csv.DictReader(open(path, encoding="utf-8"))
            if e["lat"] and e["date_precision"] == "day" and e["event_id"] not in store
            and (e["end"] or e["date"]) < (date.today() - timedelta(days=5)).isoformat()]
    n = 0
    for e in todo[:limit]:
        try:
            days = parse(get_json(API.format(lat=e["lat"], lon=e["lon"], a=e["date"], b=e["end"] or e["date"])))
        except Exception as ex:   # noqa: BLE001 - weather is optional
            log(f"  ! weather {e['event_id']}: {ex}"); continue
        if days:
            store[e["event_id"]] = days; n += 1
    if n: save_json("weather.json", store)
    log(f"weather: {n} event(s) added, {max(0, len(todo) - limit)} left for later runs")
    return n


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--limit", type=int, default=40)
    run(ap.parse_args().limit)
