// Retired project addresses: the nginx rule (the real 301) and the Angular
// route (in-app navigation) must say the same thing, for both languages, with
// no chain, no loop and no effect on neighbouring addresses.
//
// This reads the rule and applies its pattern; it does not run nginx. A run
// against the real server is a release check (docs/runbooks/project-slug-change.md).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'FrontEnd');
const nginx = readFileSync(join(root, 'nginx.conf.template'), 'utf8');
const routes = readFileSync(join(root, 'src/app/app.routes.ts'), 'utf8');

const rules = [...nginx.matchAll(/location ~ (\^\/\(ar\/\)\?projects\/\S+\$) \{\s*return (\d+) (\S+);\s*\}/g)].map((m) => ({ pattern: new RegExp(m[1]), status: Number(m[2]), to: m[3] }));
// app.routes.ts lists them once (RETIRED_PROJECTS) and builds an absolute target per language.
const table = routes.match(/const RETIRED_PROJECTS[^=]*= \{([\s\S]*?)\};/)?.[1] ?? '';
const routed = new Map([...table.matchAll(/'([^']+)': '([^']+)'/g)].map((m) => [`projects/${m[1]}`, `projects/${m[2]}`]));

/** What nginx answers for a path under these rules: the first matching rule, as nginx does for regex locations. */
function answer(path) {
  for (const rule of rules) {
    const m = rule.pattern.exec(path);
    if (m) return { status: rule.status, location: rule.to.replace(/\$1/g, m[1] ?? '') };
  }
  return null;
}

test('the retired Diyari address answers 301 to the new one, in English and Arabic', () => {
  assert.deepEqual(answer('/projects/diyari-irqah-residential'), { status: 301, location: '/projects/diyari-al-arid-residential' });
  assert.deepEqual(answer('/ar/projects/diyari-irqah-residential'), { status: 301, location: '/ar/projects/diyari-al-arid-residential' });
});

test('the retired duplex villa address answers 301 to Hana Al Saif, in English and Arabic', () => {
  assert.deepEqual(answer('/projects/contemporary-duplex-villa-riyadh'), { status: 301, location: '/projects/hana-al-saif-dammam' });
  assert.deepEqual(answer('/ar/projects/contemporary-duplex-villa-riyadh'), { status: 301, location: '/ar/projects/hana-al-saif-dammam' });
});

test('one hop: no destination is itself redirected', () => {
  for (const rule of rules) for (const prefix of ['', 'ar/']) assert.equal(answer(rule.to.replace('$1', prefix)), null, rule.to);
});

test('neighbouring addresses are left alone', () => {
  for (const path of ['/projects', '/projects/diyari-al-arid-residential', '/ar/projects/diyari-al-arid-residential', '/projects/diyari-irqah-residential-2', '/projects/diyari-irqah', '/x/projects/diyari-irqah-residential', '/projects/al-munsiyah-residential-compound-diyari-real-estate', '/en/projects/diyari-irqah-residential', '/projects/DIYARI-IRQAH-RESIDENTIAL'])
    assert.equal(answer(path), null, path);
});

test('every nginx project redirect has the same Angular route, and the other way round', () => {
  const fromNginx = new Map(rules.map((r) => [r.pattern.source.match(/projects\\\/(.+)\$$/)[1].replace(/\\/g, ''), r.to.replace('/$1', '')]));
  assert.ok(fromNginx.size >= 2, 'found the project redirects');
  assert.deepEqual([...fromNginx].map(([from, to]) => [`projects/${from}`, to]).sort(), [...routed].sort());
  assert.match(routes, /redirectTo: `\$\{prefix\}\/projects\/\$\{to\}`/, 'absolute target, per language');
  assert.doesNotMatch(routes, /redirectTo: '(projects\/|SBC|diyari)/, 'no relative project redirect');
  for (const rule of rules) assert.equal(rule.status, 301);
});
