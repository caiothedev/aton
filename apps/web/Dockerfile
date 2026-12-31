# Contexto de build: raiz do repositório.
FROM node:26.15.1-alpine3.25 AS build
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
RUN npm ci --workspace @aton/web --include-workspace-root=false --ignore-scripts --no-audit --no-fund
COPY apps/web/next.config.ts apps/web/postcss.config.mjs apps/web/tsconfig.json apps/web/
COPY apps/web/src apps/web/src
RUN npm run build --workspace @aton/web

FROM node:26.15.1-alpine3.25
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
# Correções de segurança do Alpine. O npm não é usado aqui, e as falhas dele também não.
RUN apk upgrade --no-cache \
  && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn* /usr/local/bin/yarn*
WORKDIR /app
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static apps/web/.next/static
USER 65532:65532
EXPOSE 3000
HEALTHCHECK --interval=3s --timeout=3s --start-period=30s --retries=5 \
  CMD wget -qO /dev/null http://127.0.0.1:3000/healthz || exit 1
CMD ["node", "apps/web/server.js"]
