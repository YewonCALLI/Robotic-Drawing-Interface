import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';

/** In `npm run dev`, forward /api calls to a locally running bridge.py. */
const BRIDGE = process.env.BRIDGE_URL ?? 'http://127.0.0.1:8765';

export default function config(phase: string): NextConfig {
  if (phase === PHASE_DEVELOPMENT_SERVER) {
    return {
      async rewrites() {
        return [{ source: '/api/:path*', destination: `${BRIDGE}/api/:path*` }];
      },
    };
  }
  // `npm run build` writes a static site to out/, which bridge.py serves.
  // Pin the root so stray lockfiles in parent folders aren't mistaken for the workspace.
  return { output: 'export', images: { unoptimized: true }, outputFileTracingRoot: process.cwd() };
}
