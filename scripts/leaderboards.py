"""Display-only historical leaderboards, separate from field-statistics inputs."""
import glob
import gzip
import json
import os
import re
import unicodedata

def _key(name):
    return re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFKD", name or "").encode("ascii", "ignore").decode().lower())

def build(root, events, cfg):
    from field_stats import team_board
    event_by_id = {e["id"]: e for e in events}
    raw = os.path.join(root, "raw")
    generic = cfg.get("build", {}).get("data") == "generic"
    player_name = cfg.get("name") or "Carolina López-Chacarra"
    def is_self(p):
        if generic:
            return str(p.get("id")) == "self" or _key(p.get("name")) == _key(player_name)
        return str(p.get("id")) in {"104972", "5201213", "390386", "396644", "912803", "self"} or "chacarra" in _key(p.get("name"))
    boards = {}
    for path in sorted(glob.glob(os.path.join(raw, "field", "*.json.gz"))):
        with gzip.open(path, "rt", encoding="utf-8") as f:
            field = json.load(f)
        eid = field.get("event_id")
        if eid not in event_by_id or team_board(field):
            continue
        players = []
        for p in field.get("players", []):
            name = p.get("name")
            if not name:
                continue
            scores = {int(k): v["score"] for k, v in p.get("rounds", {}).items()
                      if str(k).isdigit() and isinstance(v.get("score"), (int, float)) and v["score"] > 0}
            mine = is_self(p)
            players.append({"name": name, "pos": p.get("pos") or "", "rounds": scores,
                            "total": sum(scores.values()) if scores else None, "self": mine})
        if not players or not any(p["rounds"] for p in players):
            continue
        expected = event_by_id[eid].get("field")
        partial = bool(field.get("missing_cut") or field.get("partial") or
                       isinstance(expected, (int, float)) and expected > len(players))
        boards[eid] = {"coverage": "partial" if partial else "complete",
                       "source": field.get("source") or "", "players": players}
    # Opt-in historical score sheets. Never feed these rows back to the stats engine.
    for path in sorted(glob.glob(os.path.join(raw, "barrington_*.json"))):
        with open(path, encoding="utf-8") as f:
            season = json.load(f)
        for eid, ev in season.get("events", {}).items():
            if eid not in event_by_id or eid in boards or not ev.get("leaderboard"):
                continue
            players = []
            for p in ev["leaderboard"]:
                name = p.get("name")
                if not name:
                    continue
                score = p.get("score")
                mine = _key(name) == _key(season.get("player", player_name))
                pos = p.get("position") or (event_by_id[eid].get("pos") if mine else "") or ""
                players.append({"name": name, "pos": pos, "rounds": {1: score} if isinstance(score, (int,float)) and score > 0 else {},
                                "total": score if isinstance(score, (int,float)) and score > 0 else None, "self": mine})
            if players:
                players.sort(key=lambda p: (p["total"] is None, p["total"] or 0))
                boards[eid] = {"coverage": "partial" if "partial" in ev.get("coverage", "") else "complete",
                               "source": season.get("source", ""), "players": players}
    # Arrays keep the payload compact; only publish leaderboard facts, not raw metadata.
    return {eid: {"coverage": b["coverage"], "source": b["source"],
                  "rows": [[p["name"], p["pos"], p["total"], p["rounds"], int(p["self"])] for p in b["players"]]}
            for eid, b in boards.items()}
