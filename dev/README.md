# Local dev and QA stack

Run the whole ToolIndex site on your machine against the Firebase emulators, filled with fake data. It needs only Docker: no Google account, no keys and no access to the real database.

```sh
docker compose -f dev/docker-compose.yml up --build
```

- Site: http://localhost:8080
- Emulator UI (browse the fake Firestore data and accounts): http://localhost:4000

If port 8080 is taken, choose another: `TOOLINDEX_PORT=8787 docker compose -f dev/docker-compose.yml up --build`, then open http://localhost:8787.

The first start seeds the data. Later starts keep whatever is in the emulators until the containers are removed. To start over with fresh data:

```sh
docker compose -f dev/docker-compose.yml exec app node ../dev/seed.mjs --reset
```

Stop it with `docker compose -f dev/docker-compose.yml down`. That also throws the data away.

## Test accounts

Every account uses the password `toolindex-dev-password`. The emails use the reserved `.test` domain, so no mail can be delivered.

| Email | What it is |
|---|---|
| `reviewer@toolindex.test` | Reviewer. Can open the review queue and approve or reject submissions |
| `ada@toolindex.test` | Two published tools, one waiting for review, Blueprint profile theme, feed post |
| `bea@toolindex.test` | Two published Blender tools (one with a screenshot), feed post |
| `cy@toolindex.test` | One published tool, one rejected |
| `dee@toolindex.test` | One published tool, one draft |
| `eli@toolindex.test` | Private profile, one published tool, one withdrawn |
| `fin@toolindex.test` | Profile, no tools |
| `gus@toolindex.test` | Email not verified |
| `hal@toolindex.test` | Signed up, no profile yet |

The makers also have reviews, awards, emeralds (500 extra each) and likes, so the Workshop, awards and achievements can be tried.

New sign-ups work too. The verification email is not sent: open the Emulator UI's Authentication tab to mark the account verified, or read the link from `http://localhost:9099/emulator/v1/projects/demo-toolindex/oobCodes`.

## What differs from production

- Email and password sign-in only. Google and GitHub sign-in are off.
- Image uploads are off (they go to Cloud Storage in production).
- Nothing calls GitHub, so contributor and stargazer achievements do not unlock.
- Reviews and feed posts by new users follow the normal moderation rules; with no Anthropic key, reviews wait for the reviewer account.
- Approval emails are not sent.

## Safety

The server switches to emulator mode only when the emulator variables are set, and then refuses to start unless the project id begins with `demo-`. The seed script refuses to run outside the emulators for the same reason. Keep this stack free of credentials: no `env_file`, no key files, no mounts of your home folder and no Docker socket.
