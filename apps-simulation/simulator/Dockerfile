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
COPY scenarios scenarios
USER 65532:65532
ENTRYPOINT ["/app/.venv/bin/aton-simulator"]
