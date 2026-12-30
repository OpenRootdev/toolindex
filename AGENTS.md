# Adding a tool to ToolIndex with a pull request

This guide is for AI agents and for people. A listing is one JSON file. You don't need to install anything or know Git: the GitHub website can do every step.

A pull request is the preferred way to add a tool: it is the fastest to review, and it makes you a contributor to this repository. You can also submit on the website, from an account at https://toolindex.org/submit/, through the MCP server or with the CLI (`npx toolindex`). The last two are described at https://toolindex.org/developers/. Opening an issue with the submission form is a backup for when neither works.

## Steps

1. **Pick an id.** Lowercase letters, numbers and hyphens, for example `my-tool`. It must not already exist in `data/listings/`.
2. **Create the file** `data/listings/<id>.json`.
   - On the website: open https://github.com/OpenRootdev/toolindex/new/main/data/listings, type `<id>.json` as the file name, and paste the JSON. GitHub makes a copy (a fork) for you automatically.
   - With Git: fork the repository, add the file, push, and open a pull request.
3. **Fill it in** by copying [`docs/listing.example.json`](docs/listing.example.json) and using the field rules below.
4. **Complete the submission prerequisite (starting 2026-12-16 UTC).** Either star [OpenRootdev/toolindex](https://github.com/OpenRootdev/toolindex) from your GitHub account, or add the `Listed in ToolIndex` badge (`[![Listed in ToolIndex](https://toolindex.org/badges/toolindex.svg)](https://toolindex.org/)`) or a visible link back to `https://toolindex.org/` on your repository README or tool website. (Verified badges earn +30 emeralds once published.)
5. **Open the pull request.** Use the checklist in the template. Say if you made the tool or work for the company behind it.
6. **Add a logo, screenshots or a demo GIF (optional, strongly recommended).** Visual previews make your listing stand out and help people see what the tool does immediately. To add screenshots or a demo GIF, drag the files into the pull request description. GitHub uploads each one and inserts a link that starts with `https://github.com/user-attachments/assets/`. Copy those links into `media` in your file, each with a short `alt` text, then commit the change to the same pull request. Links to images in your own repository or release work too. See `media` below.
7. **Wait for review.** CI checks the file automatically (`scripts/check_pr_prereq.py` + `scripts/catalog.py validate`). If CI fails only because you hadn't starred the repo or added your badge/backlink yet, add one and comment `/recheck` on the PR (or wait up to 30 minutes / push a commit) to re-trigger CI automatically. A maintainer checks the tool, adds the review record and merges. The listing goes live with the next site deploy.

## Rules

- Change exactly one file: your new `data/listings/<id>.json`. The file name must match `id`.
- Never edit `data/reviews.json` or `data/boosts.json`. Reviews and badges are added by maintainers only.
- Never include secrets, API keys, private links, tracking parameters or affiliate links.
- Every URL must be public `https://` without a username or password.
- Text fields must not be empty and stay under 5000 characters.
- Describe what the tool really does and what it needs. Mention paid plans, accounts and telemetry.
- A model gateway or reseller must say in `notes` who serves the requests.

## Fields

| Field | Required | What to write |
|---|---|---|
| `schema_version` | yes | Always `1`. |
| `id` | yes | Same as the file name, without `.json`. |
| `name` | yes | The tool's name. |
| `summary` | yes | One or two sentences: the job it does for an agent or a person. |
| `category` | yes | One of: `Creative`, `3D & Blender`, `Coding`, `Research`, `Data`, `Operations`, `Other`. |
| `language` | no | Primary coding language (for example `Rust`, `Python`, `TypeScript`, `JavaScript`, `Go`, `C++`, `C`, `Assembly`, `Blood`, `Zig`, `Shell`, or custom string). Shows a clickable pixel icon tag and enables language filtering. |
| `type` | yes | One of: `Skill`, `MCP server`, `CLI`, `API`, `Library`, `Plugin`, `Workflow`, `Harness`, `Other`. |
| `repository` | yes | Source repository, or the official documentation page for a closed-source service. |
| `license` | yes | For example `MIT`. For a hosted service, name the terms and link them. |
| `open_source` | yes, for new listings | `true` if the code that does the work is public under an open-source licence, such as MIT, Apache-2.0 or GPL. `false` for a hosted or paid service whose public repository holds only docs or a small connector. Shown as a tag and used by the site's source filter. |
| `version` | yes | A release such as `1.2.0`, or `hosted` for a service. |
| `distribution` | yes | What people install or connect to. See below. |
| `installation` | yes | A list of steps, each with `title` and `body`, plus optional `command`, and `url` with `label`. |
| `manual_setup` | yes | A list of things people must do by hand, such as creating an account or adding an API key. Use `[]` for none. |
| `notes` | yes | A list of extra facts such as pricing, limits, telemetry or privacy. Use `[]` for none. |
| `documentation` | no | Link to the docs. |
| `image` | no (strongly recommended) | `{"url": "https://…", "alt": "…", "source": "https://…"}` for a logo. |
| `media` | no (strongly recommended) | Up to 6 screenshots or demo GIFs: `[{"url": "https://…/demo.gif", "alt": "What it shows"}]`. Use public `https://` image links: files you drag into the pull request description (`https://github.com/user-attachments/assets/…`), or files in your repository or release. Optional, but strongly recommended — a short demo GIF helps people understand what the tool does right away. |
| `contents` | no | Counts such as `{"skills": 3, "mcp_tools": 5}`, or `"tools": ["name", …]`. |

### `distribution`

Always give `kind`, `url`, `label`, `scope` and `repository_has_extra_material` (true or false).

| `kind` | Use for | `url` points to |
|---|---|---|
| `service` | A hosted MCP server or web service | The endpoint or the sign-up page |
| `api` | A public HTTP API | The API base URL or its spec |
| `package` | A release download, or a package on npm, PyPI and similar | The download or package page |
| `focused-repository` | A repository that contains only this tool | The repository |
| `dedicated-branch` | One branch that contains only this tool (also add `branch`) | `<repository>/tree/<branch>` |

`scope` says exactly what is included. If the repository holds other material too, set `repository_has_extra_material` to `true`, and then `focused-repository` is not allowed.

## Check your file (optional)

With Python installed, run this in the repository folder:

```sh
python scripts/catalog.py validate
```

It prints `Catalog valid` when the file is correct. If you used the website, skip this step, because CI runs the same check on your pull request.

## Prompt for your agent

Copy this into Claude, Codex, Cursor or any agent that can use GitHub:

> Add my tool to ToolIndex by opening a pull request on https://github.com/OpenRootdev/toolindex. Read AGENTS.md in that repository and follow it exactly. Create only `data/listings/<id>.json` from `docs/listing.example.json`, using what my repository and docs say. Don't invent facts, and don't edit `data/reviews.json` or `data/boosts.json`. My tool: <link to the repository or docs>.

## Reviewing pull requests

If you are an agent reviewing a pull request in this repository, follow [review-agent.md](review-agent.md).

## Other changes

For code or documentation changes, read [CONTRIBUTING.md](CONTRIBUTING.md). Run the checks it lists before you open a pull request.

## Testing a code change in the running site

To try a change by hand or with a browser, run the local stack in [dev/README.md](dev/README.md): `docker compose -f dev/docker-compose.yml up --build`, then open http://localhost:8080 and sign in with a test account from that page. It runs against the Firebase emulators with fake data and needs no credentials. Never point it at the real project or add keys to it.
