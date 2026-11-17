import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';

/** In `npm run dev`, forward /api calls to a locally running bridge.py. */
const BRIDGE = process.env.BRIDGE_URL ?? 'http://127.0.0.1:8765';

/**
 * Background removal (onnxruntime-web) only runs in the browser and has no Node build, so leave it
 * out of the server bundle that Next uses for prerendering.
 */
const webpack: NextConfig['webpack'] = (cfg, { isServer }) => {
  if (isServer) cfg.resolve.alias = { ...cfg.resolve.alias, 'onnxruntime-web/wasm': false };
  return cfg;
};

export default function config(phase: string): NextConfig {
  if (phase === PHASE_DEVELOPMENT_SERVER) {
    return {
      webpack,
      async rewrites() {
        return [{ source: '/api/:path*', destination: `${BRIDGE}/api/:path*` }];
      },
    };
  }
  // `npm run build` writes a static site to out/, which bridge.py serves.
  // Pin the root so stray lockfiles in parent folders aren't mistaken for the workspace.
  return { output: 'export', images: { unoptimized: true }, outputFileTracingRoot: process.cwd(), webpack };
}
