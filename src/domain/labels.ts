import type { Label } from "@/types/models";

/** A neutral stand-in for labels saved without a colour (the API allows null). */
const FALLBACK = "#64748b";

/** A label's colour, with a neutral fallback so a null colour never renders blank. */
export function labelColor(label: Pick<Label, "color">): string {
  return label.color?.trim() || FALLBACK;
}

/** The app's standard tinted label style: soft background, colour-matched text. */
export function labelChipStyle(label: Pick<Label, "color">): Record<string, string> {
  const color = labelColor(label);
  return {
    background: `color-mix(in oklab, ${color} 15%, transparent)`,
    borderColor: `color-mix(in oklab, ${color} 30%, transparent)`,
    color,
  };
}
