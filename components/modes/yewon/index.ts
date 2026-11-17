import type { ModeModule } from '../types';
import { seamlessPatternMode } from './seamless_pattern';
import { photoMode } from './photo';

/** Yewon's modes, in tab order. */
export const YEWON_MODES: ModeModule[] = [seamlessPatternMode, photoMode];
