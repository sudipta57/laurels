# Laurels: self-hosted image (Node + SQLite).
#   docker build -t laurels .
#   docker run -p 3000:3000 -v laurels-data:/data -e BETTER_AUTH_SECRET=... -e PUBLIC_URL=http://localhost:3000 laurels

FROM node:24-slim AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN corepack enable
# Build tools in case better-sqlite3 has no prebuilt binary for this platform.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY . .
RUN pnpm install --frozen-lockfile && pnpm --filter "@laurels/web..." build
# A minimal runtime folder: the bundled server, its files, and the one native dependency.
RUN mkdir /out && cp -r apps/web/dist/. /out/ \
 && cd /out && echo '{"type":"module","private":true}' > package.json \
 && npm install --omit=dev --no-audit --no-fund "better-sqlite3@$(node -p "require('/src/apps/web/node_modules/better-sqlite3/package.json').version")"

FROM node:24-slim
ENV NODE_ENV=production PORT=3000 DATABASE_PATH=/data/laurels.db
WORKDIR /app
COPY --from=build /out .
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD node -e "fetch('http://localhost:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
