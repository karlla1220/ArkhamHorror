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
ENV ADVISOR_CARD_DIR=/app/cards ADVISOR_TRANSLATE_PROMPT_DIR=/app/prompts PORT=8790
USER node
EXPOSE 8790
CMD ["node", "server.mjs"]
