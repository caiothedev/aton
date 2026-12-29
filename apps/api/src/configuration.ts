import { ApiError } from "./errors.ts"
import type { AssetType, Configuration } from "./schemas.ts"

type Field = keyof Configuration

const TEMPERATURE: Field[] = ["min_temperature_c", "max_temperature_c"]

const FIELDS: Record<AssetType, Field[]> = {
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

const RANGES: [Field, Field][] = [
    ["min_soc_percent", "max_soc_percent"],
    ["min_temperature_c", "max_temperature_c"],
]

/** Recusa limites que não são do tipo do equipamento ou que se contradizem. */
export function checkConfiguration(
    type: AssetType,
    configuration: Configuration,
): void {
    const invalid = (message: string) =>
        new ApiError(400, "invalid_configuration", message)
    for (const field of Object.keys(configuration) as Field[])
        if (!FIELDS[type].includes(field))
            throw invalid(`${field} não se aplica a ${type}`)
    for (const [low, high] of RANGES) {
        const [min, max] = [configuration[low], configuration[high]]
        if (min !== undefined && max !== undefined && min >= max)
            throw invalid(`${low} deve ser menor que ${high}`)
    }
}
