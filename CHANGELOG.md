# ToolIndex Changelog

Notable platform updates and improvements to ToolIndex. Structured entries live in [`data/changelog.json`](data/changelog.json) and appear automatically in the [ToolIndex Feed](https://toolindex.org/feed/).

## 2026-12-30

### New · Directory — Coding language pixel tags, language filtering & cleaner listing badges
Added an optional `language` field across web submissions, remote MCP (`/mcp`), `npx toolindex`, and GitHub pull-request listings. Tagged listings now display a clickable badge paired with detailed 32×32 award-style pixel icons (`Rust`, `Python`, `TypeScript`, `JavaScript`, `Go`, `C++`, `C`, `Assembly`, `Blood`, `Zig`, `Shell`, plus custom `</>` fallback) across Browse cards, listing pages, and the Feed, with matching `language` filters across Browse (`/?language=`), Markdown, `/api/public/tools`, `/api/public/facets`, MCP `search_tools`, and CLI `search --language`. Also removed the noisy `Not open source` visible pill on closed-source cards while keeping the `Open source` pill and `open_source` filtering.

## 2026-12-29

### New · Standing & Review — Crystal rank (10k XP), Chosen One acclaim track, single name-badge slot & review prerequisite visibility
Added the faceted **Crystal** Rank Shield at **10,000 Builder XP** (with Emerald at 15,000 XP) and its rank-locked **Pixel Crystal Shards** border, plus the 4-level **Acclaim** achievement path culminating in **Chosen One** (200 weighted award points), unlocking a 3D sculpted badge, pixel milestone awards on creator profiles, and the **Chosen One Ancient Marble** border. Creators can now pick one 3D badge beside their name (rank shield, Chosen One, or hidden) via a single name-badge slot, while web submissions now record and display their satisfied prerequisite (`github-star`, `badge`, or `backlink`) for reviewers and review automations.

## 2026-12-24

### Improved · Platform — Public ToolIndex changelog & instant automatic review moderation
ToolIndex now publishes its own platform changelog in the repository (`CHANGELOG.md` and `data/changelog.json`) and surfaces updates directly in the Feed. Member reviews now publish immediately once they pass automatic link, spam and profanity checks, while Comments stay open under every listing with no minimum length requirement.

### New · [PR #479](https://github.com/OpenRootdev/toolindex/pull/479) — Per-listing changelogs, maker comments & terminal vs. code blocks
Makers can now publish changelog updates on their listing pages or through GitHub PRs, with every update appearing in the Feed. Listing owners can comment directly under their own tools with a `Maker` badge, and install blocks visually separate dark `$ Terminal` snippets from `</> Code` snippets with a compact inline copy icon.

### Improved · OpenAEO — Server-side filtered Browse, Markdown negotiation & clean agent scraping
Filtering by type, category, time window and sort order now renders directly in server-side HTML and dynamic Markdown (`/index.md` and `Accept: text/markdown`), cutting agent scrape payloads by over 95%. Added RFC 8288 discovery headers, `dateModified` structured data, cleaner logo-less listing cards and new-tab external source links.

## 2026-12-23

### New · CLI v0.3.0 — Token-efficient agent discovery API, MCP search tools & CLI v0.3.0
Shipped compact JSON and TSV discovery endpoints (`/api/public/facets` and `/api/public/tools`), new MCP `list_facets`, `search_tools` and `get_tool` tools, and `toolindex@0.3.0` on npm so AI agents can search, filter and inspect tools with minimal token overhead.

### Improved · Workspace — Slide-down toast alerts, direct listing editing & developer social links
Added global slide-down toast notifications for profile saves and errors, a direct My Listings workspace on Your Account with inline customization and preview, plus X, GitHub and LinkedIn links on creator profiles.

### New · Community — Activity-bumped Feed threads, daily tool drops & Top Devs on Browse
Daily new listings now group cleanly by day with tool logos in the Feed, while new comments and reviews bump discussions back to the top. Added a sticky Feed sidebar, Top Devs on Browse, and `Last reviewed ?` safety tooltips on every listing.

## 2026-12-17

### New · Directory — Awarded tools Hall of Fame, inline media lightbox & submission preview
Launched the criteria-earned Awarded tools leaderboard (`/awarded/`), inline full-size media lightbox and carousel layout choices, live pre-publish submission previews, and the crisp ledger-dot editorial refresh.
