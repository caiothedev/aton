import type { Asset } from "@aton/api/schemas"

export const CREDENTIAL: Record<Asset["credential"]["status"], string> = {
    none: "Sem credencial",
    active: "Credencial ativa",
    revoked: "Credencial revogada",
}
