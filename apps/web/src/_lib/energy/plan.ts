import type {
    PlanForecast,
    PlanInterval,
    PlanningCheck,
    PlanSummary,
} from "@aton/api/schemas"
import { kwh } from "@/_lib/shared/format.ts"

export const PLAN_STATUS: Record<PlanSummary["status"], string> = {
    proposed: "Proposto",
    approved: "Aprovado",
    cancelled: "Cancelado",
    expired: "Expirado",
}

export const money = (value: number, currency: string) =>
    // Menos de meio centavo apareceria como -R$ 0,00.
    new Intl.NumberFormat("pt-BR", { style: "currency", currency }).format(
        Math.abs(value) < 0.005 ? 0 : value,
    )

/** Onde se resolve cada pendência. */
type Place = "assets" | "settings"

const PROBLEMS: Record<string, { text: string; place?: Place }> = {
    no_tariff: {
        text: "Cadastre a tarifa em vigor da instalação.",
        place: "settings",
    },
    currency_change: {
        text: "A moeda da tarifa muda nas próximas 24 horas, e os custos não podem ser somados. O plano volta depois da troca.",
        place: "settings",
    },
    no_solar: {
        text: "Cadastre o inversor ou os painéis solares.",
        place: "assets",
    },
    no_load: { text: "Cadastre o equipamento de consumo.", place: "assets" },
    no_battery: { text: "Cadastre a bateria.", place: "assets" },
    multiple_batteries: {
        text: "Há mais de uma bateria, e o planejamento ainda só atende instalações com uma.",
    },
    battery_limits: {
        text: "Informe a capacidade, o SOC mínimo e máximo e as potências máximas de carga e descarga da bateria.",
        place: "assets",
    },
    battery_stale: {
        text: "A bateria está sem leituras recentes, e o plano depende da carga atual dela.",
        place: "assets",
    },
    battery_out_of_range: {
        text: "A bateria está fora dos limites de SOC. O plano volta quando ela estiver dentro deles.",
        place: "assets",
    },
    no_grid: { text: "Cadastre a conexão à rede.", place: "assets" },
    grid_limits: {
        text: "Informe os limites de importação e exportação da conexão à rede.",
        place: "assets",
    },
    solar_history: {
        text: "Falta um dia completo de leituras de geração solar.",
        place: "assets",
    },
    load_history: {
        text: "Falta um dia completo de leituras de consumo.",
        place: "assets",
    },
    no_solution: {
        text: "Nenhum plano atende o consumo previsto dentro dos limites da conexão e da bateria.",
        place: "assets",
    },
}

/** Uma pendência nova aparece com o código, em vez de sumir. */
export const problems = ({ problems }: PlanningCheck) =>
    problems.map((code) => ({ code, ...(PROBLEMS[code] ?? { text: code }) }))

const REASONS: Record<string, { action: string; why: string }> = {
    store_solar: {
        action: "Carregar",
        why: "Guarda a sobra solar para usar mais tarde",
    },
    store_grid: {
        action: "Carregar",
        why: "Compra energia agora para não comprar mais caro depois",
    },
    cover_load: {
        action: "Descarregar",
        why: "Atende o consumo no lugar da rede",
    },
    sell_stored: {
        action: "Descarregar",
        why: "Vende a energia guardada enquanto compensa",
    },
    sell_solar: {
        action: "Não usar",
        why: "Deixa a bateria para depois; a sobra solar vai para a rede",
    },
    battery_full: {
        action: "Não usar",
        why: "A bateria está no SOC máximo",
    },
    save_energy: {
        action: "Não usar",
        why: "Guarda a carga para quando ela valer mais",
    },
    battery_empty: {
        action: "Não usar",
        why: "A bateria está no SOC mínimo",
    },
    balanced: {
        action: "Não usar",
        why: "A geração cobre o consumo, sem sobra",
    },
}

export const reasonText = (code: string) =>
    REASONS[code] ?? { action: "Não informado", why: code }

export const INTERVAL_MS = 15 * 60_000

export interface PlanStep {
    from: number
    to: number
    reason: string
    /** Energia que entra na bateria ou sai dela, sem sinal. */
    battery_kwh: number
    /** No fim do trecho. */
    soc_percent: number
}

/** Junta os intervalos seguidos em que a bateria faz o mesmo pelo mesmo motivo. */
export function planSteps(
    intervals: Pick<
        PlanInterval,
        "starts_at" | "reason" | "battery_kw" | "soc_percent"
    >[],
): PlanStep[] {
    const steps: PlanStep[] = []
    for (const { starts_at, reason, battery_kw, soc_percent } of intervals) {
        const from = Date.parse(starts_at)
        const energy = (Math.abs(battery_kw) * INTERVAL_MS) / 3_600_000
        const last = steps.at(-1)
        if (last?.reason === reason) {
            last.to = from + INTERVAL_MS
            last.battery_kwh += energy
            last.soc_percent = soc_percent
        } else
            steps.push({
                from,
                to: from + INTERVAL_MS,
                reason,
                battery_kwh: energy,
                soc_percent,
            })
    }
    return steps
}

/** A resposta da tela, em uma frase. */
export function savingText({
    costs,
    currency,
}: Pick<PlanSummary, "costs" | "currency">): string {
    const saving = costs.baseline.total - costs.plan.total
    return saving < 0.005
        ? "Seguir o autoconsumo custa o mesmo"
        : `${money(saving, currency)} a menos que o autoconsumo`
}

const MODELS: Record<string, string> = {
    persistence: "a mesma hora do último dia",
    hourly_mean_7d: "a média da mesma hora em até 7 dias",
}

const kw = new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
})

/** De onde veio a previsão e quanto ela costuma errar. */
export function forecastText(forecast: PlanForecast): string {
    const { model, scores, tested_days, energy_kwh } = forecast
    const score = scores[model]
    const source = `${kwh(energy_kwh)} em 24 horas, segundo ${MODELS[model] ?? model}`
    if (!score)
        return `${source}. Ainda não há dias suficientes para medir o erro.`
    const days = tested_days === 1 ? "no último dia" : `em ${tested_days} dias`
    return `${source}. Erro médio de ${kw.format(score.mae_kw)} kW ${days} de teste (RMSE de ${kw.format(score.rmse_kw)} kW).`
}
