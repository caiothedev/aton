import type { AssetType, Configuration } from "@aton/api/schemas"

export type ConfigurationField = keyof Configuration

interface FieldInfo {
    label: string
    unit: string
    min?: number
    max: number
}

export const FIELD_INFO: Record<ConfigurationField, FieldInfo> = {
    nominal_power_kw: {
        label: "Potência nominal",
        unit: "kW",
        min: 0,
        max: 100_000,
    },
    capacity_kwh: { label: "Capacidade", unit: "kWh", min: 0, max: 1_000_000 },
    min_soc_percent: { label: "SOC mínimo", unit: "%", min: 0, max: 100 },
    max_soc_percent: { label: "SOC máximo", unit: "%", min: 0, max: 100 },
    max_charge_kw: { label: "Carga máxima", unit: "kW", min: 0, max: 100_000 },
    max_discharge_kw: {
        label: "Descarga máxima",
        unit: "kW",
        min: 0,
        max: 100_000,
    },
    charge_efficiency_percent: {
        label: "Eficiência de carga",
        unit: "%",
        min: 1,
        max: 100,
    },
    discharge_efficiency_percent: {
        label: "Eficiência de descarga",
        unit: "%",
        min: 1,
        max: 100,
    },
    wear_cost_per_kwh: {
        label: "Custo de desgaste",
        unit: "por kWh descarregado",
        min: 0,
        max: 100_000,
    },
    import_limit_kw: {
        label: "Limite de importação",
        unit: "kW",
        min: 0,
        max: 100_000,
    },
    export_limit_kw: {
        label: "Limite de exportação",
        unit: "kW",
        min: 0,
        max: 100_000,
    },
    min_temperature_c: {
        label: "Temperatura mínima",
        unit: "°C",
        min: -60,
        max: 150,
    },
    max_temperature_c: {
        label: "Temperatura máxima",
        unit: "°C",
        min: -60,
        max: 150,
    },
}

const TEMPERATURE: ConfigurationField[] = [
    "min_temperature_c",
    "max_temperature_c",
]

/** Limites que cada tipo aceita, como na API. */
export const FIELDS: Record<AssetType, ConfigurationField[]> = {
    SOLAR_ARRAY: ["nominal_power_kw", ...TEMPERATURE],
    SOLAR_INVERTER: ["nominal_power_kw", ...TEMPERATURE],
    BATTERY_SYSTEM: [
        "capacity_kwh",
        "min_soc_percent",
        "max_soc_percent",
        "max_charge_kw",
        "max_discharge_kw",
        "charge_efficiency_percent",
        "discharge_efficiency_percent",
        "wear_cost_per_kwh",
        ...TEMPERATURE,
    ],
    SMART_METER: [],
    GRID_CONNECTION: ["import_limit_kw", "export_limit_kw"],
    ENERGY_LOAD: ["nominal_power_kw"],
}

const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 })

export function fieldText(field: ConfigurationField, value: number): string {
    const { unit } = FIELD_INFO[field]
    return `${number.format(value)}${unit === "%" ? "" : " "}${unit}`
}

/** Junta os limites informados. Devolve um texto se eles se contradizem. */
export function readConfiguration(
    type: AssetType,
    valueOf: (field: ConfigurationField) => number | undefined,
): Configuration | string {
    const configuration: Configuration = {}
    for (const field of FIELDS[type]) {
        const value = valueOf(field)
        if (value !== undefined) configuration[field] = value
    }
    const { min_soc_percent, max_soc_percent } = configuration
    const { min_temperature_c, max_temperature_c } = configuration
    const inverted = (min?: number, max?: number) =>
        min !== undefined && max !== undefined && min >= max
    if (inverted(min_soc_percent, max_soc_percent))
        return "O SOC mínimo precisa ser menor que o máximo."
    if (inverted(min_temperature_c, max_temperature_c))
        return "A temperatura mínima precisa ser menor que a máxima."
    return configuration
}
