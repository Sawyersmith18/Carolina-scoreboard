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
if __name__ == "__main__": globals()[sys.argv[1]](*sys.argv[2:])
