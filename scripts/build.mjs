// Build wrapper: stamps every build with an id, writes it to public/version.json (served as /version.json)
// and bakes the same id into the client (NEXT_PUBLIC_BUILD_ID). The page compares the two to tell a user
// that a newer version was deployed. Usage: node scripts/build.mjs  (npm run build / npm run deploy).
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

let sha = '';
try { sha = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout.trim(); } catch { /* not a git checkout */ }
const id = `${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}${sha ? `-${sha}` : ''}`;

mkdirSync('public', { recursive: true });
writeFileSync('public/version.json', JSON.stringify({ id, builtAt: new Date().toISOString() }) + '\n');
console.log(`Build id: ${id}`);

const run = spawnSync('npx', ['vinext', 'build'], { stdio: 'inherit', shell: true, env: { ...process.env, NEXT_PUBLIC_BUILD_ID: id } });
process.exit(run.status ?? 1);
