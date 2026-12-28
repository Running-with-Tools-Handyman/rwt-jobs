import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const file = (p) => fileURLToPath(new URL(p, import.meta.url));

// The demo copy (`--mode demo`, served from /demo/) is the same app with a pretend database in the browser: the file
// that says "no demo" is swapped for the one that starts it, and the real phone number becomes a made-up one.
const demo = {
  name: 'rwt-demo',
  enforce: 'pre',
  async resolveId(id, from) {
    if (id === 'npm:@supabase/supabase-js@2') return this.resolve('@supabase/supabase-js', file('src/main.jsx'), { skipSelf: true });
    if (/demo\/off\.js$/.test(id) && from) return file('src/demo/on.js');
    return null;
  },
  transform: (code, id) => (/\/src\/[^/]+\.jsx?$/.test(id) ? code.replace(/https:\/\/claude\.ai\/artifact\/\w+/g, '').replaceAll('(314) 941-4573', '(803) 555-0100').replaceAll('+13149414573', '+18035550100') : null),
};

// base './' so the app works from https://<user>.github.io/rwt-jobs/
export default defineConfig(({ mode }) => (mode === 'demo'
  ? { plugins: [demo, react()], base: './', build: { target: 'es2022' }, esbuild: { target: 'es2022' } }
  : { plugins: [react()], base: './' }));
