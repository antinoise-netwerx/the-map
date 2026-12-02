# The Map

A navigable 3D map of the AntiNoise Netwerx body of work. Static site: no build step, no server.

- `data/map.json` — every work and link. Edit this to add or change nodes.
- `tools/render_sources.py` — renders page snapshots, framework boards, live-site screenshots and plain cards into `sources/`.
- `tools/build_media.py` — crops each source to its medium's shape and writes the streamed tiers to `media/` (1024px, 256px, and a 64px atlas for the far view).
- `js/main.js` — the renderer. Nodes are shaped by medium (record, page, app tile, screen, panel, hexagon), coloured by imprint, and resolve from grain to image as you get closer.
- `vendor/` — three.js r160, vendored. `fonts/` — Space Grotesk and Space Mono, self-hosted.

Serial preset: give a parent node `"serial": {"first": 22, "step": 6, "turn": 36, "lift": 1}` and its children `"track": 1..n`. Children spiral out from the parent in order: first connector `first` long, each next one `step` longer and turned `turn` degrees, wound around the parent's outward-facing hemisphere.
Versions: give a work `versions` [{label, date, note, src, aspect}], oldest first, last = current. Diving in fans earlier versions out behind the work, older ones grainier; picking one plays it in the node, which reshapes to that version's frame. Version tiles are keyed `<id>~<index>` in `tools/build_media.py`.
View panel: depth falloff, connectors (all / focused / off), and neighbours-only while dived. Keys: C cycles connectors, O toggles neighbours-only.

Run locally: `python3 -m http.server` in this folder, open http://localhost:8000.
Add a work: add the node to `data/map.json`, drop its image in `sources/` and list it in `SOURCES` in `tools/build_media.py`, then run `python3 tools/build_media.py`.
