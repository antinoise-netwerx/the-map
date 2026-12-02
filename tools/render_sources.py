"""Render the non-photo sources for The Map's thumbnails into sources/*.png.

Live pages are screenshotted; documents become page snapshots set from their own text;
frameworks become boards drawn from their own data; works with nothing to show get a
plain card that says so. Run: python3 tools/render_sources.py
"""
import asyncio, html, pathlib
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "sources"
FONTS = (ROOT / "fonts").as_uri()
CODEX_HTML = pathlib.Path("/home/claude/build/codex.html").as_uri()

PAL = {
    "slutpop":   dict(bg="#0a0a0a", ink="#f0f0f0", mute="#8a8a8a", acc="#ff2d9f"),
    "antinoise": dict(bg="#0a0a0a", ink="#f0f0f0", mute="#8a8a8a", acc="#b8b8ff"),
    "borrowed":  dict(bg="#e9e1cf", ink="#1c1a17", mute="#6d6456", acc="#8a7a5c"),
    "noodle":    dict(bg="#f3efe6", ink="#141216", mute="#6a655c", acc="#c48f2c"),
    "unfiled":   dict(bg="#141318", ink="#dcdae4", mute="#8d899c", acc="#8d899c"),
    "blak":      dict(bg="#050405", ink="#f0f0f0", mute="#6e5a66", acc="#ff2d9f"),
}
SIZE = {"page": (1200, 1600), "square": (1200, 1200), "wide": (1600, 900)}

def base(p, body, extra=""):
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{{font-family:G;src:url({FONTS}/space-grotesk-latin-400-normal.woff2);font-weight:400}}
@font-face{{font-family:G;src:url({FONTS}/space-grotesk-latin-500-normal.woff2);font-weight:500}}
@font-face{{font-family:G;src:url({FONTS}/space-grotesk-latin-700-normal.woff2);font-weight:700}}
@font-face{{font-family:M;src:url({FONTS}/space-mono-latin-400-normal.woff2)}}
*{{box-sizing:border-box;margin:0}}html,body{{width:100%;height:100%}}
body{{background:{p['bg']};color:{p['ink']};font-family:G,sans-serif;overflow:hidden}}
.m{{font-family:M,monospace}}{extra}</style></head><body>{body}</body></html>"""

def page(pal, kicker, title, sub, paras, heading=None):
    p = PAL[pal]
    ps = "".join(f"<p>{html.escape(t)}</p>" for t in paras)
    h = f"<h3>{html.escape(heading)}</h3>" if heading else ""
    return base(p, f"""<div class="bar"></div><div class="pg"><div class="k m">{html.escape(kicker)}</div>
<h1>{html.escape(title)}</h1><div class="s">{html.escape(sub)}</div>{h}{ps}</div>""", f"""
.bar{{height:14px;background:linear-gradient(90deg,{p['acc']},{p['bg']})}}
.pg{{padding:110px 110px 0}}.k{{font-size:26px;color:{p['acc']};margin-bottom:40px}}
h1{{font-size:108px;line-height:.98;letter-spacing:-.04em;font-weight:700}}
.s{{font-size:38px;color:{p['mute']};margin:22px 0 70px;font-weight:500}}
h3{{font-family:M,monospace;font-weight:400;font-size:28px;color:{p['acc']};margin-bottom:26px}}
p{{font-size:33px;line-height:1.5;margin-bottom:30px;max-width:980px}}""")

def card(pal, title, meta, note="No image yet"):
    p = PAL[pal]
    return base(p, f"""<div class="c"><div class="m k">{html.escape(meta)}</div><h1>{html.escape(title)}</h1>
<div class="m n">{html.escape(note)}</div></div>""", f"""
.c{{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;padding:0 12%;
background:radial-gradient(circle at 50% 45%,color-mix(in srgb,{p['acc']} 18%,{p['bg']}),{p['bg']} 70%)}}
.k{{font-size:30px;color:{p['acc']};margin-bottom:28px}}h1{{font-size:120px;line-height:.95;letter-spacing:-.045em;font-weight:700}}
.n{{font-size:26px;color:{p['mute']};margin-top:40px}}""")

SUBGENRES = [  # names and tiers from character-codex-v5-slutpop.jsx (hardened list)
    ("GLITTERGASM",1),("CROWN & COLLAR",1),("CREAM'N'SUGAR",1),("INFINIKITTY",1),("TWITCHCRAFT",1),
    ("PETAL RIOT",2),("VELVET PIN-UP",2),("CAM CATHEDRAL",2),("SUGAR SHOCK",2),("PLASTIC PARADISE",2),
    ("EDGE CASE",3),("SLUTPOP",3),("FLEX APPEAL",3),("STAGE SIREN",3),("VIP VICE",3),("STATIC ANGEL",3),
    ("AFTER DARK",4),("IRON ORCHID",4),("VELVET COMMAND",4),("LATEX LUXURY",4),
    ("AMP ANARCHY",5),("IMMORTAL THIRST",5),("SYNTHETIC SOUL",5),("CHROME TEMPLE",5),("PINK DECAY",5),("WASTELAND WORSHIP",5)]
TIER = {1:("#ff9de2","Sparkle Syndrome"),2:("#d966b3","Kawaii Taboo"),3:("#bf00ff","Alt Alchemy"),4:("#7700aa","Dark Devotion"),5:("#3d0055","Goth Gospel")}

def spectrum():
    p = PAL["slutpop"]
    chips = "".join(f'<div class="c" style="--t:{TIER[t][0]}"><span class="m">{i+1:02d}</span>{html.escape(n)}</div>' for i,(n,t) in enumerate(SUBGENRES))
    return base(p, f"""<div class="w"><div class="m k">The SlutPop Spectrum</div><div class="g"></div>
<div class="row m"><span>PINK 90</span><span>50 / 50</span><span>BLACK 90</span></div><div class="grid">{chips}</div>
<div class="m f">26 subgenres · 676 expressions</div></div>""", """
.w{padding:80px}.k{font-size:30px;color:#ff2d9f;margin-bottom:26px}
.g{height:70px;border-radius:6px;background:linear-gradient(90deg,#ff9de2,#ff2d9f 30%,#bf00ff 55%,#3d0055 80%,#050405)}
.row{display:flex;justify-content:space-between;font-size:22px;color:#8a8a8a;margin:14px 0 34px}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.c{border-left:8px solid var(--t);background:#141014;padding:10px 14px;font-size:24px;font-weight:700;letter-spacing:-.02em;white-space:nowrap;overflow:hidden}
.c span{color:#777;font-size:18px;margin-right:12px;font-weight:400}.f{margin-top:34px;font-size:26px;color:#8a8a8a}""")

def thermo():
    p = PAL["slutpop"]
    return base(p, """<div class="w"><div class="m k">Thermogenesis</div><div class="plot">
<div class="h"></div><div class="v"></div>
<span class="q m" style="left:6%;top:5%;color:#ff4444">DOM</span><span class="q m" style="right:6%;top:5%;color:#9900ff">SADIST</span>
<span class="q m" style="right:6%;bottom:5%;color:#7799bb">SUB</span><span class="q m" style="left:6%;bottom:5%;color:#00cccc">MASO</span>
<span class="a m" style="left:2%;top:51%">Envy</span><span class="a m" style="right:2%;top:51%">Lust</span>
<span class="a m" style="left:51%;top:2%">Warm</span><span class="a m" style="left:51%;bottom:2%">Cool</span>
<div class="dot"></div><div class="ring"></div></div></div>""", """
.w{padding:70px 110px}.k{font-size:34px;color:#ff2d9f;margin-bottom:30px;text-align:center}
.plot{position:relative;width:860px;height:860px;margin:auto;background:#110009;border:2px solid #2d002a;border-radius:10px}
.h{position:absolute;left:0;right:0;top:50%;height:2px;background:#3d003a}.v{position:absolute;top:0;bottom:0;left:50%;width:2px;background:#3d003a}
.q{position:absolute;font-size:34px;opacity:.85}.a{position:absolute;font-size:24px;color:#8a6a7e}
.dot{position:absolute;left:61%;top:33%;width:34px;height:34px;border-radius:50%;background:#ff2d9f;box-shadow:0 0 30px #ff2d9f}
.ring{position:absolute;left:calc(61% - 110px);top:calc(33% - 110px);width:254px;height:254px;border:3px dashed #ff2d9f55;border-radius:50%}""")

def nv_spectrum():
    p = PAL["noodle"]
    return base(p, """<div class="w"><div class="m k">White / Black semantic spectrum</div>
<div class="band"><div class="gold"></div></div><div class="row m"><span>WHITE</span><span>gravy</span><span>BLACK</span></div>
<div class="cap">surface craft → infinite depth</div></div>""", """
.w{padding:150px 110px}.k{font-size:32px;color:#c48f2c;margin-bottom:60px}
.band{position:relative;height:420px;border-radius:12px;border:3px solid #141216;background:linear-gradient(90deg,#fffdf8,#141216)}
.gold{position:absolute;left:calc(50% - 30px);top:-30px;bottom:-30px;width:60px;border-radius:30px;background:#d9a441;box-shadow:0 0 40px #d9a44188}
.row{display:flex;justify-content:space-between;font-size:30px;margin:40px 0 50px}.cap{font-size:54px;font-weight:700;letter-spacing:-.03em}""")

def nv_method():
    p = dict(PAL["noodle"], bg="#141216", ink="#f3efe6")
    words = ["Dive", "Pull", "Compress", "Cast", "Feed"]
    import math
    spans = ""
    for i, w in enumerate(words):
        a = -math.pi / 2 + i * 2 * math.pi / 5
        x, y = 600 + 330 * math.cos(a), 560 + 330 * math.sin(a)
        spans += f'<span class="w" style="left:{x:.0f}px;top:{y:.0f}px">{w}</span>'
    return base(p, f"""<div class="ring"></div>{spans}<div class="m k">The eternal loop</div>""", """
.ring{position:absolute;left:250px;top:210px;width:700px;height:700px;border-radius:50%;border:4px dashed #d9a441}
.w{position:absolute;transform:translate(-50%,-50%);font-size:64px;font-weight:700;letter-spacing:-.03em;background:#141216;padding:0 18px}
.k{position:absolute;left:0;right:0;bottom:90px;text-align:center;font-size:32px;color:#d9a441}""")

VISION = ["Before the platform, before the framework, before the name — there was a metaphor.",
          "A well. Infinite depth. A bucket hanging three inches above the surface, close enough to see something moving beneath, too far to know its shape.",
          "You can't half-dip a bucket. You either commit to the pull or you stay topside where the breathing is easy and the light is good and nothing in the depths ever reaches you.",
          "Most people stay topside."]
FORUM = ["A place to gather that isn't selling you anything.",
         "Artists hang their work. Their communities follow them in. Nobody is the product, and nothing is fed to you. You find things by walking, not by being steered.",
         "One rule carries over from AntiNoise: signal stays, slop doesn't, whoever or whatever made it."]
CODEX_V1 = ["01 Persona Architecture", "02 Scenario Seed Library", "03 Image Prompt System", "04 Platform Formatting Guide", "05 10 Plug-and-Play Characters"]
TOKEN = ["Working title. A satirical idle incremental game about AI and tech culture, made by Liquititty (AntiNoise Netwerx) with Claude.",
         "This repo is the single source of truth for the project. If it isn't written here, it doesn't exist."]

JOBS = {
    "sp-vision":   ("page",   lambda: page("slutpop", "Manifesto draft", "SL{utp}OP", "A Vision Document — v0.2", VISION, "THE WELL")),
    "forum":       ("page",   lambda: page("antinoise", "Treatment", "The Forum", "an AntiNoise treatment", FORUM, "Vision")),
    "codex-v1":    ("page",   lambda: page("antinoise", "Character Codex v1", "AI Persona Creation Kit", "Five modules", CODEX_V1)),
    "token":       ("square", lambda: page("unfiled", "README", "Token Maxing", "Working title", TOKEN)),
    "sp-spectrum": ("square", spectrum),
    "sp-thermo":   ("square", thermo),
    "nv-spectrum": ("square", nv_spectrum),
    "nv-method":   ("square", nv_method),
    "sp-s2":       ("square", lambda: card("blak", "S2 / BLAK side", "SL{utp}OP · music · in progress")),
    "borrowed":    ("page",   lambda: card("borrowed", "Borrowed Order", "J Glass · writing")),
    "anthem":      ("page",   lambda: card("borrowed", "Anthem", "Borrowed Order · essay · in progress")),
    "tpose":       ("page",   lambda: card("borrowed", "T-Pose", "Borrowed Order · short story")),
    "entropy":     ("page",   lambda: card("borrowed", "Project Entropy", "writing · details to confirm")),
    "genesis-vex": ("page",   lambda: card("unfiled", "Genesis Vex", "novel · details to confirm")),
    "gauntlet":    ("wide",   lambda: card("unfiled", "The Gauntlet", "interactive Twitch show")),
    "temporal":    ("square", lambda: card("unfiled", "Temporal Post", "letter app · possible")),
    "hago":        ("wide",   lambda: card("unfiled", "Have a Good One", "live-action sketch")),
}

import sys
ONLY = set(sys.argv[1:])  # optional: render only these keys, skip live shots

async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path="/usr/bin/google-chrome")
        for key, (shape, fn) in JOBS.items():
            if ONLY and key not in ONLY: continue
            w, h = SIZE[shape]
            pg = await b.new_page(viewport={"width": w, "height": h})
            tmp = ROOT / "tools" / f"_render_{key}.html"
            tmp.write_text(fn())
            await pg.goto(tmp.as_uri(), wait_until="load")
            await pg.evaluate("document.fonts.ready")
            await pg.screenshot(path=str(SRC / f"{key}.png"))
            await pg.close()
            tmp.unlink()
            print("rendered", key)
        # live pages and the Codex builder's first screen
        if ONLY: await b.close(); return
        for key, url, vw, vh in [("antinoise", "https://antinoise.network/", 1200, 1200),
                                 ("slutpop", "https://antinoise.network/slutpop/", 1200, 1200),
                                 ("codex-v2", CODEX_HTML, 760, 760)]:
            pg = await b.new_page(viewport={"width": vw, "height": vh}, device_scale_factor=1200 / vw)
            await pg.goto(url, wait_until="networkidle")
            await pg.wait_for_timeout(800)
            if key == "slutpop":  # pass the site's own age gate so the snapshot shows the page itself
                for b2 in await pg.query_selector_all("button, a"):
                    t = (await b2.inner_text()).lower()
                    if "18" in t or "enter" in t:
                        await b2.click(); break
                await pg.wait_for_timeout(1000)
            await pg.screenshot(path=str(SRC / f"{key}.png"))
            print("shot", key, await pg.evaluate("document.title"))
            await pg.close()
        await b.close()

asyncio.run(main())
