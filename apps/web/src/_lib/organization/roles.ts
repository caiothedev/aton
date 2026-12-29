import type { Role } from "@aton/api/schemas"

export const ROLES: Record<Role, string> = {
    owner: "Proprietário",
    admin: "Administrador",
    operator: "Operador",
    viewer: "Leitor",
}

/** As regras que valem são as do servidor; estas só evitam mostrar ações recusadas. */
export const canManage = (role: Role) => role === "owner" || role === "admin"
export const canAcknowledge = (role: Role) => role !== "viewer"
export const canDecide = (role: Role) => role !== "viewer"

/** Só um proprietário cria, altera ou remove outro. */
export const canManageMember = (mine: Role, theirs: Role) =>
    mine === "owner" || (mine === "admin" && theirs !== "owner")

export const grantable = (mine: Role): Role[] =>
    mine === "owner"
        ? ["viewer", "operator", "admin", "owner"]
        : ["viewer", "operator", "admin"]
