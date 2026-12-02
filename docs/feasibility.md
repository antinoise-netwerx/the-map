# The Map: feasibility note

Prices checked 1 Dec 2026. Sources are linked inline. Build efforts are rough estimates: one builder working with Claude, not a staffed team.

## What the prototype proves, and what it doesn't

**Proven.** One person's curated body of work works as a static site: 36 works, hand placement in the studio, streamed images, in-node video, version trails. It runs on a mid-range phone. It needs no server, no database and no accounts. Publishing is: export a bundle, import it into the repo, deploy.

**Not proven.**
- More than one author.
- Anything uploaded by someone other than you.
- Anything shared live between visitors.
- More than about a hundred works on screen. The renderer draws one object per work, and the computed layout compares every pair of works, so the work grows with the square of the count. See the biggest risk at the end.

## Where you are now (the cheap tier)

**Scope.** A static map of one person's work. That is what is live now.

**Build left.** One to three days: move video out of the repo when traffic arrives, and tidy the publish step.

**Running cost: $0 to $9 a month.**
- Netlify's free plan has a [300-credit limit](https://netlify.com/pricing.md). Bandwidth costs [20 credits per GB](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/), and every production deploy costs [15 credits](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/).
- In practice that is roughly 10–15 GB of traffic a month, less whatever deploys use.
- The Ten Per Infinity hook is 21 MB, so a few hundred full plays a month uses up the free plan by itself.
- [Personal is $9 a month](https://www.withorb.com/pricing-atlas/netlify) for 1,000 credits.
- Extra credits cost [$10 per 1,500 credits](https://netlify.com/pricing.md), which works out to about $0.13 per GB. That is expensive for video.

**The first upgrade, when traffic shows up.** Put `media/v/` on Cloudflare R2 and keep the site itself on Netlify.
- [R2's free tier](https://developers.cloudflare.com/r2/pricing/) covers 10 GB of storage and 10 million reads a month.
- R2 charges [nothing for egress](https://developers.cloudflare.com/r2/pricing/), and storage past the free tier is [$0.015 per GB-month](https://www.cloudflare.com/developer-platform/r2/).
- The whole map is about 40 MB, so the free tier covers it many times over.
- It needs a Cloudflare account, which is your call.

**Habit to keep.** Batch deploys. At 15 credits each, deploying a dozen times in a session uses more than half the free plan.

**Hard limit already in place.** [GitHub blocks files over 100 MiB](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github). Uploads from the studio have to be under that, or live in R2.

## Moderate tier: many artists' maps, links between them, uploads, media hosting

**Build effort.** A usable MVP takes 6–10 weeks. The studio already does half the job, as the editing tool on the artist's side. What's missing:
- accounts
- a database for maps and links
- an upload pipeline that does what `build_media.py` does today, but on a server
- moderation tools: a report queue, and scanning for known abuse images

**Running cost.** Roughly $30–60 a month for the first hundred artists. Video minutes watched are the biggest cost.

| Need | Off the shelf | Current price |
|---|---|---|
| Accounts + database + file storage | Supabase | The [free plan](https://supabase.com/blog/pricing) gives 5 GB egress and 1 GB file storage; free projects [pause after a week of inactivity](https://supabase.com/blog/pricing). [Pro is $25 a month](https://Supabase.io/docs/guides/platform/org-based-billing) with 250 GB egress, then $0.09 per GB. |
| Serverless glue and links | Cloudflare Workers | The [Workers Paid plan is $5 a month](https://developers.cloudflare.com/workers/about/pricing). |
| Video, managed | Cloudflare Stream | [$5 per 1,000 minutes stored and $1 per 1,000 minutes delivered](https://www.cloudflare.com/products/stream/). File size doesn't matter. |
| Video, cheapest | Bunny Stream | [Storage from $0.01 per GB and delivery from $0.005 per GB; encoding is free](https://bunny.net/pricing/stream/). There's a [$1 monthly minimum](https://swarmify.com/blog/bunny-stream-review/). |
| Scanning for known abuse images | Cloudflare CSAM Scanning Tool | [Free on every plan](https://blog.cloudflare.com/the-csam-scanning-tool). It only checks [images passing through Cloudflare's cache](https://developers.cloudflare.com/changelog/post/2025-02-04-easier-onboarding-for-csam-scanning-tool/) against a database of known material. |
| Forum / rooms | Discourse | The [free plan](https://discourse.org/pricing) allows 500k page views, 2 staff and 5 GB of storage, with no custom domain. Pro is $100 a month and Business $500. [Self-hosting is free](https://discourse.org/pricing). |

**Worked example.** 100 artists with 10 minutes of video each is 1,000 minutes stored, which costs $5 a month on Stream. If visitors watch 30,000 minutes a month, delivery costs another $30.

On Bunny, 30,000 minutes of 1080p is about 1.1 TB, assuming [0.0375 GB per minute at 5 Mbps](https://fastpix.com/blog/bunny-stream-vs-fastpix-why-a-per-gigabyte-video-bill-grows-faster-than-your-audience). That costs roughly $6–11.

My call: Stream while it's small, because it's one bill and one API. Bunny once delivery is the main cost.

**Forum.** Start on Discourse Free on a subdomain of theirs. Move to self-hosted Discourse on a VPS only when you need your own domain or more than two moderators. That keeps it off Discord and costs nothing until it has to.

## Expensive tier

**Automatic semantic linking (embeddings).** The compute is cheap; the quality and trust are what's expensive.
- Text embeddings cost [$0.02 per million tokens](https://developers.openai.com/api/docs/models/text-embedding-3-small.md). Embedding 10,000 work descriptions comes to pennies.
- The real cost is tuning, and handling links that are wrong but look confident.
- Machine-made links also cut against the path-as-signal idea. My technical recommendation is to show them only as suggestions that an artist accepts. They never draw on the map without a human placing them.

**Build:** about 3–4 weeks. **Running:** under $5 a month at this scale.

**Live shared spaces (seeing each other's cursors, walking a map together).**
- Cloudflare Durable Objects handle the coordination: [free up to 100,000 requests a day](https://www.cloudflare.com/product/durable-objects/). After that it's $0.15 per million requests and $12.50 per million GB-seconds.
- The bill stays small. What costs is engineering: presence, rooms, who can edit what, and reconnecting cleanly.

**Build:** about 6–8 weeks. **Running:** $5–20 a month.

**Moderation.** This is the expensive one, and the cost is people, not software.
- Hash scanning only catches material that is already known.
- Everything else needs a human review queue, an appeals process and an escalation path. Someone has to staff it.
- An imprint with explicit work adds age checks and record-keeping for uploads made by other people. That's a question for a lawyer before any third-party uploads open up. I'm not giving legal advice here.

**Build:** about 4 weeks for the tools. **Running:** mostly people's time.

**Payments.**
- Stripe Connect, where the platform sets the prices, costs [$2 per monthly active account plus 0.25% + 25¢ per payout](https://stripe.com/en-us/connect/pricing). Card fees of [2.9% + 30¢](https://stripe.com/pricing?tp=1) come on top.
- **Blocker:** Stripe [can't work with businesses that sell adult content](https://support.stripe.com/questions/restricted-business-list-faqs). The explicit side of SlutPOP would need an adult-specialist payment processor. I haven't priced one yet.

**Build:** about 3–5 weeks.

## The second architecture: git.Well (self-hosted, federated)

**The idea.** Anyone clones the repo and runs their own map and media server. A new server joins the network when an existing member approves it, and waits in a holding feed until then.

**Protocols that already do this:**
- **ActivityPub.** Its Follow / Accept / Reject handshake is exactly a holding feed: a request stays pending until someone accepts it.
  - Mastodon's [LIMITED_FEDERATION_MODE](https://docs-p.joinmastodon.org/admin/config/) restricts federation to servers an admin has approved by hand.
  - GoToSocial has an [allowlist federation mode](https://git.terinstock.com/gotosocial.git/plain/docs/configuration/instance.md?h=v0.12.1).
  - PeerTube servers [follow each other](https://docs.joinpeertube.org/admin/following-instances) to share videos. That makes PeerTube the ready-made media server for the federated version.
- **AT Protocol.** Strong on portable identity, and moderation is [federated through labelers](https://github.com/bluesky-social/pds). A personal data server runs on [1 CPU, 1 GB of RAM and 20 GB of disk](https://github.com/bluesky-social/pds). But relays and app views are heavy infrastructure. That makes it a poorer fit for a small network you control.

**Side by side:**

| | Centralised (moderate tier) | git.Well, full (every artist runs a server) |
|---|---|---|
| Build effort | 6–10 weeks to an MVP | Roughly 1.5–2× that: packaging, updates, protocol work, cross-server media |
| Running cost to us | $30–60 a month, then grows with video watched | Low: a directory or index node |
| Running cost to each artist | $0 | One small VPS: a Hetzner CX23 is about [€5.99 a month including IPv4](https://betterstack.com/community/guides/web-servers/hetzner-cloud-review/). Hetzner has been [limiting new cloud servers for new customers](https://betterstack.com/community/guides/web-servers/hetzner-cloud-review/). |
| Moderation | We do all of it and carry the liability | Each server moderates its own. The network can refuse or drop a server, but can't delete what's on it. |
| Privacy | We hold everything | Artists hold their own data |
| Onboarding for non-technical artists | Sign up, done | **The killer.** A server, a domain, DNS, updates, backups. Most artists drop off here, or we end up running managed hosting, which puts the centralised costs back. |

**My technical recommendation: git.Well lite.** Don't make artists run servers.
- An artist's map is what this repo already is: a static site on free static hosting.
- It publishes a signed file in a well-known location: its map plus a public key.
- One small index we run fetches the maps that have been approved, and renders the shared network map.
- **Handshake:** an existing member signs an introduction. The new map sits in the holding feed until it's approved.
- **Moderation:** drop a map from the index.
- **Media:** stays on each artist's own host, or R2.

The running cost of the index is close to the cheap tier. Onboarding is: fork the repo, deploy, ask someone to introduce you. ActivityPub's Follow / Accept can be added later if outside interop matters.

## The biggest technical risk, and the cheapest test

**Risk: the map stops working as an interface once it holds many artists.** Everything above assumes the 3D web stays readable and smooth with hundreds to thousands of works. Today:
- one draw call per work
- one material per work
- a label element per work
- a layout pass that compares every pair of works, 700 times over

Every architecture above depends on that holding.

**Cheapest test: one afternoon, $0.** Generate synthetic `map.json` files with 300, 1,000 and 3,000 works, reusing the existing atlas tiles. Load each one on a real mid-range Android phone and record three numbers: frames per second while orbiting, time to first frame, and memory.

**If it fails, the fix:**
- one instanced draw call for all works
- the layout computed ahead of time on the server
- level of detail by cluster: from far away, an artist's whole map collapses into one node

Knowing that before building accounts and uploads decides whether the moderate tier starts with a renderer rewrite.
