import { defineConfig } from "@playwright/test"

const port = process.env.WEB_PORT
if (!port) throw new Error("use npm run test:e2e")

/** Larguras do checklist do DESIGN.md. */
export const viewports = { compact: 375, medium: 768, wide: 1440 }

export default defineConfig({
    testDir: ".",
    globalSetup: "./setup.ts",
    timeout: 30_000,
    forbidOnly: Boolean(process.env.CI),
    reporter: "list",
    use: {
        baseURL: `http://localhost:${port}`,
        locale: "pt-BR",
        trace: "retain-on-failure",
    },
    projects: [
        ...Object.entries(viewports).map(([name, width]) => ({
            name,
            testIgnore: "outage.spec.ts",
            use: { viewport: { width, height: 800 } },
        })),
        // Para a API, então espera os outros terminarem e roda um teste por vez.
        {
            name: "outage",
            workers: 1,
            testMatch: "outage.spec.ts",
            dependencies: Object.keys(viewports),
        },
    ],
})
