import * as React from "react"
import { cn } from "@/lib/utils"
import { Progress as ProgressPrimitive } from "radix-ui"

/** RTL-safe progress bar: the indicator grows from the inline-start edge (right in RTL). */
function Progress({
  className,
  indicatorClassName,
  value,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root> & { indicatorClassName?: string }) {
  const v = Number.isFinite(value) ? Math.min(100, Math.max(0, value as number)) : 0
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={v}
      className={cn(
        "relative flex h-2 w-full items-center justify-start overflow-hidden rounded-full bg-surface",
        className
      )}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className={cn("h-full rounded-full bg-primary transition-[width] duration-300", indicatorClassName)}
        style={{ width: `${v}%` }}
      />
    </ProgressPrimitive.Root>
  )
}

export { Progress }
