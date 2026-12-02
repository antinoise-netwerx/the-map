"""Turn sources/ into the tiers The Map streams.

For every node in data/map.json:
  media/n/<id>-1024.webp   near tier (loaded when the node is big on screen)
  media/n/<id>-256.webp    mid tier
  media/atlas.webp         far tier: every node as a 64px tile in one image, one request
  data/media.json          aspect + atlas rect per node

Source lookup: a node's own "cover" (or image media) when it is a file in the repo, else SOURCES below; MOSAICS builds parents from children.
Shape follows the node's medium (record, page, app tile, screen, panel, hexagon).
Run: python3 tools/build_media.py
"""
import json, math, pathlib, hashlib
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC, OUT = ROOT / "sources", ROOT / "media"
(OUT / "n").mkdir(parents=True, exist_ok=True)

ASPECT = {"music": (1, 1), "writing": (3, 4), "story": (3, 4), "tool": (1, 1), "video": (16, 9), "visual": (1, 1), "system": (1, 1), "profile": (1, 1)}
ROUND = {"record", "hexagon", "circle", "diamond"}; MED_ROUND = {"music", "system", "profile"}  # drawn in a square
# node id -> (source file, crop anchor). Anchor "top" keeps the head of a page or screen; "center" keeps the middle of art.
SOURCES = {f"sp-t{i:02d}": (f"sp-t{i:02d}.jpg", "center") for i in range(1, 11)}
SOURCES.update({
    "antinoise": ("antinoise.png", "top"), "slutpop": ("slutpop.png", "top"),
    "sp-vision": ("sp-vision.png", "top"), "sp-spectrum": ("sp-spectrum.png", "center"), "sp-thermo": ("sp-thermo.png", "center"),
    "sp-s2": ("sp-s2.png", "center"), "noodleverse": ("noodleverse.jpg", "center"), "nv-spectrum": ("nv-spectrum.png", "center"),
    "nv-method": ("nv-method.png", "center"), "nv-albums": ("nv-albums.jpg", "center"), "codex-v1": ("codex-v1.png", "top"),
    "codex-v2": ("codex-v2.png", "top"), "borrowed": ("borrowed.png", "center"), "anthem": ("anthem.png", "center"),
    "tpose": ("tpose.png", "center"), "entropy": ("entropy.png", "center"), "token": ("token.png", "top"),
    "gauntlet": ("gauntlet.png", "center"), "genesis-vex": ("genesis-vex.png", "center"), "temporal": ("temporal.png", "center"),
    "forum": ("forum.png", "top"), "sp-conceptions": ("sp-conceptions.jpg", "center"),
    "the-map": ("the-map.png", "center"), "hago": ("hago.png", "center"), "tpi": ("ten-per-infinity.png", "center"),
})
SOURCES.update({"tpi~0": ("tpi-v2-1m04.png", "center"), "tpi~1": ("tpi-v3r3-motiontest-1m04.png", "center"), "tpi~2": ("tpi-v3r3-1m04.png", "center")})
MOSAICS = {"codex": ["codex-v1", "codex-v2"]}
TILE, PAD = 64, 2

def crop(im, aspect, anchor):
    w, h = im.size; aw, ah = aspect
    if w / h > aw / ah:
        nw = round(h * aw / ah); x = (w - nw) // 2; return im.crop((x, 0, x + nw, h))
    nh = round(w * ah / aw); y = 0 if anchor == "top" else (h - nh) // 2
    return im.crop((0, y, w, y + nh))

def mosaic(ids, cache):
    n = len(ids); cols = math.ceil(math.sqrt(n)); rows = math.ceil(n / cols); cell = 1024 // max(cols, rows)
    out = Image.new("RGB", (cell * cols, cell * rows), "#0a0a0a")
    for i, k in enumerate(ids):
        out.paste(crop(cache[k], (1, 1), "center").resize((cell, cell), Image.LANCZOS), ((i % cols) * cell, (i // cols) * cell))
    return out

def main():
    data = json.loads((ROOT / "data" / "map.json").read_text())
    nodes = {n["id"]: n for n in data["nodes"]}
    # earlier versions of a work get their own tiles, keyed "<id>~<index>"; the last version is the work's own image
    for n in data["nodes"]:
        for k, v in enumerate(n.get("versions", [])[:-1]):
            nodes[f'{n["id"]}~{k}'] = {"id": f'{n["id"]}~{k}', "medium": n["medium"], "aspect": v.get("aspect")}
    cache = {k: Image.open(SRC / f).convert("RGB") for k, (f, _) in SOURCES.items() if (SRC / f).exists()}
    own = {}  # covers set in the studio win over SOURCES
    for n in data["nodes"]:
        c = n.get("cover") or ((n.get("media") or {}).get("type") == "image" and (n.get("media") or {}).get("src")) or ""
        if c and not c.startswith(("http:", "https:", "upload:")) and (ROOT / c).is_file():
            cache[n["id"]] = Image.open(ROOT / c).convert("RGB"); own[n["id"]] = c
    for k, kids in MOSAICS.items():
        cache[k] = mosaic(kids, cache)
    ids = [i for i in nodes if i in cache]
    per = 512 // TILE
    side = 512 if len(ids) <= per * per else 1024
    per = side // TILE
    atlas = Image.new("RGB", (side, side), "#0a0a0a")
    meta = {}
    for j, i in enumerate(ids):
        n = nodes[i]
        if n.get("aspect"): aspect = tuple(n["aspect"])
        elif n.get("shape") in ROUND or (not n.get("shape") and n.get("medium") in MED_ROUND): aspect = (1, 1)
        elif i in own: g = math.gcd(*cache[i].size); aspect = (cache[i].width // g, cache[i].height // g)
        else: aspect = ASPECT.get(n.get("medium"), (1, 1))
        anchor = SOURCES.get(i, ("", "center"))[1]
        im = crop(cache[i], aspect, anchor)
        for size in (1024, 256):
            s = size / max(im.size)
            im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS).save(OUT / "n" / f"{i}-{size}.webp", quality=82 if size == 1024 else 78)
        inner = TILE - 2 * PAD
        t = im.resize((inner, inner), Image.LANCZOS)  # stretched to a square tile; the shader restores the aspect
        tile = t.resize((TILE, TILE), Image.NEAREST); tile.paste(t, (PAD, PAD))  # edge pixels padded out to stop mip bleed
        x, y = (j % per) * TILE, (j // per) * TILE
        atlas.paste(tile, (x, y))
        ver = hashlib.sha1((OUT / "n" / f"{i}-1024.webp").read_bytes() + (OUT / "n" / f"{i}-256.webp").read_bytes()).hexdigest()[:8]
        meta[i] = {"aspect": list(aspect), "v": ver, "tile": [(x + PAD) / side, (y + PAD) / side, (x + TILE - PAD) / side, (y + TILE - PAD) / side]}
        if i in own: meta[i]["src"] = own[i]  # the viewer uses these tiers only while the cover is still this file
    atlas.save(OUT / "atlas.webp", quality=85)
    av = hashlib.sha1((OUT / "atlas.webp").read_bytes()).hexdigest()[:8]  # content hashes bust long-lived caches when an image changes
    (ROOT / "data" / "media.json").write_text(json.dumps({"atlas": f"media/atlas.webp?v={av}", "nodes": meta}, indent=1))
    missing = [i for i in nodes if i not in cache]
    print(f"{len(ids)} nodes tiered, atlas {side}px; missing sources: {missing or 'none'}")

main()
