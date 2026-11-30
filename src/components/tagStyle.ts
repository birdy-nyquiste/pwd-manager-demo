import type { DimensionId } from "@/lib/tags";

/** Colour per risk value and per dimension, so tags read at a glance. */
export function chipTone(dim: DimensionId, value: string): string {
  if (dim === "risk") {
    return (
      {
        root: "bg-purple-100 text-purple-900 dark:bg-purple-950 dark:text-purple-200",
        high: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
        medium: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
        low: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
      }[value] ?? ""
    );
  }
  return (
    {
      service: "bg-teal-100 text-teal-900 dark:bg-teal-950 dark:text-teal-200",
      money: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
      space: "bg-indigo-100 text-indigo-900 dark:bg-indigo-950 dark:text-indigo-200",
      lifecycle: "bg-stone-200 text-stone-800 dark:bg-stone-800 dark:text-stone-200",
      signin: "bg-lime-100 text-lime-900 dark:bg-lime-950 dark:text-lime-200",
      region: "bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200",
    } as Record<string, string>
  )[dim];
}
