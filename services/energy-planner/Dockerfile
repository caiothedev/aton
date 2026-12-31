FROM astral/uv:0.14.0-python3.13-trixie-slim AS build
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-install-project
COPY src src
RUN uv sync --locked --no-dev --no-editable

FROM python:3.15-slim
# O pip não é usado aqui, e as falhas das dependências dele também não.
RUN pip uninstall -y --root-user-action=ignore pip
WORKDIR /app
COPY --from=build /app/.venv .venv
USER 65532:65532
EXPOSE 8080
HEALTHCHECK --interval=3s --timeout=3s --start-period=30s --retries=5 \
  CMD ["/app/.venv/bin/python", "-c", "from urllib.request import urlopen; urlopen('http://127.0.0.1:8080/readyz', timeout=2.5)"]
ENTRYPOINT ["/app/.venv/bin/aton-planner"]
