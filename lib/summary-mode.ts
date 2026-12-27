/** How the order summary lists selected sizes. Set per zone by its admin. */
export const SUMMARY_MODES = [
  {
    id: "range",
    label: "Size Range",
    description: "One line per range (e.g. 6X10). One quantity applies to every size in it.",
  },
  {
    id: "size",
    label: "Individual Sizes",
    description: "One line per size (6, 7, 8, 9, 10), each with its own quantity.",
  },
] as const;

export type SummaryMode = (typeof SUMMARY_MODES)[number]["id"];

export const DEFAULT_SUMMARY_MODE: SummaryMode = "range";

export function isSummaryMode(value: unknown): value is SummaryMode {
  return SUMMARY_MODES.some((mode) => mode.id === value);
}
