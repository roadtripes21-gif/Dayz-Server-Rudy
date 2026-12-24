import { mkdirSync, writeFileSync, symlinkSync } from 'node:fs';
// Needs the 6c-fix2 build branch (scan.ts is not on main yet). Run from the repo root: node --import tsx docs/reviews/2026-12-11-step6c-fix2/link-scenarios.ts
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanMods } from '../../../packages/service/src/facts/scan';
const B = mkdtempSync(join(tmpdir(), 'links-'));
const cfg = 'class CfgVehicles { class A { scope = 2; }; };';
const mk = (d: string) => { mkdirSync(d + '/addons', { recursive: true }); writeFileSync(d + '/addons/config.cpp', cfg); };
// scenario 2: root is a mod + link inside
mkdirSync(B + '/s2/tgt', { recursive: true }); writeFileSync(B + '/s2/addons-x', ''); mkdirSync(B + '/s2/addons', { recursive: true }); writeFileSync(B + '/s2/addons/config.cpp', cfg); symlinkSync(B + '/s2/tgt', B + '/s2/@Sub');
const r2 = scanMods([B + '/s2']); console.log('S2 links', JSON.stringify(r2.links));
// scenario 3: two roots
mk(B + '/s3/r1/@A'); mkdirSync(B + '/s3/r2', { recursive: true }); symlinkSync(B + '/s3/r1/@A', B + '/s3/r2/@L');
const r3 = scanMods([B + '/s3/r1', B + '/s3/r2']); console.log('S3', JSON.stringify(r3.mods.map(m => [m.mod, m.status, m.reason])));
rmSync(B, { recursive: true, force: true });
