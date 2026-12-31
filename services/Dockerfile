# Contexto de build: raiz do repositório.
FROM golang:1.27.5-alpine AS build
ARG SERVICE
WORKDIR /src
COPY packages/contracts/go.mod packages/contracts/go.sum packages/contracts/
COPY services/go.mod services/go.sum services/
WORKDIR /src/services
RUN go mod download
WORKDIR /src
COPY packages/contracts packages/contracts
COPY services services
WORKDIR /src/services
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/service ./${SERVICE}

FROM alpine:3.23
RUN apk upgrade --no-cache
COPY --from=build /out/service /usr/local/bin/service
USER 65532:65532
EXPOSE 8080
HEALTHCHECK --interval=3s --timeout=3s --start-period=30s --retries=5 \
  CMD wget -qO /dev/null http://127.0.0.1:8080/readyz || exit 1
ENTRYPOINT ["/usr/local/bin/service"]
