# Haircut API. Build context is the REPOSITORY ROOT (the monorepo), not /api:
#   docker build -f api/Dockerfile .
# syntax=docker/dockerfile:1.7

FROM node:22-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/model/package.json packages/model/
COPY api/package.json api/
COPY web/package.json web/
RUN npm ci -w api -w @haircut/model --include-workspace-root --ignore-scripts
COPY packages/model packages/model
COPY api api
# Type-check the shared model and the API, run the model tests, then bundle.
RUN npm run typecheck -w @haircut/model && npm run typecheck -w api \
 && npx vitest run --root packages/model \
 && npm run build -w api

FROM node:22-alpine AS prod-deps
WORKDIR /repo
COPY package.json package-lock.json ./
COPY packages/model/package.json packages/model/
COPY api/package.json api/
COPY web/package.json web/
RUN npm ci -w api --omit=dev --ignore-scripts && npm cache clean --force

FROM node:22-alpine AS runtime
ENV NODE_ENV=production PORT=4000 HOST=0.0.0.0
WORKDIR /app
COPY --from=prod-deps --chown=node:node /repo/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/api/dist ./dist
COPY --from=build --chown=node:node /repo/api/data ./data
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/server.mjs"]
