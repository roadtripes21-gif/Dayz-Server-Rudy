// Read-only look at the facts database. Usage: node factscheck.mjs <path to item-facts.sqlite>
// It opens the file read-only, so it cannot change it. Prints file size, date, a fingerprint of the file, and what is inside.
import { DatabaseSync } from 'node:sqlite';
import { statSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const path = process.argv[2];
if (!path) { console.log('Usage: node factscheck.mjs <path to item-facts.sqlite>'); process.exit(1); }
let st;
try { st = statSync(path); } catch { console.log('NO FILE at ' + path); process.exit(2); }
console.log('File size (bytes):   ' + st.size);
console.log('File last changed:   ' + st.mtime.toISOString());
console.log('File fingerprint:    ' + createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 16) + '  (first 16 characters)');
const db = new DatabaseSync(path, { readOnly: true });
const one = (sql) => db.prepare(sql).get();
console.log('Database version:    ' + (one("select value v from meta where key='schema'")?.v ?? 'unknown') + '  (should be 3)');
console.log('Items (rows):        ' + one('select count(*) n from item_facts').n);
for (const r of db.prepare('select chain_status s, count(*) n from item_facts group by chain_status order by s').all()) console.log('  ' + r.s.padEnd(11) + String(r.n));
console.log("Items with a conflict: " + one("select count(*) n from item_facts where conflicts <> '[]'").n);
const hs = db.prepare('select entry_hash h from item_facts').all().map((x) => x.h).sort();
console.log('Contents fingerprint: ' + createHash('sha256').update(hs.join(',')).digest('hex').slice(0, 16) + '  (same contents give the same fingerprint)');
db.close();
