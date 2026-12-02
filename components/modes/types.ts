import type { ReactNode } from 'react';
import type { Layer } from '@/lib/pattern';

/** What the studio gives every mode. */
export type ModeContext = {
  /** Which of this mode's tabs is open, or null while another mode is open. */
  active: string | null;
  /** The marker picked in the MarkerPicker (index into MARKERS). Shared by all modes. */
  marker: number;
  setMarker: (marker: number) => void;
  /** Show a message in the status line under the pairing code. */
  say: (text: string, alert?: boolean) => void;
};

/**
 * What gets sent to Rhino. Coordinates in each layer are normalized 0–1 over the bottle field.
 * `aspect` (width/height) keeps proportions but scales the pattern to fill the bottle;
 * `size` ([width, height] in mm) draws it at exactly that size instead.
 */
export type Payload = { layers: Layer[]; aspect?: number; size?: [number, number] };

/** What a mode renders, and what it sends when Apply is pressed. */
export type ModeView = {
  /** The left/top area under the tabs: toolbar, MarkerPicker, stage, one-line footer. */
  main: ReactNode;
  /** The first box of the side column (e.g. a preview). Use <SectionHead> for its title. */
  side: ReactNode;
  /** Called on Apply. Return the layers, or a message telling the user what is missing. */
  payload: () => Payload | string;
};

export type ModeModule = {
  /** One tab per id. Most modes have one; a mode with several tabs shares its state between them. */
  tabs: { id: string; label: string }[];
  /**
   * A React hook (it may call useState, useRef…). The studio calls every mode's hook on every
   * render, even while another mode is open, so each mode keeps its work when you switch tabs.
   */
  use: (ctx: ModeContext) => ModeView;
};
