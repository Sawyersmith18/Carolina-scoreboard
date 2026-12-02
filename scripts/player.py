"""Per-player settings for the shared dashboard code.

Each player's repository has a player.json at its root (next to raw/ and site/). Anything it leaves out falls back
to the defaults written into the scripts, which are Carolina López-Chacarra's, so her repository builds exactly as
before with or without the file.

  name, first, last, photo, photo_alt, meta     masthead text and picture (site/img/<photo>)
  site.replace       [[file, old, new], ...]   exact text swaps in site/index.html, site/app.js or site/styles.css
                                               (each "old" must be found, so a code change that breaks one is caught)
  site.hide          [section ids]             widgets left out of the page (kept in the HTML, hidden)
  site.move          [[section, after], ...]   put a widget after another one
  site.css           extra CSS appended to styles.css (colours, fonts)
  site.scripts       [files]                   extra site/ scripts added at the end of the page
  build.*            settings read by build_data.py (see there)
"""
import json, os


def load(root):
    p = os.path.join(root, "player.json")
    if not os.path.exists(p): return {}
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def get(cfg, path, default=None):
    cur = cfg
    for k in path.split("."):
        if not isinstance(cur, dict) or k not in cur: return default
        cur = cur[k]
    return cur
