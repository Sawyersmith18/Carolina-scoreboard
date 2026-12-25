"""Research only (branch research/spanish-juniors): read Spanish federation news for her name. Writes out/, commits nothing."""
import concurrent.futures as cf, html, json, os, re, sys, time, urllib.request, urllib.parse
UA = {"User-Agent": "Mozilla/5.0 (compatible; carolina-scoreboard research; one request a second)"}
os.makedirs("out", exist_ok=True)
def get(u, tries=2, raw=False):
    u = urllib.parse.quote(u, safe=":/?&=%#+,;@~")
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=40) as r: b = r.read()
            return b if raw else b.decode("utf-8", "replace")
        except Exception as e:
            if i == tries - 1: raise
            time.sleep(3)
def text(h):
    h = re.sub(r"(?is)<(script|style|noscript)\b.*?</\1>", " ", h); h = re.sub(r"(?i)<(br|/p|/div|/li|/tr|/h\d)\b[^>]*>", "\n", h); h = html.unescape(re.sub(r"<[^>]+>", " ", h))
    return re.sub(r"[ \t\xa0]+", " ", re.sub(r"\s*\n\s*", "\n", h)).strip()
def probe():
    for u in ["https://fedgolfmadrid.com/robots.txt", "https://fedgolfmadrid.com/noticia/lista/comite/juvenil/123", "https://fedgolfmadrid.com/noticia/lista/comite/juvenil/1",
              "https://fedgolfmadrid.com/noticia/torneo-y-entrega-de-trofeos-ganadores-juvenil-2013/3851", "https://rfegolf.es/robots.txt", "https://rfegolf.es/noticias", "https://www.rfegolf.es/robots.txt",
              "https://www.nextcaddy.com/robots.txt", "https://www.golfdirecto.com/robots.txt", "https://mitarjeta.golf/robots.txt"]:
        try:
            t = get(u); print("=====", u, len(t)); L = sorted(set(re.findall(r'href="([^"]+)"', t)))
            print(text(t)[:1500] if "robots" in u else text(t)[:1200]); print("LINKS", [x for x in L if re.search(r"noticia|lista|comite|resource|upload|pdf|result", x)][:60])
        except Exception as e: print("=====", u, "ERR", e)
        time.sleep(1.2)

HER = re.compile(r"chacarra", re.I)
def pdf(b):
    import io, pypdf
    r = pypdf.PdfReader(io.BytesIO(b)); out = []
    for pg in r.pages:
        try: out.append(pg.extract_text(extraction_mode="layout") or "")
        except Exception: out.append(pg.extract_text() or "")
    return out
def save(name, obj): json.dump(obj, open(f"out/{name}.json", "w"), ensure_ascii=False, indent=0)
def body(h, a="Más noticias", b="Tel:"):
    t = text(h); i = t.find(a); t = t[i + len(a):] if i >= 0 else t; j = t.rfind("\nCompeticiones\nServicios\nClubes"); return t[:j] if j > 0 else t
def fgm():
    """Madrid federation: every article of the youth, women's and high-performance committees up to 2021, and the result files they link to."""
    B = "https://fedgolfmadrid.com"; arts = {}
    def lists(path):
        first = get(f"{B}{path}/1"); last = max([int(x) for x in re.findall(re.escape(path) + r"/(\d+)", first)] or [1])
        print("list", path, "pages", last); n = last; seen_pages = 0
        while n >= 1:
            try: h = get(f"{B}{path}/{n}")
            except Exception as e: print("  list", n, e); n -= 1; continue
            new = 0
            for u, i in re.findall(r'href="(/noticia/[^"]+/(\d+))"', h):
                if i not in arts: arts[i] = u; new += 1
            ids = sorted(int(i) for i in re.findall(r'href="/noticia/[^"]+/(\d+)"', h)); seen_pages += 1
            print("  page", n, len(h), "ids", ids[:1], ids[-2:], "new", new); time.sleep(1)
            if len(h) > 600000 and new > 60: n = max(1, n - 8) if n > 1 else 0   # these pages carry many earlier ones too
            else: n -= 1
            if seen_pages > 260: break
    for c in ("juvenil", "amateur-femenino", "amateur-femenino-competicion", "alta-competicion"):
        try: lists(f"/noticia/lista/comite/{c}")
        except Exception as e: print("list", c, "ERR", e)
    todo = sorted((int(i), u) for i, u in arts.items() if int(i) < 14600)
    print("articles", len(todo)); found, files, titles = [], {}, []
    for k, (i, u) in enumerate(todo):
        try: h = get(B + u)
        except Exception as e: print("  art", i, e); continue
        t = body(h); titles.append([i, u, t[:160]])
        L = sorted(set(html.unescape(x) for x in re.findall(r'href="([^"]+)"', h) if re.search(r"\.(pdf|xlsx?|docx?|html?)(\?|$)|/resource/|/upload/", x, re.I)))
        for f in L: files.setdefault(f, []).append(i)
        if HER.search(t): found.append({"id": i, "url": B + u, "text": t[:9000], "files": L})
        if k % 100 == 0: print("  ", k, i, "found", len(found), "files", len(files)); save("fgm_articles", found); save("fgm_files", files); save("fgm_titles", titles)
        time.sleep(0.8)
    common = {f for f, a in files.items() if len(a) > 40}
    save("fgm_articles", found); save("fgm_files", files); save("fgm_titles", titles)
    F = [f for f in files if f not in common and re.search(r"\.pdf|/resource/", f, re.I)]; print("files", len(F)); hits = []; big = 0
    for k, f in enumerate(F):
        try:
            b = get(f if f.startswith("http") else B + "/" + f.lstrip("/"), raw=True)
            if b[:4] == b"%PDF":
                pg = pdf(b); P = [(n, t) for n, t in enumerate(pg) if HER.search(t)]
                if any(re.search(r"carolina", t, re.I) for _, t in P): hits.append({"file": f, "articles": files[f], "n": len(pg), "head": pg[0][:700], "pages": [[n, t[:14000]] for n, t in P[:12]]})
        except Exception as e: print("  file", f[:90], str(e)[:80])
        if k % 100 == 0: print("  file", k, "hits", len(hits)); save("fgm_pdf", hits)
        time.sleep(0.8)
    save("fgm_pdf", hits); print("DONE articles", len(found), "pdf hits", len(hits))
def rfeg():
    """Spanish federation: youth-related news and the youth committee's magazine."""
    hits, mags = [], []
    for n in range(50, 93):
        y = 2013 + (n - 57) // 4; ok = False
        for yy in (y, y + 1, y - 1):
            for nm in (f"MRG{n}.pdf", f"MRG {n}.pdf", f"mrg{n}.pdf", f"MRG_{n}.pdf", f"MRG{n}_web.pdf"):
                u = f"https://rfegolf.es/ArtculosDocumento/MI REVISTA DE GOLF/Mi Revista de Golf {yy}/{nm}"
                try: b = get(u, tries=1, raw=True)
                except Exception: time.sleep(0.4); continue
                if b[:4] != b"%PDF": continue
                ok = True; pg = pdf(b); P = [[i, t] for i, t in enumerate(pg) if HER.search(t)]
                mags.append({"n": n, "url": u, "pages": P, "size": len(pg)}); print("mag", n, yy, nm, len(pg), "pages with name", len(P)); save("rfeg_mags", mags); break
            if ok: break
        if not ok: print("mag", n, "not found")
    ix = get("https://rfegolf.es/sitemap_index.xml"); maps = re.findall(r"<loc>([^<]+)</loc>", ix); print("sitemaps", maps[:80])
    urls = []
    for m in maps:
        if not re.search(r"noticia|post", m) or "categoria" in m: continue
        try: urls += re.findall(r"<loc>([^<]+)</loc>", get(m)); time.sleep(0.8)
        except Exception as e: print(m, e)
    urls = sorted(set(urls)); print("news urls", len(urls))
    rx = re.compile(r"chacarra|infantil|alevin|benjamin|cadete|sub-?1[2468]|juvenil|puntuable|evian|junior|girls|young-masters|cuadrangular|interautonomic|autonomicas|match-|esmond|duke-of-york|cantera|promesas|u21|u18|european?-?girls|europeo-sub|orange-bowl|vagliano|copa-de-s-?-?m-la-reina|copa-de-la-reina|amateur-femenin|campeonato-de-espana-(individual-)?femen", re.I)
    T = [u for u in urls if "/noticia/" in u and rx.search(u) and not re.search(r"20(2[3-7])", u)]; print("to read", len(T)); save("rfeg_urls", urls)
    for k, u in enumerate(T):
        try: t = text(get(u))
        except Exception as e: print("  ", u[-70:], str(e)[:60]); time.sleep(0.6); continue
        if HER.search(t) and re.search("carolina", t, re.I): hits.append({"url": u, "text": t[:14000]})
        if k % 100 == 0: print("  ", k, "hits", len(hits)); save("rfeg_news", hits)
        time.sleep(0.6)
    save("rfeg_news", hits); print("DONE", len(hits))

def extra():
    out = {}
    def keep(u, raw):
        if raw[:4] == b"%PDF":
            pg = pdf(raw); P = [[n, t[:16000]] for n, t in enumerate(pg) if HER.search(t)]; out[u] = {"n": len(pg), "pages": P}; print("pdf", u[-90:], len(pg), "with name", len(P))
        else:
            t = text(raw.decode("utf-8", "replace")); out[u] = {"text": t[:60000]}; print("html", u[-90:], len(t), "name", bool(HER.search(t)))
        save("extra", out)
    U = ["https://rfegolf.es/ArtculosDocumento/Comité Profesionales/2026/2026 Pro Spain Team - DOSSIER.pdf", "https://www.europeangolfrankings.com/players/18524", "https://fedgolfmadrid.com/transparencia/lista", "https://fedgolfmadrid.com/publicaciones",
         "https://www.realclublamoraleja.com/robots.txt", "https://www.golfcv.com/?s=chacarra", "https://golfcv.com/?s=lopez-chacarra", "https://www.fvgolf.com/es/?s=lopez-chacarra", "https://www.andaluciagolf.com/?s=lopez-chacarra", "https://www.holegolf.com/robots.txt", "https://www.golfgalicia.org/robots.txt", "https://www.fcgolf.cat/robots.txt", "https://www.golfcastillalamancha.com/robots.txt", "https://www.fgpa.es/robots.txt"]
    for u in U:
        try: keep(u, get(u, raw=True))
        except Exception as e: print("ERR", u, str(e)[:100])
        time.sleep(1)
    h = get("https://fedgolfmadrid.com/noticia/lista"); M = sorted(set(re.findall(r'href="([^"]*(?:memoria|transparen|publicac|competicion|resultado)[^"]*)"', h, re.I))); print("menu", M[:60])
    allm = set()
    for m in M[:25]:
        try:
            x = get(m if m.startswith("http") else "https://fedgolfmadrid.com" + m); L = re.findall(r'<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', x, re.S)
            for href, t in L:
                t = text(t)
                if re.search(r"memoria|resultad|ranking", t, re.I) or re.search("memoria", href, re.I): allm.add((t[:80], href))
        except Exception as e: print("ERR", m, str(e)[:80])
        time.sleep(1)
    print("memorias", sorted(allm)[:80])
    for t, href in sorted(allm):
        if not re.search(r"memoria.*(201[0-9]|202[01])", t + " " + href, re.I): continue
        try: keep(href if href.startswith("http") else "https://fedgolfmadrid.com" + href, get(href if href.startswith("http") else "https://fedgolfmadrid.com" + href, raw=True)); print("   ^", t)
        except Exception as e: print("ERR", t, str(e)[:80])
        time.sleep(1)

def near(t, w=2, cap=2600):
    L = [x.rstrip() for x in t.split("\n") if x.strip()]; keep_ = set()
    for k, x in enumerate(L):
        if HER.search(x): keep_ |= set(range(max(0, k - w), min(len(L), k + w + 1)))
    out, last = [], None
    for k in sorted(keep_):
        if last is not None and k > last + 1: out.append("..")
        out.append(re.sub(r"\s{3,}", "  ", L[k])[:420]); last = k
    return "\n".join(out)[:cap]
def show(name, a="0", b="100000"):
    for f in sorted(os.listdir("prev")):
        if not f.startswith(name): continue
        J = json.load(open("prev/" + f)); print("@@@", f, len(J))
        if f == "fgm_articles.json":
            for x in J[int(a):int(b)]:
                L = [l for l in x["text"].split("\n") if l.strip()]; print("\n#", x["id"], x["url"].split("/")[-2][:150]); print("  |", " ".join(L[:7])[:260]); print(near(x["text"], 1, 1500)); print("  files", [z for z in x["files"] if "RFNKdlBW" not in z][:8])
        elif f in ("fgm_pdf.json", "rfeg_mags.json"):
            for x in J[int(a):int(b)]:
                print("\n#", x.get("file") or x.get("url"), "articles", x.get("articles")); print("  |", " ".join((x.get("head") or "").split())[:300])
                for n, t in x["pages"]:
                    if re.search("carolina", t, re.I): print("  p", n, "::", " ".join(t.split())[:160]); print(near(t, 1, 1500))
        elif f == "rfeg_news.json":
            for x in J[int(a):int(b)]:
                L = [l for l in x["text"].split("\n") if l.strip()]; d = re.search(r"\d\d?/\d\d?/20\d\d|\d\d? \w+,? 20\d\d", x["text"]); print("\n#", x["url"].split("/")[-1][:150], d and d.group(0)); print(near(x["text"], 1, 1700))
        elif f == "extra.json":
            for u, x in J.items(): print("\n#", u); print((x.get("text") or "")[:3000] if "robots" not in u else ""); [print("p", n, near(t, 3, 3000)) for n, t in x.get("pages", [])]
def stats():
    h = get("https://fedgolfmadrid.com/transparencia/estadistica"); L = [(text(t)[:90], html.unescape(u)) for u, t in re.findall(r'<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', h, re.S)]
    L = [x for x in L if re.search(r"memoria|/resource/|upload", x[0] + x[1], re.I)]; print("LIST", L)
    for t, u in L:
        if not re.search(r"20(1[0-9]|2[01])", t): continue
        try: b = get(u if u.startswith("http") else "https://fedgolfmadrid.com" + u, raw=True)
        except Exception as e: print("ERR", t, e); continue
        if b[:4] != b"%PDF": print("not pdf", t); continue
        pg = pdf(b); print("\n#### ", t, len(pg))
        for n, x in enumerate(pg):
            if re.search(r"carolina", x, re.I) and HER.search(x) or re.search(r"chacarra\s+coto,?\s*carolina", x, re.I): print("  p", n, "::", " ".join(x.split())[:200]); print(near(x, 2, 3500))
        time.sleep(1)
SITES = ["golfcv.com", "www.golfcv.com", "www.fmgolf.es", "www.fga.org", "rfga.org", "golfandalucia.com", "portal.golfandalucia.com", "www.rfga.org", "www.andaluciagolf.com", "www.catgolf.com", "www.fcgolf.cat", "www.fvgolf.com", "fvgolf.com", "www.fgolfasturias.com", "www.fedegolfasturias.com", "www.fgalicia.golf", "www.fggolf.com", "www.federaciongallegadegolf.com", "www.golfcastillalamancha.com", "www.fgclm.es", "www.fgolfclm.com", "www.fedgolfcyl.com", "www.fgolfcyl.org", "www.federacioncanariadegolf.com", "www.fbgolf.com", "www.fnavarragolf.com", "www.fcantabragolf.com", "www.federacioncantabradegolf.com", "www.aragongolf.com", "www.fedexgolf.org", "www.realclublamoraleja.com", "www.golflamoraleja.com", "www.rshecc.es", "www.clubcampovilla.com", "www.clublasencinas.com", "www.golfescorpion.com", "www.lacostepromesas.com", "www.tengolf.es", "golfinone.es", "www.golfconfidencial.com", "www.crosswater.es", "www.golfindustria.es", "www.noticiasdegolf.com", "www.madridgolf.es", "www.uskidsgolf.com", "tournaments.uskidsgolf.com", "www.ffgolf.org", "www.evianchampionship.com", "www.englandgolf.org", "www.ega-golf.ch"]
def robots():
    import socket
    for s in SITES:
        try: r = get(f"https://{s}/robots.txt", tries=1); r = r if "<html" not in r.lower() else "(no robots file)"
        except Exception as e:
            print("==", s, "ERR", str(e)[:70]); continue
        groups = re.split(r"(?im)^(?=user-agent:)", r); mine = [g for g in groups if re.match(r"(?i)user-agent:\s*(\*|.*(claude|anthropic|gptbot|ccbot))", g)]
        print("==", s, "|", " ".join(" ".join(mine).split())[:500])
WP = ["golfcv.com", "www.andaluciagolf.com", "www.fgclm.es", "fgolfcyl.org", "rshecc.es", "www.golfinone.es", "federacioncantabradegolf.com", "fnavarragolf.com", "www.golfindustria.es", "fbgolf.com", "ten-golf.com", "gfgolf.com", "www.fvgolf.com", "www.fggolf.com", "www.aragongolf.com", "www.golfconfidencial.com", "gacetinmadrid.com", "www.visibilitas.com"]
def sites():
    """Each site's own search for her name, then the matching pages dated up to early 2021 (robots.txt allows these)."""
    def one(site):
        got, urls, log = [], {}, []
        for q in ("chacarra",):
            for n in range(1, 13):
                u = f"https://{site}/" + (f"page/{n}/" if n > 1 else "") + f"?s={q}"
                try: h = get(u, tries=1)
                except Exception as e: log.append(f"{n}:{str(e)[:40]}"); break
                L = {html.unescape(x) for x in re.findall(r'href="(https?://[^"#?]+)"', h) if site.replace("www.", "") in x and not re.search(r"/(page|tag|category|categoria|author|wp-|feed|etiqueta)(/|-)|\.(css|js|png|jpg|webp|xml|ico|svg)", x)}
                new = [x for x in L if x not in urls]
                for x in new: urls[x] = n
                time.sleep(1.2)
                if not new: break
        # links that appear on every page of results are menus; keep long slugs only
        C = [x for x in urls if len(x.rstrip("/").split("/")[-1]) > 18 or x.endswith(".pdf")]
        for x in C[:260]:
            try: b = get(x, tries=1, raw=True)
            except Exception: continue
            if b[:4] == b"%PDF":
                pg = pdf(b); P = [[n, t[:14000]] for n, t in enumerate(pg) if HER.search(t)]
                if P: got.append({"url": x, "pages": P, "text": ""})
            else:
                t = text(b.decode("utf-8", "replace")); pd = re.findall(r'href="([^"]+\.pdf)"', b.decode("utf-8", "replace"))
                if HER.search(t) and re.search("carolina", t, re.I): d = re.search(r'"datePublished":"([^"]+)"|article:published_time" content="([^"]+)"', b.decode("utf-8", "replace")); got.append({"url": x, "date": d and (d.group(1) or d.group(2)), "text": t[:14000], "pages": [], "pdf": pd[:12]})
            time.sleep(1.2)
        return site, len(urls), len(C), got, log
    allg = []
    with cf.ThreadPoolExecutor(8) as ex:
        for site, a, b, got, log in ex.map(one, WP):
            print("SITE", site, "links", a, "read", b, "with her", len(got), log); allg += got; save("sites", allg)
    showsites(allg)
def showsites(allg):
    for x in sorted(allg, key=lambda x: str(x.get("date"))):
        if x.get("date") and x["date"][:4] > "2021": print("later:", x["date"][:10], x["url"].rstrip("/").split("/")[-1][:90]); continue
        print("\n#", x.get("date"), x["url"]); print(near(x["text"], 1, 1500)); [print("p", n, near(t, 2, 1500)) for n, t in x["pages"] if re.search("carolina", t, re.I)]; print("  pdf", x.get("pdf"))
def fetch(fn="urls.txt", w="2"):
    out = []
    for u in open(fn).read().split("\n"):
        u = u.strip()
        if not u: continue
        if "%" in u: u = urllib.parse.unquote(u)
        try: b = get(u, tries=1, raw=True)
        except Exception as e:
            if "www.rfegolf.es" in u:
                try: b = get(u.replace("http://www.", "https://"), tries=1, raw=True)
                except Exception as e2: print("ERR", str(e2)[:60], u[-100:]); time.sleep(1); continue
            else: print("ERR", str(e)[:60], u[-100:]); time.sleep(1); continue
        if b[:4] == b"%PDF":
            pg = pdf(b); print("\n### PDF", len(pg), u); hit = 0
            for n, x in enumerate(pg):
                if re.search(r"carolina", x, re.I) and HER.search(x) or re.search(r"chacarra\s+coto,?\s*carol", x, re.I): hit = 1; print(" p", n, "::", " ".join(x.split())[:260]); print(near(x, int(w), 3000))
            if not hit: print("  not named;", " ".join(pg[0].split())[:160] if pg else "")
        else:
            x = text(b.decode("utf-8", "replace")); print("\n### HTML", len(x), u); print(near(x, int(w), 5000))
        time.sleep(1.1)
def ptext(b):
    import subprocess
    open("/tmp/x.pdf", "wb").write(b); r = subprocess.run(["pdftotext", "-layout", "/tmp/x.pdf", "-"], capture_output=True, text=True, timeout=60).stdout
    if len(r.strip()) < 80: r = subprocess.run(["pdftotext", "/tmp/x.pdf", "-"], capture_output=True, text=True, timeout=60).stdout
    return r
def deep(ids="", w="1"):
    B = "https://fedgolfmadrid.com"; seen = set()
    for i in ids.split(","):
        try: h = get(f"{B}/noticia/x/{i}")
        except Exception as e: print("ERR", i, str(e)[:80]); continue
        t = body(h); L = [html.unescape(x) for x in re.findall(r'href="([^"]+)"', h)]; F = sorted({x for x in L if re.search(r"/upload/|/sites/default/files|\\.pdf|/resource/", x) and not re.search(r"\\.(css|js|png|jpe?g|gif|svg|ico|webp)(\\?|$)", x, re.I)})
        print("\n#### ", i, "|", t[:2600].replace("\n", " / ")); print("  FILES", len(F))
        for f in F[:14]:
            if f in seen: continue
            seen.add(f)
            try: b = get(f if f.startswith("http") else B + "/" + f.lstrip("/"), raw=True)
            except Exception as e: print("   ERR", str(e)[:50], f[-90:]); continue
            if b[:4] != b"%PDF": print("   not pdf", f[-90:]); continue
            x = ptext(b); print("   --", f[-110:], len(x), "::", " ".join(x.split())[:170]); print(near(x, int(w), 1500)); time.sleep(0.8)
        time.sleep(1)
CAR = re.compile(r"carolina\s+(l[oó]pez|ch)|chacarra", re.I)
def main_part(t): return re.split(r"\nCompartir en|\nTodas las noticias", t)[0]
def arts(a="0", b="99999"):
    J = json.load(open("prev/fgm_articles.json")); n = 0; T = json.load(open("prev/fgm_titles.json")); print("ids", min(x[0] for x in T), max(x[0] for x in T), len(T))
    for x in J:
        t = main_part(x["text"]); hits = [l for l in t.split("\n") if CAR.search(l)]
        if not hits or not re.search(r"carolina|chacarra coto", " ".join(hits), re.I): continue
        n += 1
        if not int(a) <= n - 1 < int(b): continue
        L = [l for l in t.split("\n") if l.strip()]; k = L.index("Noticias") if "Noticias" in L else 0
        print("\n#", x["id"], "-".join(L[k + 1:k + 4]), "|", L[k + 4][:230] if len(L) > k + 4 else ""); s = set()
        for l in hits:
            if re.search("carolina", l, re.I) and l not in s and l != L[k + 4]: s.add(l); m = re.search("carolina", l, re.I).start(); print("   >", l[max(0, m - 260):m + 420])
    print("TOTAL", n)
def pdfs():
    F = json.load(open("prev/fgm_files.json")); T = {x[0]: x for x in json.load(open("prev/fgm_titles.json"))}
    U = [f for f, a in F.items() if len(a) <= 40 and re.search(r"\.pdf|/resource/", f, re.I) and not re.search(r"fedgolfclm|/sites/default", f)]
    print("files", len(U)); out = []
    def one(f):
        try: b = get(f if f.startswith("http") else "https://fedgolfmadrid.com/" + f.lstrip("/"), raw=True)
        except Exception as e: return f, None
        return f, b
    for n, f in enumerate(U):
        f, b = one(f); time.sleep(0.6)
        if not b or b[:4] != b"%PDF": continue
        try: x = ptext(b)
        except Exception: continue
        if not re.search(r"chacarra", x, re.I) or not re.search(r"carolina", x, re.I): continue
        i = max(F[f]); P = x.split("\f"); print("\n#", i, " ".join(T.get(i, [0, "", ""])[1].split("/")[-2:-1])[:120], "|", f[-90:])
        for k, pg in enumerate(P):
            if not re.search(r"chacarra[^\n]*carolina|carolina[^\n]*chacarra", pg, re.I): continue
            L = [l for l in pg.split("\n") if l.strip()]; print("  p", k, "::", " / ".join(" ".join(l.split()) for l in L[:5])[:420])
            for j, l in enumerate(L):
                if re.search(r"chacarra[^\n]*carolina|carolina[^\n]*chacarra", l, re.I): print("    ", " ".join(L[j - 1].split())[:210] if j else ""); print("   *", re.sub(r"\s{3,}", "  ", l.strip())[:330])
    print("DONE")
def lists2():
    for u in ["/noticia/lista", "/noticia/lista/1", "/noticia/lista/2", "/noticia/lista/300", "/noticia/lista/600", "/noticia/lista/800", "/noticia/x/3000", "/noticia/x/2000", "/noticia/x/1200", "/noticia/x/3500", "/noticia/x/4500", "/noticia/x/5500", "/noticia/x/6200", "/noticia/x/6600"]:
        try: h = get("https://fedgolfmadrid.com" + u, tries=1)
        except Exception as e: print(u, "ERR", e); continue
        ids = [int(i) for i in re.findall(r'href="/noticia/[^"]+/(\d+)"', h)]; print(u, len(h), "ids", ids[:3], ids[-3:], "pages", re.findall(r'/noticia/lista/(\d+)"', h)[-3:]); print("   ", body(h)[:260].replace("\n", " / ") if "/x/" in u else ""); time.sleep(1)
def older(a="970", b="1743"):
    B = "https://fedgolfmadrid.com"; A = {}
    for n in range(int(a), int(b) + 1):
        try: h = get(f"{B}/noticia/lista/{n}")
        except Exception as e: print("list", n, str(e)[:60]); continue
        for m in re.finditer(r'href="/noticia/([^"/]+)/(\d+)"', h):
            if 900 < int(m.group(2)) < 6760: A[int(m.group(2))] = m.group(1)
        if n % 100 == 0: print("list", n, len(A)); save("older_ids", A)
        time.sleep(0.8)
    save("older_ids", A)
    rx = re.compile(r"chacarra|juven|infantil|alevin|benjamin|cadete|sub-?1|puntuable|navidad|ganadores|circuito|interclub|pitch|menores|escuela|liga|cantera|jovenes|ninos|promesas|espana-reale|homenaje|gala|ranking|trofeo", re.I)
    T = sorted(i for i, s in A.items() if rx.search(s)); print("articles", len(A), "to read", len(T), min(A), max(A)); out = []; tl = []
    for k, i in enumerate(T):
        try: h = get(f"{B}/noticia/x/{i}")
        except Exception: continue
        t = main_part(body(h)); L = [html.unescape(x) for x in re.findall(r'href="([^"]+)"', h)]; F = sorted({x for x in L if re.search(r"/upload/", x) and not re.search(r"\.(css|js|png|jpe?g|gif|svg|ico|webp)(\?|$)", x, re.I)}); P = []
        if re.search(r"chacarra", t, re.I) or F:
            for f in F[:10]:
                try: b2 = get(f if f.startswith("http") else B + "/" + f.lstrip("/"), raw=True); x = ptext(b2) if b2[:4] == b"%PDF" else ""
                except Exception: x = ""
                for l in x.split("\n"):
                    if re.search(r"chacarra[^\n]*carolina|carolina[^\n]*chacarra", l, re.I): P.append([f[-80:], " ".join(x.split())[:200], re.sub(r"\s{3,}", "  ", l.strip())[:300]])
                time.sleep(0.5)
        if re.search(r"carolina[^\n]{0,40}chacarra|chacarra[^\n]{0,20}carolina|carolina l[oó]pez", t, re.I) or P:
            W = [l for l in t.split("\n") if l.strip()]; k0 = W.index("Noticias") if "Noticias" in W else 0; s = set(); print("\n#", i, "-".join(W[k0 + 1:k0 + 4]), "|", W[k0 + 4][:230] if len(W) > k0 + 4 else "")
            for l in W:
                m = re.search(r"carolina", l, re.I)
                if m and l not in s and l != W[k0 + 4]: s.add(l); print("   >", l[max(0, m.start() - 420):m.start() + 420])
            print("   .", " / ".join(W[k0 + 5:k0 + 8])[:500])
            for q in P: print("   *", q)
        time.sleep(0.8)
    print("DONE")
def full(ids, cap="1900"):
    J = {x["id"]: x for x in json.load(open("prev/fgm_articles.json"))}
    for i in ids.split(","):
        x = J.get(int(i))
        if not x: print("\n## ", i, "none"); continue
        W = [l for l in main_part(x["text"]).split("\n") if l.strip()]; k = W.index("Noticias") if "Noticias" in W else 0; seen = []
        for l in W[k + 1:]:
            if l not in seen: seen.append(l)
        print("\n## ", i, " / ".join(seen)[:int(cap)]); print("   F", [f[-60:] for f in x["files"] if "/upload/" in f][:6])
def titles(a="6680", b="11500"):
    for i, u, t in json.load(open("prev/fgm_titles.json")):
        if int(a) <= i <= int(b): print("T", i, u.split("/")[-2][:150])
def pick():
    U = json.load(open("prev/rfeg_urls.json")); rx = re.compile(r"madrid.*(zonal|castilla-la-mancha)|zonal.*madrid|espana-infantil.*201[2-7]|infantil-alevin.*201[2-5]|(evian).*201[67]|evian-junior|match.*inglaterra.*sub-16.*201[78]|match-espana-francia.*2018|sub-16.*2017|benjamin.*2013|alevin.*2014", re.I)
    L = [u for u in U if "/noticia/" in u and rx.search(u)]; print(len(L)); [print("U", u.split("/")[-1]) for u in L]
def slow(slugs):
    for s in slugs.split(","):
        try: t = text(get("https://rfegolf.es/noticia/" + s, tries=1))
        except Exception as e:
            print("STOP", s, e)
            if "429" in str(e): return
            continue
        d = re.search(r"\d\d?/\d\d?/20\d\d|\d\d? \w+,? 20\d\d", t); print("\n##", s, d and d.group(0)); print(near(t, 1, 2600)); time.sleep(9)
def raw(spec):
    """file-part:page,page;..."""
    F = json.load(open("prev/fgm_files.json"))
    for s in spec.split(";"):
        part, pages = s.split(":"); U = [f for f in F if part in f]
        for f in U[:1]:
            try: b = get(f if f.startswith("http") else "https://fedgolfmadrid.com/" + f.lstrip("/"), raw=True)
            except Exception as e: print("ERR", f, e); continue
            P = ptext(b).split("\f"); print("\n#### ", f, len(P))
            for n in (range(len(P)) if pages == "*" else [int(x) for x in pages.split(",") if int(x) < len(P)]):
                L = [l for l in P[n].split("\n") if l.strip()]; k = [i for i, l in enumerate(L) if re.search("chacarra", l, re.I) and re.search("carolina", l, re.I)]
                if not k: continue
                print("---- page", n)
                for l in L[:min(k[0], 16)]: print("H|" + l[:900])
                for i in k:
                    for l in L[max(0, i - 3):i + (14 if "ganadores" in f else 1)]: print("R|" + l[:900])
        time.sleep(1)
def dates():
    A = {int(k): v for k, v in json.load(open("prev/older_ids.json")).items()}
    for a, b in ((1915, 1948), (2412, 2438), (2925, 2945), (3112, 3130), (3508, 3524), (3608, 3624), (4250, 4258), (5509, 5518), (6262, 6275), (6485, 6492), (6696, 6700)):
        print("RANGE", a, b)
        for i in sorted(A):
            if a <= i <= b: print("N", i, A[i][:140])
def body2(ids):
    for i in ids.split(","):
        try: h = get(f"https://fedgolfmadrid.com/noticia/x/{i}")
        except Exception as e: print("ERR", i, e); continue
        t = main_part(body(h)); W = [l for l in t.split("\n") if l.strip()]; k = W.index("Noticias") if "Noticias" in W else 0; s = []
        for l in W[k + 1:]:
            if l not in s: s.append(l)
        print("\n## ", i, " / ".join(s)[:2300]); time.sleep(1)
def links(ids):
    """Every results link in each article (label, address, whether it still opens). Nextcaddy, GolfDirecto and rfegolf are only listed, never opened."""
    for i in ids.split(","):
        try: h = get(f"https://fedgolfmadrid.com/noticia/x/{i}")
        except Exception as e: print("ERR", i, e); continue
        k = h.find("Compartir en"); h = h[:k] if k > 0 else h; seen = set()
        for u, l in re.findall(r'<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', h, re.S):
            l = text(l).replace("\n", " "); u = html.unescape(u)
            if u in seen or not re.search(r"(?i)ver |clasific|resultad|horario|cuadro|aqu", l): continue
            seen.add(u); st = ""
            if re.search(r"fedgolfmadrid\.com|^/", u):
                try: b = get(u if u.startswith("http") else "https://fedgolfmadrid.com/" + u.lstrip("/"), tries=1, raw=True); st = "PDF" if b[:4] == b"%PDF" else "html"
                except Exception as e: st = str(e)[:30]
                time.sleep(0.8)
            print("LK|" + "|".join([i, l[:60], u, st]))
        time.sleep(1)
def dump(fn="docs.tsv"):
    """Full text of the score-sheet pages with her on them (or all pages of a match sheet)."""
    out = {}
    for l in open(fn, encoding="utf-8").read().split("\n"):
        i, lab, u = l.split("\t")
        try: b = get(u if u.startswith("http") else "https://fedgolfmadrid.com/" + u.lstrip("/"), raw=True)
        except Exception as e: print("ERR", i, u, e); continue
        x = ptext(b); P = x.split("\f"); her = [n for n, g in enumerate(P) if HER.search(g)]
        print("\nDOC|" + i + "|" + lab + "|" + u + "|pages " + str(len(P)) + "|her " + str(her)); out[u] = P
        for n, g in enumerate(P):
            if g.strip() and (len(P) < 5 or n in her or n - 1 in her or n + 1 in her):
                print("PAGE", n)
                for q in g.split("\n"):
                    if q.strip(): print("T|" + re.sub(r" {4,}", "    ", q.rstrip())[:230])
        time.sleep(1)
    save("dump", out)
def arch(fn="dead.tsv"):
    """Were the deleted sheets saved by the Internet Archive? Slow; stops when told to slow down."""
    out = {}
    for l in open(fn, encoding="utf-8").read().split("\n"):
        i, lab, u = l.split("\t"); hit = None
        for v in dict.fromkeys([u, urllib.parse.unquote(u), u.replace("http://www.", "http://"), u.replace("http://", "https://")]):
            try:
                r = json.loads(get("https://web.archive.org/cdx/search/cdx?output=json&limit=3&filter=statuscode:200&url=" + urllib.parse.quote(v, safe=""), tries=1))
                if len(r) > 1: hit = r[1]; break
            except Exception as e:
                print("X", i, str(e)[:80])
                if "429" in str(e): print("STOP"); return
            time.sleep(3)
        print("AR|" + i + "|" + lab + "|" + u[-90:] + "|" + (hit[1] if hit else "none"))
        if hit:
            try:
                b = get(f"https://web.archive.org/web/{hit[1]}id_/{hit[2]}", raw=True)
                if b[:4] == b"%PDF":
                    for n, g in enumerate(ptext(b).split("\f")):
                        print("PAGE", n); [print("T|" + re.sub(r" {4,}", "    ", q.rstrip())[:230]) for q in g.split("\n") if q.strip()]
            except Exception as e: print("X get", str(e)[:80])
            time.sleep(4)
def clubs():
    B = "https://fedgolfmadrid.com"; x = get(B + "/club/lista", tries=1)
    L = list(dict.fromkeys(re.findall(r'href="([^"]*club/[^"#]+)"', x))); print("clubs", len(L), L[:5])
    for y in L:
        if "lista" in y: continue
        try: h = get(y if y.startswith("http") else B + "/" + y.lstrip("/"), tries=1)
        except Exception as e:
            print("ERR", y, str(e)[:60])
            if "429" in str(e): print("STOP"); return
            continue
        z = html.unescape(re.sub(r"<[^>]+>", " / ", re.sub(r"(?is)<(script|style).*?</\1>", " ", h))); z = re.sub(r"(\s*/\s*)+", " / ", z); k = z.find("Contacto")
        print("CLUB|" + y + "|" + re.sub(r"\s+", " ", z[max(k, 0):])[:4200]); time.sleep(1.3)
def geo(names):
    """Nominatim, one request a second, with a named client: map point for each course."""
    for q in names.split(","):
        u = "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=3&q=" + urllib.parse.quote(q.replace("_", " "))
        try:
            r = json.load(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "carolina-scoreboard/1.0 (https://github.com/Sawyersmith18/Carolina-scoreboard)"}), timeout=30))
            print("GEO|" + q + "|" + " ## ".join(f"{x['lat']},{x['lon']},{x.get('category')}/{x.get('type')},{x['display_name'][:90]}" for x in r))
        except Exception as e: print("GEO|" + q + "|ERR " + str(e)[:60])
        time.sleep(1.5)
def last():
    import subprocess
    subprocess.run("sudo apt-get install -y -qq tesseract-ocr tesseract-ocr-spa >/dev/null 2>&1", shell=True)
    for tag, u in (("8020", "https://fedgolfmadrid.com/documentos/ver/6845"), ("9449", "http://www.fedgolfmadrid.com/upload/documentos/2017.12.23_cls_final_rkn_5a3e976fa4d86.pdf"), ("8606", "http://golfcv.com/uploads/torneo/doc/d5/t1605/V3.pdf")):
        try: b = get(u, raw=True, tries=1)
        except Exception as e: print("OC|" + tag + "|ERR " + str(e)[:80]); continue
        open("/tmp/x.pdf", "wb").write(b); print("OC|" + tag, len(b), b[:4])
        x = ptext(b)
        if len(x.strip()) > 300 and tag != "9449": [print("T|" + l[:200]) for l in x.split("\n") if l.strip()]; continue
        subprocess.run("rm -f /tmp/pg*; pdftoppm -r 220 -gray -png /tmp/x.pdf /tmp/pg", shell=True)
        import glob
        for f in sorted(glob.glob("/tmp/pg*.png")):
            print("PAGE", f[-6:-4]); o = subprocess.run(["tesseract", f, "-", "-l", "spa", "--psm", "6"], capture_output=True, text=True).stdout
            [print("T|" + l[:200]) for l in o.split("\n") if l.strip()]
    for h, path in () and (("http://rfegolf.livegolfscoring.es", "/torneos/clasificacion/20"), ("http://cyl.livegolfscoring.es", "/torneos/clasificacion/1"), ("http://clm.livegolfscoring.es", "/torneos/strokeplay/1"), ("http://live.fedgolfmadrid.com", "/torneos/clasificacion/17"), ("https://www.livescoring.es", "/torneos.html"), ("http://www.prestongolfclub.com", "/news_sections/latest_news/england_v_spain"), ("http://www.senoriodeillescasgolf.com", "/blog/?p=3379")):
        try: r = get(h + "/robots.txt", tries=1)[:300].replace("\n", " / ")
        except Exception as e: r = "ERR " + str(e)[:60]
        print("LV|" + h + "|robots|" + r); time.sleep(1)
        if r.startswith("ERR") and "404" not in r: continue
        if re.search(r"Disallow: /( |$)", r): continue
        try: x = get(h + path, tries=1); z = html.unescape(re.sub(r"<[^>]+>", " | ", re.sub(r"(?is)<(script|style).*?</\1>", " ", x))); print("LV|" + h + "|" + re.sub(r"(\s*\|\s*)+", " | ", z)[:7000])
        except Exception as e: print("LV|" + h + "|ERR " + str(e)[:70])
        time.sleep(1.5)
def arch2():
    """Whole folders in one question each, instead of one per sheet."""
    C = "https://web.archive.org/cdx/search/cdx?output=json&fl=timestamp,original,statuscode,mimetype,length&collapse=urlkey&limit=6000&matchType=prefix&url="
    for pre in ("rfegolf.es/Lists/Resultados/Attachments/", "rfegolf.es/ArtculosDocumento/COMPETICIONES/", "fedgolfmadrid.com/sites/default/files/", "fedgolfmadrid.com/upload/documentos/", "fedgolfmadrid.com/documentos/ver/", "golfcv.com/uploads/torneo/", "livegolfscoring.es/", "live.fedgolfmadrid.com/", "livescoring.es/", "senoriodeillescasgolf.com/blog/"):
        for k in range(3):
            try:
                q = urllib.request.Request(C + urllib.parse.quote(pre, safe="") , headers=UA)
                with urllib.request.urlopen(q, timeout=150) as r: j = json.loads(r.read().decode() or "[]")
                print("PF|" + pre + "|" + str(max(0, len(j) - 1)))
                for x in j[1:]: print("CX|" + "|".join(map(str, x)))
                break
            except Exception as e:
                print("X|" + pre + "|" + str(e)[:90])
                if "429" in str(e): print("STOP"); return
                time.sleep(20)
        time.sleep(6)
def pull(a="0", b="400"):
    """Read archived result files and keep those that name her; one at a time, slowing down when asked."""
    L = [l.split("\t") for l in open("docs2.tsv", encoding="utf-8").read().split("\n")][int(a):int(b)]; bad = 0; t0 = time.time()
    for k, (p, ts, u) in enumerate(L):
        if time.time() - t0 > 9600: print("TIME", k); break
        v = f"https://web.archive.org/web/{ts}id_/{u}"; d = None
        for w in (0, 25, 60):
            time.sleep(w)
            try: d = get(v, raw=True, tries=1); bad = 0; break
            except Exception as e:
                if "429" in str(e): print("SLOW", k); time.sleep(90)
                if "404" in str(e) or "403" in str(e): break
                bad += 1
        if bad > 24: print("STOP", k); break
        if d is None: print("MISS|" + u[-110:]); continue
        try:
            if d[:4] == b"%PDF": x = ptext(d)
            else:
                h = d.decode("utf-8", "replace"); x = html.unescape(re.sub(r"[ \t]+", " ", re.sub(r"<[^>]+>", " ", re.sub(r'(?i)<a [^>]*href="([^"]*(?:ficha|jugador)/[^"]*)"[^>]*>', r" [\\1] ", re.sub(r"(?i)</(tr|div|li|h\d|p)>", "\n", re.sub(r"(?i)</t[dh]>", " ; ", re.sub(r"(?is)<(script|style).*?</\\1>", " ", h)))))))
        except Exception as e: print("BAD|" + u[-90:] + "|" + str(e)[:50]); continue
        hit = re.search("chacarra", x, re.I); live = "live" in u and "clasificacion" in u
        print("OK|" + ("HER" if hit else "-") + "|" + str(len(x.strip())) + "|" + ts + "|" + u)
        if hit or live:
            q = [l.rstrip()[:420] for l in x.split("\n") if l.strip()]
            for l in (q[:700] if hit else q[:12]): print("T|" + re.sub(r" {4,}", "    ", l))
        time.sleep(1.6)
if __name__ == "__main__": globals()[sys.argv[1]](*sys.argv[2:])
