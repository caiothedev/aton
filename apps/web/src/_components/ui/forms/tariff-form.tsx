"use client"

import type { Site, Tariff, TariffPeriod } from "@aton/api/schemas"
import { useState } from "react"
import { send, SendError } from "@/_lib/shared/send.ts"
import { periodsProblem, plainDate, WEEK } from "@/_lib/energy/tariff.ts"
import { Button } from "@/_components/ui/common/button.tsx"
import { Field, FormDialog, NameField, numberOf, textOf } from "./form.tsx"
import styles from "./form.module.css"

const tariffUrl = (site: Site, validFrom: string) =>
    `/organizations/${site.organization_id}/sites/${site.id}/tariffs/${validFrom}`

/** A meia-noite do fim do dia é 24:00 na API; o campo de hora só tem 00:00. */
const toField = (time: string) => (time === "24:00" ? "00:00" : time)
const toEnd = (time: string) => (time === "00:00" ? "24:00" : time)

export function TariffDialog(props: {
    site: Site
    /** Ausente para uma nova. */
    tariff?: Tariff
    today: string
    /** Datas já usadas: gravar em uma delas substituiria a tarifa. */
    taken: string[]
}) {
    const { site, tariff, today, taken } = props
    const from = tariff && plainDate(tariff.valid_from)
    const save = async (data: FormData) => {
        const validFrom = tariff?.valid_from ?? textOf(data, "valid_from")
        if (!tariff && taken.includes(validFrom))
            throw new SendError(
                0,
                `Já existe uma tarifa a partir de ${plainDate(validFrom)}. Edite-a ou escolha outra data.`,
            )
        const periods = data.getAll("period").map((id): TariffPeriod => ({
            name: textOf(data, `name/${id}`),
            days: data.getAll(`days/${id}`).map(Number),
            start_time: textOf(data, `start/${id}`),
            end_time: toEnd(textOf(data, `end/${id}`)),
            import_price_per_kwh: numberOf(data, `price/${id}`) ?? 0,
        }))
        const problem = periodsProblem(periods)
        if (problem) throw new SendError(0, problem)
        await send("PUT", tariffUrl(site, validFrom), {
            name: textOf(data, "name"),
            currency: textOf(data, "currency").toUpperCase(),
            import_price_per_kwh: numberOf(data, "import_price_per_kwh"),
            export_price_per_kwh: numberOf(data, "export_price_per_kwh"),
            periods,
        })
    }
    return (
        <FormDialog
            open={tariff ? "Editar" : "Cadastrar tarifa"}
            {...(from && { about: `tarifa de ${from}` })}
            openVariant={tariff ? "quiet" : "secondary"}
            title={from ? `Editar tarifa de ${from}` : "Cadastrar tarifa"}
            submit={tariff ? "Salvar tarifa" : "Cadastrar tarifa"}
            action={save}
        >
            <NameField {...(tariff && { value: tariff.name })} />
            {!tariff && (
                <Field
                    label="Vale a partir de"
                    name="valid_from"
                    type="date"
                    required
                    defaultValue={today}
                    hint="Vale até a data da próxima tarifa."
                />
            )}
            <div className={styles.pair}>
                <Field
                    label="Moeda"
                    name="currency"
                    required
                    pattern="[A-Za-z]{3}"
                    title="Código de três letras, como BRL"
                    maxLength={3}
                    defaultValue={tariff?.currency ?? "BRL"}
                />
                <PriceField
                    label="Preço de compra"
                    name="import_price_per_kwh"
                    value={tariff?.import_price_per_kwh}
                />
                <PriceField
                    label="Preço de venda"
                    name="export_price_per_kwh"
                    value={tariff?.export_price_per_kwh}
                />
            </div>
            <Periods initial={tariff?.periods ?? []} />
        </FormDialog>
    )
}

const PriceField = (props: {
    label: string
    name: string
    value: number | undefined
}) => (
    <Field
        label={props.label}
        name={props.name}
        type="number"
        unit="por kWh"
        required
        min={0}
        max={100_000}
        step="any"
        defaultValue={props.value}
    />
)

/** Horários com outro preço de compra, como a ponta. */
function Periods({ initial }: { initial: TariffPeriod[] }) {
    const [rows, setRows] = useState<{ id: number; period?: TariffPeriod }[]>(
        initial.map((period, id) => ({ id, period })),
    )
    const [nextId, setNextId] = useState(initial.length)
    return (
        <>
            {rows.map(({ id, period }, index) => (
                <fieldset key={id} className={styles.fieldset}>
                    <legend className={styles.legend}>
                        Período {index + 1}
                    </legend>
                    <input type="hidden" name="period" value={id} />
                    <Field
                        label="Nome do período"
                        name={`name/${id}`}
                        required
                        maxLength={120}
                        pattern=".*\S.*"
                        title="Informe um nome"
                        defaultValue={period?.name}
                    />
                    <div role="group" aria-label="Dias" className={styles.days}>
                        {WEEK.map(([day, text]) => (
                            <label key={day}>
                                <input
                                    type="checkbox"
                                    name={`days/${id}`}
                                    value={day}
                                    defaultChecked={
                                        period
                                            ? period.days.includes(day)
                                            : day <= 5
                                    }
                                />
                                {text}
                            </label>
                        ))}
                    </div>
                    <div className={styles.pair}>
                        <Field
                            label="Início"
                            name={`start/${id}`}
                            type="time"
                            required
                            defaultValue={period?.start_time}
                        />
                        <Field
                            label="Fim"
                            name={`end/${id}`}
                            type="time"
                            required
                            defaultValue={period && toField(period.end_time)}
                            hint="00:00 é o fim do dia."
                        />
                        <PriceField
                            label="Preço de compra"
                            name={`price/${id}`}
                            value={period?.import_price_per_kwh}
                        />
                    </div>
                    <div>
                        <Button
                            onClick={() =>
                                setRows(rows.filter((row) => row.id !== id))
                            }
                        >
                            Remover período {index + 1}
                        </Button>
                    </div>
                </fieldset>
            ))}
            <div>
                <Button
                    disabled={rows.length >= 50}
                    onClick={() => {
                        setRows([...rows, { id: nextId }])
                        setNextId(nextId + 1)
                    }}
                >
                    Adicionar período com outro preço
                </Button>
            </div>
        </>
    )
}

export const DeleteTariff = (props: { site: Site; tariff: Tariff }) => {
    const { site, tariff } = props
    const from = plainDate(tariff.valid_from)
    return (
        <FormDialog
            open="Remover"
            about={`tarifa de ${from}`}
            openVariant="quiet"
            title={`Remover tarifa de ${from}`}
            submit="Remover tarifa"
            destructive
            action={async () => {
                await send("DELETE", tariffUrl(site, tariff.valid_from))
            }}
        >
            <p>
                A tarifa anterior, se houver, passa a valer também no período
                desta.
            </p>
        </FormDialog>
    )
}
