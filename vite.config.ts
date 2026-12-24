import { defineConfig, type Plugin } from 'vite';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const walk = (dir: string, base = ''): string[] => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f), rel = base ? `${base}/${f}` : f;
  return statSync(p).isDirectory() ? walk(p, rel) : [rel];
});

// Service worker écrit au moment du build : il connaît les vrais noms des fichiers.
function offline(): Plugin {
  return {
    name: 'offline-sw', apply: 'build',
    generateBundle(_, bundle) {
      const code = Object.keys(bundle).filter((f) => /\.(js|css)$/.test(f));
      const fonts = Object.keys(bundle).filter((f) => /latin-[^/]*\.woff2$/.test(f) && !/latin-ext/.test(f));
      const assets = walk('public').filter((f) => !/\.(md|webmanifest)$/.test(f));
      const shell = ['./', 'index.html', 'manifest.webmanifest', 'icon.svg', ...code, ...fonts, 'assets/cities/analakely.json', 'assets/cities/analakely.webp'];
      const hash = createHash('sha1');
      for (const f of assets) hash.update(readFileSync(join('public', f)));
      const id = hash.update(code.join()).digest('hex').slice(0, 10);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: readFileSync('src/sw.template.js', 'utf8').replace('__ID__', id).replace('__SHELL__', JSON.stringify(shell)).replace('__ALL__', JSON.stringify(assets)) });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [offline()],
  build: { target: 'es2022', chunkSizeWarningLimit: 2600 },
  test: { environment: 'happy-dom', include: ['tests/**/*.test.ts'] },
} as Parameters<typeof defineConfig>[0]);
