// Rotas são compiladas em módulos separados; o aviso é um só para o processo.
const shared = globalThis as typeof globalThis & {
    atonStopping?: AbortController
}

function watch() {
    const controller = new AbortController()
    process.once("SIGTERM", () => controller.abort())
    return controller
}

/** Avisa que o processo vai parar, para o que não termina sozinho. */
export const stopping = (shared.atonStopping ??= watch()).signal
