import type { ComponentProps } from "react"

const VARIANTS = {
    primary: "border-transparent bg-ink text-bg hover:bg-ink-hover",
    secondary: "border-border-control bg-bg hover:bg-surface",
    quiet: "border-transparent bg-transparent hover:bg-surface",
    destructive: "border-transparent bg-critical text-bg",
}

export type Variant = keyof typeof VARIANTS

const BASE =
    "inline-flex min-h-9 cursor-pointer items-center justify-center gap-2 rounded-control border px-3 py-0 font-sans text-label no-underline transition-[background] duration-(--duration-fast) disabled:cursor-default disabled:opacity-60 max-md:min-h-11 max-md:min-w-11 pointer-coarse:min-h-11 pointer-coarse:min-w-11"

/** Para links com aparência de botão. */
export const buttonClass = (variant: Variant) => `${BASE} ${VARIANTS[variant]}`

export const Button = ({
    variant = "secondary",
    className = "",
    ...props
}: ComponentProps<"button"> & { variant?: Variant }) => (
    <button
        type="button"
        {...props}
        className={`${buttonClass(variant)} ${className}`.trim()}
    />
)
