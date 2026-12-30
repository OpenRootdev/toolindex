# toolindex

Discover, filter, submit and manage [ToolIndex](https://toolindex.org) tools from a terminal. Built to be fast, lightweight and maximally token-efficient for AI agents and developers.

- Zero dependencies. Node.js 20 or newer. Sub-100ms startup.
- Public discovery (`facets`, `search`, `show`) requires **no sign-in** and supports `--tsv` (~25 tokens/tool), `--fields`, and compact `--json`.
- Submitting/managing signs in through your browser (OAuth PKCE). You never copy a token.
- Every listing still goes through human review. The CLI can save, submit and withdraw your own listings. It cannot approve anything.

## Install

```sh
npx toolindex --help
```

Or install it once: `npm install -g toolindex`.

## Low-token discovery (no sign-in needed)

```sh
toolindex facets                                              # ~100 tokens: types, categories, top topics
toolindex search postgres --type mcp --open-source --tsv      # ~25 tokens/tool: single server-filtered query
toolindex search --category 3d --sort popular --limit 5 --tsv
toolindex show <id>                                           # ~200 tokens: exact install commands & setup
```

## Quick start (submitting)

```sh
toolindex login                                   # opens your browser to sign in and allow access
toolindex profile set --handle your-name --name "Your Name"
toolindex template > listing.json                 # fill this in
toolindex new --file listing.json --submit        # save a draft and request review
toolindex list                                    # follow its status and review feedback
```

## Commands

| Command | What it does |
|---|---|
| `login [--no-browser]` | Sign in through your browser. With `--no-browser` it only prints the link to open. Signing in again revokes this computer's earlier sign-in; if that fails, it warns you to remove the older "ToolIndex CLI" under Connections in your account. |
| `logout [--force]` | Revoke this computer's sign-in and forget it. With `--json` it reports `signedIn` (now `false`), `wasSignedIn` and `serverConfirmed`. If ToolIndex can't confirm the revocation, the sign-in is kept so you can try again. `--force` forgets it anyway; then remove "ToolIndex CLI" under Connections in your account. |
| `whoami` | Show who you are signed in as. |
| `profile` | Show your creator profile. |
| `profile set` | Create or edit it: `--handle` (permanent), `--name`, `--bio`, `--website`, `--avatar`, `--title`, `--public` / `--private`, or `--file profile.json`. Only the fields you give are sent; the rest stay as they are saved. A new profile needs `--handle` and `--name`. |
| `template` | Print an example listing JSON. |
| `new` (or `draft`) | Save a new private draft from `--file` and/or field flags. Add `--submit` to request review straight away. |
| `edit <id>` | Change a listing you own. Only the fields you give change. It is saved as a new draft revision, so run `submit` again (or add `--submit`). A published listing stays online unchanged until the new revision is approved. |
| `submit <id>` | Request review of the latest saved revision. |
| `list` (or `status`) | Your drafts, pending and published listings. |
| `status <id>` | One listing, with review feedback. |
| `withdraw <id> --yes` | Withdraw a listing and remove it from the public site. Without `--yes` it asks you to type the id, and refuses when there is no terminal to ask in. |
| `facets` | Show total tool count, types, categories, open-source split and top topics (~100 tokens). No sign-in needed. |
| `search [words]` | Search and filter published tools in a single server-side query. No sign-in needed. Supports `--type` (shorthands: `mcp`, `cli`, `skill`, `api`, `lib`, `plugin`, `workflow`, `harness`; comma-separated), `--category` (`3d`, `coding`, `research`, `data`, `ops`, `creative`), `--language` (`rust`, `python`, `typescript`, `cpp`, `assembly`, `blood`, ...), `--topic`, `--open-source` / `--closed-source`, `--awarded`, `--has-media`, `--sort` (`relevance`, `popular`, `recent`, `name`), `--limit` (1–100), `--after`, `--fields` (`id,name,language,summary,url,...`), `--tsv` (~25 tokens/tool), `--json --compact`, and `--full`. |
| `show <id>` | Print actionable setup details for one published tool (install commands, steps, manual setup, pricing, license, repo, reviewed date). Aliases: `get`, `info`. No sign-in needed. |

Field flags: `--name --summary --type --category --language --repository --version --license --installation --manual-setup --pricing --image-url --image-alt --image-source`, plus `--open-source` or `--closed-source` to say whether the code that does the work is open source. Flags override the same fields in `--file`. Use `--file -` to read JSON from stdin.

Types: Skill, MCP server, CLI, API, Library, Plugin, Workflow, Harness, Other.
Categories: Creative, 3D & Blender, Coding, Research, Data, Operations, Other.

The listing JSON is the website format that `toolindex template` prints (`installation` is text, `manualSetup` and `pricing` are optional). It is not the pull-request format in `data/listings/` on GitHub.

Global options: `--json`, `--compact` (minified JSON), `--tsv` (minimal-token rows for `search`), `--server <url>` (or `TOOLINDEX_URL`), `--help`, `-V`.

Exit codes: `0` done, `1` failed, `2` bad usage or input, `3` not signed in, `4` listing not found.

## For agents

Use `--json` on every command. Results go to stdout as JSON, and errors come as `{"error": "...", "code": n}`. If `new --submit` or `edit --submit` saves the draft but the review request fails, the error also has `"saved": true`, `"id"`, `"revision"`, `"retry"` and `"check"`. Its `"submitted"` field says what happened to the review request:

- `false`: ToolIndex refused it before changing anything (invalid input, a missing permission, a rate limit or a rejected sign-in), so fix the cause and run the `retry` command.
- `"unknown"`: anything else. Run the `check` command first, and retry only if the listing is still a draft. Both commands name the server with `--server`. A person must run `toolindex login` once and allow access in their browser. Never ask them to paste a token. Withdraw only when the person asks for it, with `--yes`.

```sh
toolindex new --file listing.json --json
toolindex submit my-tool-1a2b3c4d --json
toolindex status my-tool-1a2b3c4d --json
```

## How sign-in works

`toolindex login` uses the same OAuth server as the ToolIndex MCP connection at `https://toolindex.org/mcp`. It registers itself once as a public client named "ToolIndex CLI" and listens on `127.0.0.1` on a random port. Then it opens the ToolIndex consent page in your browser. Signing in uses the authorization code flow with PKCE (S256) and a `state` check. The CLI asks for the scopes `tools:read`, `tools:write` and `profile:write`.

Tokens are saved in a config file that only you can read:

- **Linux and macOS:** `~/.config/toolindex/config.json` (or `$XDG_CONFIG_HOME`), mode `0600`, in a folder with mode `0700`.
  - The CLI refuses a token file that other users can read, that you don't own, or that is a symbolic link.
  - It also refuses a folder that other users can write to.
  - macOS extended ACLs are not checked, because Node can't read them without extra dependencies.
- **Windows:** `%APPDATA%\toolindex\config.json`.
  - When the CLI creates its folder, it gives it a single ACL that every file in it inherits. That ACL grants full control to your account only, plus `SYSTEM`, Administrators and app-container SIDs (which can't give another account access). So the token file is private from the moment it exists.
  - Before use, it checks the folder and the file by SID (local, domain and Microsoft Entra ID accounts alike), which works the same in every Windows language.
  - A folder you chose with `TOOLINDEX_CONFIG` that other accounts can open is refused, not changed.
  - It runs Windows tools only by their full path in `System32`.
- **Another path:** set `TOOLINDEX_CONFIG`.

Saving writes a new file, created exclusively, then flushes it and renames it into place. On macOS and Linux it also flushes the folder; an error there stops the command before anything is sent (file systems that cannot flush a folder are skipped). A crash therefore leaves either the old file or the new one, never a mix.

Access tokens last an hour and renew by themselves. Refresh tokens rotate and expire after 30 days. Tokens are stored per server, so `--server` never sends them to another host. The CLI never follows HTTP redirects, so tokens, codes and drafts are never resent somewhere else.

- **Parallel commands:** they share one renewal through a lock file (`config.json.lock`), because ToolIndex revokes a connection whose refresh token is used twice. The lock is created exclusively and records which process holds it. The CLI never deletes another process's lock, because deciding that its owner is gone can race with a new owner. If a command crashed and left the lock behind, the next command waits 30 seconds and then names the file: delete it when no other `toolindex` command is running.
- **One sign-in per command:** each command stays with the sign-in it started with. If you sign in or out in another terminal while it runs, it stops before sending anything more.
- **Uncertain renewals:** a renewal counts as finished only when ToolIndex answers with a complete token pair whose refresh token is new. OAuth error answers count only with their usual status (400 or 401); the same error name in a server error proves nothing. If a renewal may have reached ToolIndex without that answer, for example after a timeout or a dropped connection, the CLI never sends the old refresh token again. It asks you to run `toolindex login`, which also revokes the old connection. If the request provably never left your computer (no network, DNS failure, connection refused), your sign-in is kept.

To disconnect, run `toolindex logout`, or remove "ToolIndex CLI" under Connections in your [account](https://toolindex.org/account/).

## License

MIT
