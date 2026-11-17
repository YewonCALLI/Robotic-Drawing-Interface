import { DIEGO_MODES } from './diego';
import type { ModeModule } from './types';
import { YEWON_MODES } from './yewon';

/**
 * Pattern modes grouped by person: one folder each in the left bar. Each person lists their
 * own modes in their folder's index.ts, so adding a mode only touches your own folder.
 */
export const GROUPS: { name: string; modes: ModeModule[] }[] = [
  { name: 'Yewon', modes: YEWON_MODES },
  { name: 'Diego', modes: DIEGO_MODES },
];

export const MODES: ModeModule[] = GROUPS.flatMap((g) => g.modes);

export const TABS = MODES.flatMap((m) => m.tabs);

// Two modes with the same tab id would open each other; fail loudly with who owns which.
const owners = new Map<string, string>();
for (const g of GROUPS) {
  for (const t of g.modes.flatMap((m) => m.tabs)) {
    const other = owners.get(t.id);
    if (other) throw new Error(`Mode tab id "${t.id}" is used by both ${other} and ${g.name}. Pick a unique id.`);
    owners.set(t.id, g.name);
  }
}

/** The folder (index into GROUPS) that holds this tab. */
export const groupOf = (tab: string) => GROUPS.findIndex((g) => g.modes.some((m) => m.tabs.some((t) => t.id === tab)));
