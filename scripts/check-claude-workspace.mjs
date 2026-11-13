// Verifies the Claude workspace (CLAUDE.md, agents, skills). No deps. Run: pnpm check:claude
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const fail = (m) => errors.push(m);
const read = (p) => readFileSync(join(root, p), 'utf8');

function frontmatter(path) {
  if (!existsSync(join(root, path))) return fail(`missing file: ${path}`), null;
  const m = read(path).replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---/);
  if (!m) return fail(`${path}: no frontmatter`), null;
  const fm = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^(\w[\w-]*):\s*(.*)$/);
    if (kv) fm[kv[1]] = kv[2].trim();
  }
  return fm;
}

// CLAUDE.md
if (!existsSync(join(root, 'CLAUDE.md'))) fail('missing file: CLAUDE.md');
else {
  const lines = read('CLAUDE.md').replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n').length;
  if (lines > 120) fail(`CLAUDE.md has ${lines} lines (max 120)`);
}

// agents
const agents = ['api-architect', 'admin-ui-dev', 'pwa-dev', 'security-reviewer', 'qa-tester', 'finance-auditor'];
for (const a of agents) {
  const p = `.claude/agents/${a}.md`;
  const fm = frontmatter(p);
  if (!fm) continue;
  if (fm.name !== a) fail(`${p}: name "${fm.name}" != "${a}"`);
  if (!fm.description) fail(`${p}: empty description`);
  if (['security-reviewer', 'finance-auditor'].includes(a)) {
    if (!fm.tools) fail(`${p}: missing tools`);
    else if (/\b(Write|Edit|Bash|MultiEdit|NotebookEdit|PowerShell)\b/.test(fm.tools))
      fail(`${p}: read-only agent has write/exec tool: ${fm.tools}`);
  }
}

// Returns job ids and job `name:` values from the top-level `jobs:` mapping of a workflow file.
export function ciJobs(yaml) {
  const out = [];
  let inJobs = false;
  for (const line of yaml.replace(/\r\n/g, '\n').split('\n')) {
    if (/^\S/.test(line)) inJobs = /^jobs:\s*(#.*)?$/.test(line);
    else if (inJobs) {
      const id = line.match(/^ {2}([\w-]+|"[^"]+"|'[^']+'):\s*(#.*)?$/);
      const nm = line.match(/^ {4}name:\s*["']?([^"'#]+?)["']?\s*(#.*)?$/);
      if (id) out.push(id[1].replace(/["']/g, ''));
      else if (nm) out.push(nm[1]);
    }
  }
  return out;
}
{
  const sample = 'name: x\njobs:\n  api:\n    name: API\n  "mobile":\n    runs-on: u\nenv:\n  mobile:\n';
  const got = ciJobs(sample).join(',');
  if (got !== 'api,API,mobile') fail(`ciJobs self-check failed: ${got}`);
}

// Native app retired (2026-11-13): only admin/api/web may exist under apps/, no stray agents, no CI job named mobile
{
  for (const p of ['apps/web/package.json', 'apps/admin/package.json', 'packages/web-common/package.json'])
    if (!existsSync(join(root, p))) fail(`missing workspace package: ${p}`);
  const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n');
  const badApp = tracked.find((f) => /^apps\/[^/]+\//.test(f) && !/^apps\/(admin|api|web)\//.test(f));
  if (badApp) fail(`unexpected app directory tracked: ${badApp}`);
  const extra = readdirSync(join(root, '.claude/agents')).filter((f) => !agents.includes(f.replace(/\.md$/, '')));
  if (extra.length) fail(`unexpected agents: ${extra.join(', ')}`);
  if (existsSync(join(root, '.github/workflows/ci.yml')) && ciJobs(read('.github/workflows/ci.yml')).some((j) => /^mobile$/i.test(j)))
    fail('ci.yml still has a job named mobile');
}

// Stale references to the retired native client in the Claude workspace files.
{
  const files = ['CLAUDE.md'];
  for (const d of ['.claude/agents', '.claude/skills'])
    for (const f of readdirSync(join(root, d), { recursive: true })) if (String(f).endsWith('.md')) files.push(`${d}/${f}`);
  for (const f of files)
    if (/(admin|web), mobile|mobile (app|client)|\bflutter\b|\bdart\b/i.test(read(f))) fail(`${f}: stale reference to the retired native client`);
}

// skills
for (const s of ['sakko-module', 'sakko-rtl-ui', 'sakko-money', 'sakko-phase-report']) {
  const p = `.claude/skills/${s}/SKILL.md`;
  const fm = frontmatter(p);
  if (!fm) continue;
  if (fm.name !== s) fail(`${p}: name "${fm.name}" != "${s}"`);
  if (!fm.description) fail(`${p}: empty description`);
}

// pnpm commands quoted in CLAUDE.md must exist
if (existsSync(join(root, 'CLAUDE.md'))) {
  const pkgs = [{ dir: '.', scripts: JSON.parse(read('package.json')).scripts ?? {}, name: 'sakko' }];
  for (const base of ['apps', 'packages'])
    for (const d of readdirSync(join(root, base))) {
      const f = `${base}/${d}/package.json`;
      if (existsSync(join(root, f))) {
        const j = JSON.parse(read(f));
        pkgs.push({ dir: `${base}/${d}`, scripts: j.scripts ?? {}, name: j.name });
      }
    }
  const all = new Set(pkgs.flatMap((p) => Object.keys(p.scripts)));
  const builtins = new Set(['install', 'add', 'exec', 'dlx', 'run', 'i']);
  for (const [, cmd] of read('CLAUDE.md').matchAll(/`(pnpm [^`]+)`/g)) {
    const t = cmd.split(/\s+/).slice(1);
    if (t[0] === '--filter' || t[0] === '-F') {
      const pkg = pkgs.find((p) => p.name === t[1]);
      let s = t[2] === 'run' ? t[3] : t[2];
      if (!pkg) fail(`CLAUDE.md: unknown package in "${cmd}"`);
      else if (s && !builtins.has(s) && !(s in pkg.scripts)) fail(`CLAUDE.md: "${cmd}" -> no script "${s}" in ${pkg.name}`);
    } else if (t[0] === 'run') {
      if (!all.has(t[1])) fail(`CLAUDE.md: "${cmd}" -> no such script`);
    } else if (!builtins.has(t[0]) && !(t[0] in pkgs[0].scripts)) fail(`CLAUDE.md: "${cmd}" -> no root script "${t[0]}"`);
  }
}

// money rule content must not silently disappear
function mustContain(path, needles) {
  if (!existsSync(join(root, path))) return;
  const t = read(path);
  for (const n of needles) if (!t.includes(n)) fail(`${path}: missing "${n}"`);
}
mustContain('.claude/skills/sakko-money/SKILL.md', ['11,667', '11,666', '50', '15', '35']);
mustContain('.claude/agents/finance-auditor.md', ['11,666']);

if (errors.length) {
  console.error(`check:claude FAILED (${errors.length})\n` + errors.map((e) => ` - ${e}`).join('\n'));
  process.exit(1);
}
console.log('check:claude OK');
