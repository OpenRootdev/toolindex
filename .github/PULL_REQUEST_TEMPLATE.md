<!-- Adding a tool? Follow the checklist below. The full guide, for people and agents, is AGENTS.md. -->
<!-- Changing code or docs instead? Delete the checklist and describe your change. -->

**Tool:** <!-- name and link -->

**Your relationship to it:** <!-- for example: I made it / I work for the company / I just use it -->

### Adding a listing

- [ ] I added one file, `data/listings/<id>.json`, and its name matches the `id` inside it
- [ ] I started from `docs/listing.example.json` and followed the rules in [AGENTS.md](https://github.com/OpenRootdev/toolindex/blob/main/AGENTS.md)
- [ ] I did not edit `data/reviews.json` or `data/boosts.json`
- [ ] Starting 2026-12-16 UTC (new tools): I starred [OpenRootdev/toolindex](https://github.com/OpenRootdev/toolindex) on GitHub OR added the `Listed in ToolIndex` badge / a link back to `https://toolindex.org/` on the repository README or website
- [ ] The file has no secrets, API keys, tracking or affiliate links
- [ ] Optional (strongly recommended): logo in `image` and screenshots or a demo GIF in `media`, with alt text (drag them into this description, then copy their links into the file)
- [ ] In `installation` steps: use `"command"` for **Terminal** commands (`$` prompt) and `"code"` + optional `"language"` (e.g. `"json"`, `"toml"`) for **Code** snippets (or `"block_type": "terminal" | "code"`)
- [ ] Optional: specify the primary coding `"language"` (for example `"Rust"`, `"Python"`, `"TypeScript"`, `"C++"`, `"Assembly"`, `"Blood"`) to display its clickable pixel badge and enable language filtering
- [ ] Optional: add progress/release updates under `"changelog": [{"date": "YYYY-MM-DD", "type": "new|improved|fixed|breaking|announcement", "version": "v1.0.0", "title": "...", "body": "..."}]` (also appears in the ToolIndex Feed)
- [ ] Pricing, required accounts and telemetry are mentioned in `manual_setup` or `notes`

A maintainer checks the tool, adds the review and merges. Thank you for contributing!
