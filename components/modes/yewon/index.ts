import type { ModeModule } from '../types';
import { seamlessPatternMode } from './seamless_pattern';
import { weaveMode } from './weave';
import { tileMode } from './tile';
import { lsystemMode } from './lsystem';
import { legibilityMode } from './legibility';

/** Yewon's modes, in tab order. */
export const YEWON_MODES: ModeModule[] = [seamlessPatternMode, weaveMode, tileMode, lsystemMode, legibilityMode];
