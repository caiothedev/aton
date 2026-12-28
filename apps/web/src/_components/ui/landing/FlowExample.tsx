"use client"

import type { AssetState } from "@aton/api/schemas"
import { useState } from "react"
import { SimulatedLabel } from "@/_components/ui/layout/Page.tsx"
import { EnergyFlow } from "@/_components/ui/monitoring/Flow.tsx"

interface Example {
    name: string
    text: string
    /** Em kW, com os sinais da telemetria. null: sem dado. */
    solar: number | null
    grid: number
    battery: number
    load: number
}

/** Em cada situação com todos os dados, o que entra é igual ao que sai. */
const EXAMPLES: [Example, ...Example[]] = [
    {
        name: "Meio-dia",
        text: "O sol cobre o consumo, carrega a bateria e ainda sobra para a rede.",
        solar: 6.4,
        grid: -2.05,
        battery: 2.5,
        load: 1.85,
    },
    {
        name: "Noite",
        text: "Sem sol, a bateria assume a maior parte e a rede completa.",
        solar: 0,
        grid: 0.9,
        battery: -2.2,
        load: 3.1,
    },
    {
        name: "Queda da rede",
        text: "A rede caiu no fim da tarde. O sol e a bateria mantêm o consumo.",
        solar: 0.8,
        grid: 0,
        battery: -1.1,
        load: 1.9,
    },
    {
        name: "Inversor sem dados",
        text: "O inversor parou de responder. O Aton mostra que falta o dado, em vez de um zero.",
        solar: null,
        grid: 0.3,
        battery: 1,
        load: 2.4,
    },
]

const state = (
    type: AssetState["type"],
    power_kw: number | null,
): AssetState => ({
    asset_id: type,
    type,
    name: type,
    status: power_kw === null ? "unavailable" : "current",
    occurred_at: null,
    ingested_at: null,
    measurements: power_kw === null ? null : { power_kw },
})

/** O fluxo de energia do painel, com situações de exemplo. */
export function FlowExample() {
    const [current, setCurrent] = useState(EXAMPLES[0])
    return (
        <section
            aria-labelledby="flow-example"
            className="grid min-w-0 content-start gap-4"
        >
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="flow-example">Fluxo de energia</h2>
                <SimulatedLabel />
            </div>
            <div
                role="group"
                aria-label="Situação"
                className="flex flex-wrap gap-1"
            >
                {EXAMPLES.map((example) => (
                    <button
                        key={example.name}
                        type="button"
                        aria-pressed={example === current}
                        onClick={() => setCurrent(example)}
                        className="min-h-9 cursor-pointer rounded-control border-0 bg-bg px-3 text-label transition-[background] duration-(--duration-fast) hover:bg-surface aria-pressed:bg-surface-strong max-md:min-h-11 pointer-coarse:min-h-11"
                    >
                        {example.name}
                    </button>
                ))}
            </div>
            <EnergyFlow
                states={[
                    state("SOLAR_INVERTER", current.solar),
                    state("GRID_CONNECTION", current.grid),
                    state("BATTERY_SYSTEM", current.battery),
                    state("ENERGY_LOAD", current.load),
                ]}
            />
            {/* Duas linhas reservadas, para a página não pular ao trocar. */}
            <p
                aria-live="polite"
                className="mx-auto min-h-10 max-w-110 text-center text-text-secondary"
            >
                {current.text}
            </p>
        </section>
    )
}
