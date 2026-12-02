"""Bring a studio bundle (The Map ?edit → Export) into the repo.

    python3 tools/import_bundle.py the-map-bundle-YYYYMMDD-HHMM.zip
    python3 tools/build_media.py        # covers become streamed tiers + atlas

Replaces data/map.json (the old one is kept at data/map.prev.json, ignored by git)
and copies media/uploads/*. Nothing else in the zip is touched.
"""
import json, pathlib, shutil, sys, zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
UP = ROOT / "media" / "uploads"

def main(path):
    z = zipfile.ZipFile(path)
    names = z.namelist()
    if "data/map.json" not in names:
        sys.exit("no data/map.json in the bundle")
    data = json.loads(z.read("data/map.json"))
    if not isinstance(data.get("nodes"), list) or "imprints" not in data:
        sys.exit("data/map.json in the bundle is not a map")
    uploads = [n for n in names if n.startswith("media/uploads/") and not n.endswith("/")]
    for n in uploads:  # flat names only: nothing escapes media/uploads
        name = pathlib.PurePosixPath(n).name
        if n != f"media/uploads/{name}" or name.startswith("."):
            sys.exit(f"refusing odd path in bundle: {n}")
    big = [n for n in uploads if z.getinfo(n).file_size > 95_000_000]
    if big:
        print("warning: over GitHub's 100MB file limit, trim before committing:", ", ".join(big))
    UP.mkdir(parents=True, exist_ok=True)
    for n in uploads:
        with z.open(n) as src, open(UP / pathlib.PurePosixPath(n).name, "wb") as dst:
            shutil.copyfileobj(src, dst)
    cur = ROOT / "data" / "map.json"
    if cur.exists():
        shutil.copyfile(cur, ROOT / "data" / "map.prev.json")
    cur.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n")
    missing = sorted({v for v in json.dumps(data).split('"') if v.startswith("media/") and not (ROOT / v.split("?")[0]).exists()})
    print(f"map: {len(data['nodes'])} works, {len(data.get('edges', []))} links; {len(uploads)} uploads copied")
    if missing:
        print("referenced but not in the repo:", ", ".join(missing))
    print("next: python3 tools/build_media.py")

if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
