import type { DimensionId } from "@/lib/tags";

// Colour carries meaning only for risk. Every other dimension uses one
// neutral chip, so a card reads as "how dangerous" first and "what kind" second.

const RISK: Record<string, string> = {
  root: "bg-purple-100 text-purple-900 dark:bg-purple-950 dark:text-purple-200",
  high: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
  medium: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  low: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
};

const NEUTRAL = "bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300";

/** Chip colour for an applied tag on a card. */
export function chipTone(dim: DimensionId, value: string): string {
  return dim === "risk" ? (RISK[value] ?? NEUTRAL) : NEUTRAL;
}

/** Chip colour for a selected value in the tag editor and filters. */
export function selectedTone(dim: DimensionId, value: string): string {
  if (dim === "risk" && RISK[value]) return RISK[value];
  return "bg-teal-700 text-white dark:bg-teal-600";
}
