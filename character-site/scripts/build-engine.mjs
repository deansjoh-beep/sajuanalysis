// 저장소 루트에서: node character-site/scripts/build-engine.mjs
// 만세력 코드(src/utils/saju.ts, src/lib/analysis, src/lib/manseryeok)를 고친 뒤에는 다시 실행한다.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
const at = (p) => fileURLToPath(new URL(p, import.meta.url));
await build({
  entryPoints: [at('../src/engine-entry.ts')],
  outfile: at('../public/engine.js'),
  bundle: true, minify: true, charset: 'utf8', format: 'iife', globalName: 'UiSaju', platform: 'browser', target: 'es2020',
});
console.log('public/engine.js 생성 완료');
