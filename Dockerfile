FROM node:20-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 make g++ ca-certificates \
  && rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare pnpm@10.33.4 --activate

WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages
COPY modules ./modules

RUN pnpm install --frozen-lockfile=false

ENV NEXT_PUBLIC_API_BASE_URL=
ENV NODE_ENV=production
ARG LIVE_VERSION=dev
ENV LIVE_VERSION=$LIVE_VERSION
RUN pnpm --filter @onsite/web build

ENV PORT=8080
ENV SERVE_WEB=1
ENV DATABASE_URL=file:/data/live.db
VOLUME ["/data"]
EXPOSE 8080

COPY docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

CMD ["/docker-entrypoint.sh"]
