// Cross-platform packaging: copies the static build + bridge files into dist/ and zips them.
// Run after `next build` (see the "package" npm script).
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const name = 'bottle-pattern-studio';
const target = join('dist', name);

if (!existsSync('out')) {
  console.error('out/ not found — the Next.js build did not produce a static export.');
  process.exit(1);
}

rmSync('dist', { recursive: true, force: true });
mkdirSync(target, { recursive: true });

const files = ['bridge.py', 'grasshopper_receiver.py', 'README.md', ...readdirSync('.').filter((f) => f.endsWith('.gh'))];
cpSync('out', join(target, 'out'), { recursive: true });
for (const file of files) {
  if (existsSync(file)) cpSync(file, join(target, file));
  else console.warn(`skipping missing file: ${file}`);
}

const zip = `${name}.zip`;
if (process.platform === 'win32') {
  // Windows 10+ ships bsdtar, which writes zip archives with -a and a .zip name.
  execFileSync('tar.exe', ['-a', '-c', '-f', zip, name], { cwd: 'dist', stdio: 'inherit' });
} else {
  execFileSync('zip', ['-qr', zip, name], { cwd: 'dist', stdio: 'inherit' });
}
console.log(`packaged dist/${zip}`);
