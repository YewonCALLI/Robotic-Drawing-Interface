/** Runs the Maze Text pattern off the main thread, so the page stays responsive while it grows. */
import { grow } from './maze-grow';
import { maze, type Mask, type MazeResult, type MazeSettings } from './maze-lines';

export type MazeJob = { id: number; mask: Mask; settings: MazeSettings };
/** Sent while the line grows (`done: false`, a picture so far) and once at the end. */
export type MazeReply = MazeResult & { id: number; done: boolean };

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<MazeJob>) => void) | null;
  postMessage: (message: MazeReply) => void;
};

scope.onmessage = (e) => {
  const { id, mask, settings } = e.data;
  const result =
    settings.method === 'line'
      ? grow(mask, settings, (r) => scope.postMessage({ id, ...r, done: false }))
      : maze(mask, settings);
  scope.postMessage({ id, ...result, done: true });
};
