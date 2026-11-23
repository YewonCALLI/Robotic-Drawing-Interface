import type { ModeModule } from '../types';
import { parallelMode } from './parallel';
import { gridMode } from './grid';
import { scribbleMode } from './scribble';
import { shardsMode } from './shards';
import { templateMode } from './template';
import { type3dMode } from './type3d';

/** Diego's modes, in tab order. */
export const DIEGO_MODES: ModeModule[] = [templateMode, parallelMode, scribbleMode, shardsMode, gridMode, type3dMode];
