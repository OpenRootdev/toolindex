# Submission checklist

An open directory of skills, MCP servers, CLIs, APIs, libraries, plugins, workflows and harnesses for AI agents. Each listing links directly to its source and explains setup, license or terms and review scope.

## Ways to add a tool

1. **Submit a pull request** (preferred)
2. **Submit on the website**
3. **Submit through your agent** (MCP or CLI)
4. **Open an issue** (backup only)

## 1. Submit a pull request

A pull request adds one file, `data/listings/<id>.json`. You can do it all on the GitHub website, and it makes you a contributor.

1. **Open [the new-file page](https://github.com/OpenRootdev/toolindex/new/main/data/listings).** GitHub makes a copy (a fork) for you.
2. **Name the file `<id>.json`.** The id is lowercase letters, numbers and hyphens, like `my-tool`, and must not exist yet.
3. **Paste [the example file](https://github.com/OpenRootdev/toolindex/blob/main/docs/listing.example.json)** and fill it in. [AGENTS.md](AGENTS.md) explains each field.
4. **Propose the change**, then **Create pull request**, and tick the checklist.
5. **Wait for review.** Automatic checks run first, then a maintainer reviews and merges. The listing goes live with the next deploy.

### Images and GIFs

Logos, screenshots and demo GIFs are optional, but **strongly recommended** — visual previews help people see what your tool does at a glance. To add screenshots or a demo GIF, drag the files into the pull request description. GitHub uploads each one and inserts a link that starts with `https://github.com/user-attachments/assets/`. Copy those links into `media` in your file, each with a short `alt` text, then commit the change to the same pull request. Links to images in your own repository or release work too. Up to 6 items.

```json
"media": [
  {"url": "https://github.com/user-attachments/assets/…", "alt": "The tool answering a question in the terminal"}
]
```

## 2. Submit on the website

Create an account, verify your email and choose a creator handle. Customize your name, bio, website and optional avatar. You decide whether your profile is public and available for indexing.

Save a private tool draft, then request review. Logos, screenshots and demo GIFs are optional, but strongly recommended. Follow status and feedback in your account. Only approved revisions become public; edits require another review while the previous approved version stays visible.

[Account](https://toolindex.org/account/) · [Guide](https://toolindex.org/submit/)

## 3. Submit through your agent

Connect an agent to the MCP endpoint, or use the CLI (`npx toolindex`). On first use, the browser opens account sign-in or creation and an explicit permission screen. The agent can manage your profile, drafts and review requests. It cannot approve or publish a submission.

[MCP and CLI](https://toolindex.org/developers/)

## 4. Open an issue

Only if none of the above works: open an issue with the submission form.

## Submission checklist

Describe a useful task, source or official docs, tool type, category, version, license or service terms, installation or connection steps, authentication requirements and costs. Never include secrets.

[JSON example](docs/listing.example.json)

## Review and ownership

Only the owner can edit or withdraw a submission. Only an explicitly configured verified reviewer can publish it. Public review evidence is scoped and does not guarantee every model or platform. Rejection feedback and pending content stay private.

## Source contributions

Source contributions remain welcome. Existing seed listings, review receipts and badge grants remain in source control; do not change maintainer review or boost records in a submission.

```sh
python scripts/catalog.py validate
python -m unittest discover -s tests -v
python scripts/validate_i18n.py
npm ci --prefix backend
python scripts/catalog.py build
npm test --prefix backend
```

[README.md](README.md) · [Backend](backend/README.md) · [Badge program](docs/badge-program.md)
