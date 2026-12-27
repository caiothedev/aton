import type { AuditEvent, TariffPeriod } from "@aton/api/schemas"
import { afterEach, describe, expect, test, vi } from "vitest"
import { checkConfiguration } from "../../api/src/configuration.ts"
import { alertOutcome } from "@/_lib/monitoring/alerts.ts"
import { auditAction, auditChanges } from "@/_lib/organization/audit.ts"
import {
    FIELD_INFO,
    FIELDS,
    readConfiguration,
    type ConfigurationField,
} from "@/_lib/assets/configuration.ts"
import { canManageMember, grantable } from "@/_lib/organization/roles.ts"
import { send } from "@/_lib/shared/send.ts"
import { ASSET_TYPES } from "@/_lib/assets/state.ts"
import { dated, daysText, periodsProblem } from "@/_lib/energy/tariff.ts"

test("os limites de cada tipo são os que a API aceita", () => {
    const accepts = (type: string, field: string) => {
        try {
            checkConfiguration(type as "SMART_METER", { [field]: 1 })
            return true
        } catch {
            return false
        }
    }
    for (const type of Object.keys(ASSET_TYPES) as (keyof typeof FIELDS)[])
        for (const field of Object.keys(FIELD_INFO))
            expect(
                FIELDS[type].includes(field as ConfigurationField),
                `${type}/${field}`,
            ).toBe(accepts(type, field))
})

test("um limite vazio fica de fora, e os invertidos são explicados", () => {
    const read = (values: Partial<Record<ConfigurationField, number>>) =>
        readConfiguration("BATTERY_SYSTEM", (field) => values[field])
    expect(read({ min_soc_percent: 0 })).toEqual({ min_soc_percent: 0 })
    expect(read({ min_soc_percent: 90, max_soc_percent: 20 })).toMatch(/SOC/)
    expect(read({ min_temperature_c: 5, max_temperature_c: 5 })).toMatch(
        /temperatura/,
    )
})

test("só proprietários mexem em proprietários", () => {
    expect(canManageMember("owner", "owner")).toBe(true)
    expect(canManageMember("admin", "owner")).toBe(false)
    expect(canManageMember("admin", "admin")).toBe(true)
    expect(canManageMember("operator", "viewer")).toBe(false)
    expect(grantable("admin")).not.toContain("owner")
})

describe("tarifas", () => {
    const tariff = (valid_from: string) => ({
        valid_from,
        name: valid_from,
        currency: "BRL",
        import_price_per_kwh: 1,
        export_price_per_kwh: 0,
        periods: [],
        created_at: "2026-01-01T00:00:00Z",
    })
    test("vale a mais nova que já começou", () => {
        const list = dated(
            ["2025-01-01", "2026-06-01", "2027-01-01"].map(tariff),
            "2026-06-01",
        )
        expect(list.map(({ status }) => status)).toEqual([
            "Futura",
            "Em vigor",
            "Encerrada",
        ])
    })

    test("os dias são resumidos", () => {
        expect(daysText([5, 1, 2, 3, 4])).toBe("seg. a sex.")
        expect(daysText([6, 7])).toBe("sáb., dom.")
        expect(daysText([1, 2, 3, 4, 5, 6, 7])).toBe("todos os dias")
    })

    test("períodos vazios, invertidos ou sobrepostos são explicados", () => {
        const period = (
            name: string,
            start_time: string,
            end_time: string,
            days = [1],
        ): TariffPeriod => ({
            name,
            days,
            start_time,
            end_time,
            import_price_per_kwh: 1,
        })
        const peak = period("Ponta", "18:00", "21:00")
        expect(periodsProblem([peak])).toBeNull()
        expect(periodsProblem([period("X", "22:00", "24:00")])).toBeNull()
        expect(periodsProblem([period("X", "22:00", "06:00")])).toMatch(/noite/)
        expect(periodsProblem([period("X", "18:00", "21:00", [])])).toMatch(
            /dia/,
        )
        expect(periodsProblem([peak, period("X", "20:00", "22:00")])).toMatch(
            /sobrepõem/,
        )
        expect(
            periodsProblem([peak, period("X", "20:00", "22:00", [2])]),
        ).toBeNull()
        expect(periodsProblem([peak, period("X", "21:00", "22:00")])).toBeNull()
    })
})

describe("auditoria", () => {
    const event = (
        action: string,
        changes: AuditEvent["changes"] = {},
    ): AuditEvent => ({
        id: "1",
        occurred_at: "2026-12-27T12:00:00Z",
        user_id: null,
        request_id: null,
        action,
        target: "x",
        changes,
    })
    const change = (before: unknown, after: unknown) => ({ before, after })

    test("as ações são ditas em português", () => {
        expect(auditAction(event("site.created"))).toBe("Instalação criada")
        expect(auditAction(event("member.deleted"))).toBe("Membro removido")
        expect(auditAction(event("alert.updated"))).toBe("Alerta reconhecido")
        expect(auditAction(event("plan.approved"))).toBe("plan.approved")
        const revoked = (before: unknown, after: unknown) =>
            auditAction(
                event("credential.updated", {
                    revoked_at: change(before, after),
                }),
            )
        expect(revoked(null, "2026-12-27")).toBe("Credencial revogada")
        expect(revoked("2026-12-27", null)).toBe("Credencial trocada")
    })

    test("cada campo mostra o antes e o depois", () => {
        expect(
            auditChanges(
                event("asset.updated", {
                    role: change("viewer", "admin"),
                    name: change(null, "Bateria"),
                    configuration: change({}, { max_soc_percent: 90 }),
                }),
            ),
        ).toEqual([
            "Papel: de Leitor para Administrador",
            "Nome: Bateria",
            "Limites: de nenhum para SOC máximo: 90 %",
        ])
    })
})

test("o desfecho de um alerta diz quanto durou e quem reconheceu", () => {
    const alert = {
        id: "a",
        site_id: "s",
        asset_id: "b",
        rule: "communication_lost",
        severity: "warning" as const,
        status: "resolved" as const,
        details: {},
        opened_at: "2026-12-27T12:00:00Z",
        acknowledged_at: "2026-12-27T12:05:00Z",
        acknowledged_by: "u",
        resolved_at: "2026-12-27T12:12:30Z",
    }
    expect(alertOutcome(alert, "America/Sao_Paulo", () => "Ana")).toBe(
        "Resolvido depois de 12 min · Reconhecido por Ana, 27/12/2026, 09:05 (BRT)",
    )
    const open = { ...alert, acknowledged_at: null, resolved_at: null }
    expect(alertOutcome(open, "America/Sao_Paulo", () => "Ana")).toBe("")
})

describe("envio", () => {
    afterEach(() => vi.unstubAllGlobals())
    const answer = (status: number, code: string, message: string) =>
        vi.stubGlobal("fetch", async () =>
            Response.json({ error: { code, message } }, { status }),
        )

    test("mostra a explicação da API, mas não a do esquema", async () => {
        answer(409, "last_owner", "A organização precisa de um proprietário")
        await expect(send("DELETE", "/x")).rejects.toThrow(/proprietário/)
        answer(400, "invalid_request", "body/name must NOT have fewer")
        await expect(send("POST", "/x", {})).rejects.toThrow(
            /Confira os campos/,
        )
    })

    test("uma queda da rede não parece um erro dos dados", async () => {
        vi.stubGlobal("fetch", async () => {
            throw new TypeError("fetch failed")
        })
        await expect(send("PUT", "/x")).rejects.toThrow(/falar com o servidor/)
    })
})
