"""Opens a built page in Spanish, then back in English. Usage: python3 tests/spanish_check.py [dist/index.html]
Fails if the page does not open in Spanish, if ordinary English words are left in Spanish mode,
if any Spanish is left after switching to English (compared with a page opened in English), or if the choice is not remembered. Needs playwright."""
import asyncio, re, sys, pathlib
from playwright.async_api import async_playwright
PAGE = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "dist/index.html").resolve().as_uri()
TEXT = """() => { const o = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) { if (/^(SCRIPT|STYLE|NOSCRIPT)$/.test(n.parentElement.tagName)) continue; const s = n.nodeValue.trim(); if (s) o.push(s); }
  document.querySelectorAll('[title],[placeholder],[aria-label]').forEach((e) => ['title', 'placeholder', 'aria-label'].forEach((a) => e.hasAttribute(a) && o.push(e.getAttribute(a)))); return o; }"""
EN = re.compile(r"\b(the|with|from|her|she|rounds|events|this|than|when|which|and the|no data|rds)\b")
ES = re.compile(r"\b(vueltas|torneos|jugadoras|desde|sobre|una|más)\b", re.I)

async def run():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={"width": 1300, "height": 1000})
        errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        async def texts():
            out = set()
            for v in await pg.evaluate("[...document.querySelectorAll('.viewtabs [data-view]')].map(b => b.dataset.view)"):
                await pg.evaluate("v => document.querySelector(`.viewtabs [data-view=\"${v}\"]`).click()", v)
                await pg.wait_for_timeout(1500); out |= set(await pg.evaluate(TEXT))
            return out
        await pg.goto(PAGE); await pg.wait_for_timeout(3000)
        assert not await pg.evaluate("document.documentElement.classList.contains('loading')"), "the page never finished loading"
        p2 = await b.new_page(); p2.on("pageerror", lambda e: errs.append(str(e)))   # a link straight to the Predictor, whose widgets are normally drawn later
        await p2.goto(PAGE + "#predict"); await p2.wait_for_timeout(2500)
        assert await p2.locator("#fit-out table").is_visible() and await p2.evaluate("document.querySelector('#pr-course').options.length > 1"), "a link to the Predictor should open it"
        await p2.reload(); await p2.wait_for_timeout(2500); assert await p2.locator("#fit-out table").is_visible(), "refreshing should stay on the same tab"
        await p2.close()
        if await pg.locator("#tab-riv").count():   # CC vs Sawyer must not show the tab that was open before it
            await pg.click('.viewtabs [data-view="stats"]'); await pg.click("#tab-riv")
            assert not await pg.locator("main.wrap").is_visible(), "the previous tab still shows under CC vs Sawyer"
            await pg.click('.viewtabs [data-view="overview"]'); assert await pg.locator("main.wrap").is_visible()
        assert await pg.evaluate("document.documentElement.lang") == "es", "should open in Spanish"
        es = await texts(); await pg.click("#lang-en"); await pg.wait_for_timeout(1500); en = await texts()
        left = sorted(s for s in es & en if EN.search(s.replace("Race to the CME", ""))); stuck = sorted(s for s in en & es if ES.search(s))
        await pg.reload(); await pg.wait_for_timeout(3000)
        # on every tab, switch language and look straight away: changing tabs redraws the jump bar and would hide a mistake
        stuck = set(stuck)
        for v in await pg.evaluate("[...document.querySelectorAll('.viewtabs [data-view]')].map(b => b.dataset.view)"):
            await pg.evaluate("localStorage.setItem('cc-language', 'en')"); await pg.goto("about:blank"); await pg.goto(PAGE + "#" + v); await pg.wait_for_timeout(2500)
            await pg.evaluate("v => document.querySelector(`.viewtabs [data-view=\"${v}\"]`).click()", v); await pg.wait_for_timeout(1200); fresh = set(await pg.evaluate(TEXT))
            await pg.evaluate("localStorage.setItem('cc-language', 'es')"); await pg.goto("about:blank"); await pg.goto(PAGE + "#" + v); await pg.wait_for_timeout(2500)
            await pg.evaluate("v => document.querySelector(`.viewtabs [data-view=\"${v}\"]`).click()", v); await pg.wait_for_timeout(1200); sp = set(await pg.evaluate(TEXT))
            for turn in ("first", "second"):
                await pg.click("#lang-en"); await pg.wait_for_timeout(1500); now = set(await pg.evaluate(TEXT))
                stuck |= {f"[{v}, {turn} switch] {s}" for s in now - fresh if s in sp and re.search(r"[A-Za-zÀ-ÿ]{3}", s)}
                await pg.click("#lang-es"); await pg.wait_for_timeout(1500); back = set(await pg.evaluate(TEXT))
                left += [f"[{v}, {turn} switch] {s}" for s in back & fresh if s not in sp and EN.search(s)]
            await pg.click("#lang-en"); await pg.wait_for_timeout(300)
        stuck = sorted(stuck)
        assert await pg.evaluate("document.documentElement.lang") == "en", "should remember English"
        await b.close()
    print(len(es), "pieces of text; still English in Spanish mode:", len(left), "; still Spanish in English mode:", len(stuck))
    for s in left + stuck: print("  ", s[:180])
    assert not errs, errs
    sys.exit(bool(left or stuck))
asyncio.run(run())
