import { defineConfig } from "vitest/config"

// Os arquivos rodam em sequência: pipeline.test.ts reinicia serviços da pilha.

export default defineConfig({
    test: {
        testTimeout: 90_000,
        hookTimeout: 60_000,
        bail: 0,
        fileParallelism: false,
    },
})
