import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'export',
  images: { unoptimized: true },
  webpack: (cfg) => {
    // transformers.js ships Node-only optional deps; the browser build doesn't need them.
    cfg.resolve.alias = { ...cfg.resolve.alias, sharp$: false, 'onnxruntime-node$': false };
    return cfg;
  },
};

export default config;
