import type { ServiceHealth, SystemHealth } from "@aton/api/schemas"

/** Nome na tela e para que serve. A ordem da tela é a da API. */
export const SERVICES: Record<
    ServiceHealth["service"],
    { name: string; purpose: string }
> = {
    api: { name: "API", purpose: "Atende o dashboard e os aplicativos" },
    timescaledb: {
        name: "Banco de dados",
        purpose: "Guarda contas, cadastros, leituras e alertas",
    },
    emqx: {
        name: "Broker MQTT",
        purpose: "Recebe as mensagens dos equipamentos",
    },
    "telemetry-ingestion": {
        name: "Ingestão",
        purpose: "Valida as mensagens dos equipamentos",
    },
    redpanda: {
        name: "Redpanda",
        purpose: "Leva os eventos de um serviço a outro",
    },
    "telemetry-processor": {
        name: "Processador",
        purpose: "Grava as leituras no banco",
    },
    "alert-monitor": {
        name: "Monitor de alertas",
        purpose: "Abre e resolve os alertas",
    },
    "outbox-relay": {
        name: "Publicador de eventos",
        purpose: "Publica os eventos dos alertas",
    },
    "energy-planner": {
        name: "Planejador de energia",
        purpose: "Prevê geração e consumo e propõe os planos",
    },
}

export const HEALTH_LABEL: Record<ServiceHealth["status"], string> = {
    ok: "Responde",
    not_ready: "Responde, mas não está pronto",
    unreachable: "Não responde",
}

/** A resposta da tela, em uma frase. */
export function healthSummary({ services }: SystemHealth): string {
    const failing = services.filter(({ status }) => status !== "ok")
    const [first] = failing
    if (!first) return "Todos os serviços respondem"
    return failing.length === 1
        ? `${SERVICES[first.service].name} com problema`
        : `${failing.length} de ${services.length} serviços com problema`
}
