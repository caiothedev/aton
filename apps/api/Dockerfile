# Contexto de build: raiz do repositório.
FROM node:24.24.0-alpine3.25 AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
RUN npm ci --omit=dev --workspace @aton/api --include-workspace-root=false --ignore-scripts --no-audit --no-fund

FROM node:24.24.0-alpine3.25
ENV NODE_ENV=production
# Com o banco parado, cada busca pelo nome dele prende uma thread por segundos. Com as
# 4 padrão, as buscas pelos outros serviços esperariam na fila.
ENV UV_THREADPOOL_SIZE=16
# Correções de segurança do Alpine. O npm não é usado aqui, e as falhas dele também não.
RUN apk upgrade --no-cache \
  && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn* /usr/local/bin/yarn*
WORKDIR /app
COPY --from=dependencies /app/node_modules node_modules
COPY apps/api/package.json apps/api/
# O Node executa TypeScript removendo os tipos; não há etapa de build.
COPY apps/api/src apps/api/src
USER 65532:65532
EXPOSE 8080 9090
HEALTHCHECK --interval=3s --timeout=3s --start-period=30s --retries=5 \
  CMD wget -qO /dev/null http://127.0.0.1:9090/readyz || exit 1
CMD ["node", "apps/api/src/main.ts"]
