# Local dev and QA stack: the ToolIndex server against the Firebase emulators, with fake data.
# Build from the repository root: docker compose -f dev/docker-compose.yml up --build
# Nothing here uses Google credentials. Never add keys, .env files or mounts of your home folder.

FROM eclipse-temurin:21-jre AS jre

FROM node:24-bookworm-slim AS base
WORKDIR /app

# Firestore and Auth emulators. The Firestore emulator needs Java 21.
FROM base AS emulators
COPY --from=jre /opt/java/openjdk /opt/java/openjdk
ENV JAVA_HOME=/opt/java/openjdk PATH=/opt/java/openjdk/bin:$PATH
RUN npm install -g firebase-tools@15.39.0 && npm cache clean --force
USER node
WORKDIR /home/node/emulators
RUN firebase setup:emulators:firestore && firebase setup:emulators:ui
COPY --chown=node dev/firebase.json firebase.json
COPY --chown=node deploy/firestore.rules firestore.rules
EXPOSE 4000 8181 9099
CMD ["firebase", "emulators:start", "--project", "demo-toolindex", "--only", "firestore,auth"]

# The public site build (catalog pages), as the deploy does it.
FROM python:3.12-slim AS site
WORKDIR /src
COPY . .
RUN python scripts/catalog.py build

# The server, the same files the Cloud Run image runs, plus the seed script.
FROM base AS app
COPY backend/package.json backend/package-lock.json backend/
RUN cd backend && npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY backend/*.js backend/
COPY site/layout.html site/layout.html
COPY --from=site /src/dist dist
COPY dev/seed.mjs dev/seed.mjs
# The seed script imports firebase-admin, which lives in the backend's node_modules.
RUN ln -s /app/backend/node_modules /app/dev/node_modules
USER node
WORKDIR /app/backend
EXPOSE 8080
CMD ["sh", "-c", "node ../dev/seed.mjs --if-empty && exec node server.js"]
