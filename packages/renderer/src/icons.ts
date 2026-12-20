import type { PrimaryAction } from "@intentos/contracts";

const PATHS: Record<PrimaryAction["icon"], string> = {
  star: "M12 2.8l2.75 5.82 6.35.8-4.67 4.38 1.2 6.3L12 17.02 6.37 20.1l1.2-6.3L2.9 9.42l6.35-.8z",
  bookmark: "M6 3h12v18l-6-4.4L6 21z",
  heart: "M12 20.5S3.5 15.2 3.5 9.1A4.6 4.6 0 0 1 12 6.6a4.6 4.6 0 0 1 8.5 2.5c0 6.1-8.5 11.4-8.5 11.4z",
  plus: "M12 4.5v15M4.5 12h15",
};

export function iconSvg(icon: PrimaryAction["icon"]): string {
  const d = PATHS[icon];
  if (icon === "plus") {
    return `<svg class="pa-icon" data-icon="plus" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="i-off" d="${d}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path class="i-on" d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  return `<svg class="pa-icon" data-icon="${icon}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="i-shape" d="${d}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
}
