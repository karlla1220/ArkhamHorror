# Build from the repo root: the advisor bundles the frontend's deck-upgrade rule
# code (frontend/src/arkham/deckUpgrade) and reads the card data it ships.
FROM node:24.7.0-alpine AS build
WORKDIR /src/advisor
COPY advisor/package.json advisor/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY advisor/ ./
COPY frontend/src/arkham/deckUpgrade /src/frontend/src/arkham/deckUpgrade
RUN npm run build

FROM node:24.7.0-alpine
WORKDIR /app
COPY --from=build /src/advisor/dist/server.mjs ./server.mjs
COPY frontend/public/cards_*.json frontend/public/taboos.json ./cards/
COPY advisor/prompts ./prompts
ENV ADVISOR_CARD_DIR=/app/cards ADVISOR_TRANSLATE_PROMPT_DIR=/app/prompts ADVISOR_CACHE_DB=/data/advisor-cache.sqlite PORT=8790
# The answer cache's volume; owned by node so a fresh named volume is writable.
RUN mkdir -p /data && chown node:node /data
VOLUME /data
USER node
EXPOSE 8790
# node:sqlite is still flagged experimental in Node 24; its one-time warning is noise in the logs.
CMD ["node", "--disable-warning=ExperimentalWarning", "server.mjs"]
