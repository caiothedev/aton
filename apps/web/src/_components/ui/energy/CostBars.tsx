/** Compara custos em barras horizontais a partir do zero. Um custo negativo é receita. */
export function CostBars(props: {
    items: { label: string; value: number; text: string; color: string }[]
}) {
    const { items } = props
    const low = Math.min(0, ...items.map(({ value }) => value))
    const high = Math.max(0, ...items.map(({ value }) => value))
    const share = (value: number) =>
        high === low ? 0 : (100 * value) / (high - low)
    return (
        <dl className="grid gap-3">
            {items.map(({ label, value, text, color }) => (
                <div key={label} className="grid gap-1">
                    <dt className="text-text-secondary">{label}</dt>
                    <dd className="m-0 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                        <span
                            className="relative h-4 bg-surface-strong"
                            aria-hidden
                        >
                            <span
                                className="absolute inset-y-0"
                                style={{
                                    left: `${share(Math.min(value, 0) - low)}%`,
                                    width: `${share(Math.abs(value))}%`,
                                    background: color,
                                }}
                            />
                        </span>
                        <span className="min-w-20 text-right font-medium tabular-nums">
                            {text}
                        </span>
                    </dd>
                </div>
            ))}
        </dl>
    )
}
