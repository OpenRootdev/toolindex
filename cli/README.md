# toolindex

Submit and manage your [ToolIndex](https://toolindex.org) listings from a terminal. Made for people and for their agents.

- No dependencies. Node.js 20 or newer.
- Signs in through your browser. You never copy a token.
- Readable output, or `--json` for agents.
- Every listing still goes through human review. The CLI can save, submit and withdraw your own listings. It cannot approve anything.

## Install

```sh
npx toolindex --help
```

Or install it once: `npm install -g toolindex`.

## Quick start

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
| `login [--no-browser]` | Sign in through your browser. With `--no-browser` it only prints the link to open. |
| `logout [--force]` | Revoke this computer's sign-in and forget it. If ToolIndex can't confirm the revocation, the sign-in is kept so you can try again. `--force` forgets it anyway; then remove "ToolIndex CLI" under Connections in your account. |
| `whoami` | Show who you are signed in as. |
| `profile` | Show your creator profile. |
| `profile set` | Create or edit it: `--handle` (permanent), `--name`, `--bio`, `--website`, `--avatar`, `--title`, `--public` / `--private`, or `--file profile.json`. |
| `template` | Print an example listing JSON. |
| `new` (or `draft`) | Save a new private draft from `--file` and/or field flags. Add `--submit` to request review straight away. |
| `edit <id>` | Change a listing you own. Only the fields you give change. It is saved as a new draft revision, so run `submit` again (or add `--submit`). A published listing stays online unchanged until the new revision is approved. |
| `submit <id>` | Request review of the latest saved revision. |
| `list` (or `status`) | Your drafts, pending and published listings. |
| `status <id>` | One listing, with review feedback. |
| `withdraw <id> --yes` | Withdraw a listing and remove it from the public site. Without `--yes` it asks you to type the id, and refuses when there is no terminal to ask in. |
| `search [words]` | Search published tools. No sign-in needed. |

Field flags: `--name --summary --type --category --repository --version --license --installation --manual-setup --pricing --image-url --image-alt --image-source`. Flags override the same fields in `--file`. Use `--file -` to read JSON from stdin.

Types: Skill, MCP server, CLI, API, Library, Plugin, Workflow, Harness, Other.
Categories: Creative, 3D & Blender, Coding, Research, Data, Operations, Other.

The listing JSON is the website format that `toolindex template` prints (`installation` is text, `manualSetup` and `pricing` are optional). It is not the pull-request format in `data/listings/` on GitHub.

Global options: `--json`, `--server <url>` (or `TOOLINDEX_URL`), `--help`, `-V`.

Exit codes: `0` done, `1` failed, `2` bad usage or input, `3` not signed in, `4` listing not found.

## For agents

Use `--json` on every command. Results go to stdout as JSON, and errors come as `{"error": "...", "code": n}`. If `new --submit` or `edit --submit` saves the draft but the review request fails, the error also has `"saved": true`, `"id"` and `"revision"`: retry only `toolindex submit <id>`. A person must run `toolindex login` once and allow access in their browser. Never ask them to paste a token. Withdraw only when the person asks for it, with `--yes`.

```sh
toolindex new --file listing.json --json
toolindex submit my-tool-1a2b3c4d --json
toolindex status my-tool-1a2b3c4d --json
```

## How sign-in works

`toolindex login` uses the same OAuth server as the ToolIndex MCP connection at `https://toolindex.org/mcp`. It registers itself once as a public client named "ToolIndex CLI" and listens on `127.0.0.1` on a random port. Then it opens the ToolIndex consent page in your browser. Signing in uses the authorization code flow with PKCE (S256) and a `state` check. The CLI asks for the scopes `tools:read`, `tools:write` and `profile:write`.

Tokens are saved in a config file that only you can read:

- Linux and macOS: `~/.config/toolindex/config.json` (or `$XDG_CONFIG_HOME`), mode `0600`, in a folder with mode `0700`. The CLI refuses a token file that other users can read, that you don't own or that is a symbolic link. It also refuses a folder that other users can write to.
- Windows: `%APPDATA%\toolindex\config.json`. Each time the file is written it gets its own ACL, with no inherited entries and full control for your account only. If `TOOLINDEX_CONFIG` points outside your user profile, `login` warns you.
- Set `TOOLINDEX_CONFIG` to use another path.

The file is always written to a new temporary file first and then renamed into place. It is never edited in place.

Access tokens last an hour and renew by themselves. Refresh tokens rotate and expire after 30 days. Tokens are stored per server, so `--server` never sends them to another host. The CLI never follows HTTP redirects, so tokens, codes and drafts are never resent somewhere else.

- **Parallel commands:** they share one renewal through a lock file, because ToolIndex revokes a connection whose refresh token is used twice.
- **Signing in or out elsewhere:** if you sign in or out in another terminal while a command runs, that command stops rather than retrying under the other sign-in.
- **Lost renewal answers:** if the answer to a renewal is lost, the CLI never sends the old refresh token again. It asks you to run `toolindex login`, which also revokes the old connection.

To disconnect, run `toolindex logout`, or remove "ToolIndex CLI" under Connections in your [account](https://toolindex.org/account/).

## License

MIT
