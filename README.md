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

`docs/feasibility.md`: what this proves, cost tiers with checked prices, the federated (git.Well) comparison, and the biggest risk.

## Studio: `?edit`

Open the map with `?edit` (locally http://localhost:8000/?edit, or on the live site) to build it by hand. Everything you do is kept as a draft in that browser (IndexedDB) with undo, and nothing is published until the bundle comes back into this repo.

- **Move**: drag any work. Shift-click builds a selection and drags move the whole selection. Scroll while dragging pushes works nearer or further. "Carry" moves what a work contains along with it. Positions are saved as `pos`.
- **Connect**: drag the `+` handle on a selected work, Alt-drag from any work, or switch to Connect (L). Drop on a work to link them with the kind in the toolbar; drop on empty space to make a new linked work. The inspector lists every connection with kind, direction, note and a length Relax aims for.
- **Add / delete**: New (N), double-click empty space, Copy (Ctrl D), Delete (Del). The dropdown in the toolbar picks any work by name; the Index does the same.
- **Inspector**: title, imprint (or a new one), type, shape (record, page, app tile, screen, panel, hexagon, circle, diamond), colour, status, year, order, summary, tags, size; cover by upload or URL; media as upload, link to a file, or embed (YouTube, Vimeo, Spotify, SoundCloud, Suno, or any https iframe); links; position and lock; serial spiral; ID; centre of the map.
- **Map tab**: spacing, work size, link length; Relax (locked works stay put); imprint palette; the view visitors arrive at; centre work; Export, Import, Copy JSON, Discard.
- **Camera, for everyone**: drag to orbit, right-drag or two fingers to pan, scroll zooms toward the cursor, WASD flies, Q/E down and up, Shift for speed, F frames. Visitors also get Spacing and Work size in View, which change only their own view.

Publish a studio bundle: `python3 tools/import_bundle.py the-map-bundle-*.zip`, then `python3 tools/build_media.py` (uploaded covers become streamed tiers), check it locally, commit, deploy. Uploads land in `media/uploads/`; keep each under 100MB for GitHub.

Run locally: `python3 -m http.server` in this folder, open http://localhost:8000.
Add a work: add the node to `data/map.json`, drop its image in `sources/` and list it in `SOURCES` in `tools/build_media.py`, then run `python3 tools/build_media.py`.
