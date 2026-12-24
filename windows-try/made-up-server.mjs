// TEMPORARY (never merged): a made-up DayZ server folder. Every name, number and price here is invented; nothing comes from the owner's or anyone's files.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const J = (v) => JSON.stringify(v, null, 4);
const crlf = (s) => s.replace(/\r?\n/g, '\r\n');
const pad = (n) => String(n).padStart(2, '0');
const kinds = { weapons: ['Demo_Rifle', 14, ['Military']], food: ['Demo_Tin', 12, ['Town', 'Village']], tools: ['Demo_Tool', 10, ['Farm']], clothes: ['Demo_Coat', 12, ['Town']] };

export const M = 'mpmissions/empty.deerisle';
export const B = 'mods/DayZ-Expansion-Bundle';
export const TYPES = `${M}/db/types.xml`;

function type(name, nominal, min, category, usage, tier) {
  return `  <type name="${name}">\n    <nominal>${nominal}</nominal>\n    <lifetime>7200</lifetime>\n    <restock>1800</restock>\n    <min>${min}</min>\n    <quantmin>-1</quantmin>\n    <quantmax>-1</quantmax>\n    <cost>100</cost>\n`
    + `    <flags count_in_cargo="0" count_in_hoarder="0" count_in_map="1" count_in_player="0" crafted="0" deloot="0" />\n    <category name="${category}" />\n${usage.map((u) => `    <usage name="${u}" />\n`).join('')}    <value name="Tier${tier}" />\n  </type>\n`;
}
export function typesXml() {
  let out = '\uFEFF<?xml version="1.0" encoding="utf-8"?>\n<types>\n';
  for (const [category, [stem, count, usage]] of Object.entries(kinds)) for (let i = 1; i <= count; i++) {
    const nominal = i === 1 ? 10 : i === 2 ? 0 : 5 + i * 3; // the first of each kind is 10, the second 0
    out += type(`${stem}_${pad(i)}`, nominal, nominal ? Math.ceil(nominal * 0.6) : 0, category, usage, (i % 4) + 1);
  }
  return crlf(`${out}</types>\n`);
}
const entry = (c, min, max, variants = []) => ({ ClassName: c, MaxPriceThreshold: max, MinPriceThreshold: min, SellPricePercent: -1.5, MaxStockThreshold: 10, MinStockThreshold: 1, QuantityPercent: -1, SpawnAttachments: [], Variants: variants });
const floats = (s) => s.replace(/("SellPricePercent": -1)\.5/g, '$1.0').replace(/("(?:SellPricePercent|BuyPricePercent|InitStockPercent|Radius)": -?\d+)(?=[,\n])/g, '$1.0');
const market = (name, items) => floats(J({ m_Version: 12, DisplayName: `#STR_${name.toUpperCase()}`, Icon: 'Deliver', Color: 'FBFCFEFF', IsExchange: 0, InitStockPercent: 75, Items: items }));
const trader = (name, cats, items = {}) => J({ m_Version: 13, DisplayName: `#STR_${name.toUpperCase()}`, MinRequiredReputation: 0, TraderIcon: 'Shotgun', Currencies: ['demo_coin'], Categories: cats, Items: items });

export function madeUpServer() {
  const many = (stem, n, base) => Array.from({ length: n }, (_, i) => entry(`${stem}_${pad(i + 1)}`, base + i * 20, base * 2 + i * 20));
  return {
    [TYPES]: typesXml(),
    [`${M}/cfglimitsdefinition.xml`]: crlf(`<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>\n<lists>\n    <categories>\n${Object.keys(kinds).map((k) => `        <category name="${k}"/>\n`).join('')}    </categories>\n    <tags>\n        <tag name="floor"/>\n    </tags>\n    <usageflags>\n${['Military', 'Town', 'Village', 'Farm'].map((k) => `        <usage name="${k}"/>\n`).join('')}    </usageflags>\n    <valueflags>\n${[1, 2, 3, 4, 5].map((k) => `        <value name="Tier${k}"/>\n`).join('')}    </valueflags>\n</lists>\n`),
    [`${M}/db/events.xml`]: '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>\n<events>\n    <event name="DemoEvent">\n        <nominal>3</nominal>\n    </event>\n</events>\n',
    [`${M}/init.c`]: 'void main()\r\n{\r\n    // made-up file\r\n}\r\n',
    [`${B}/Market/Assault_Rifles.json`]: market('Assault_Rifles', many('demo_rifle', 14, 1000)),
    [`${B}/Market/Ammo.json`]: market('Ammo', [entry('ammo_545x39', 30, 50), entry('ammo_demo_9mm', 20, 40)]),
    [`${B}/Market/Boats.json`]: market('Boats', [entry('demo_rowing_boat', 22000, 44000, ['demo_rowing_boat_red']), entry('demo_speed_boat', 60000, 90000)]),
    [`${B}/Market/Food.json`]: market('Food', many('demo_tin', 12, 40)),
    [`${B}/traders/Weapons.json`]: trader('Weapons', ['Assault_Rifles', 'Food:3'], {}),
    [`${B}/traders/Food.json`]: trader('Food', ['Food'], {}),
    [`${B}/traders/Boats.json`]: trader('Boats', ['Boats'], {}),
    [`${B}/traderzones/World.json`]: floats(J({ m_Version: 6, m_DisplayName: 'World Trader Zone', Position: [7500, 0, 7500], Radius: 15000, BuyPricePercent: 100, SellPricePercent: -1.5, Stock: {} })),
    [`${B}/settings/MarketSettings.json`]: floats(J({ m_Version: 17, MarketSystemEnabled: 1, SellPricePercent: 75 })),
    'mods/Demo Good Mod/types.xml': '<types>\n  <type name="Demo_Lamp">\n    <nominal>4</nominal>\n    <min>2</min>\n  </type>\n</types>\n',
    'mods/Demo Broken Mod/types.xml': '<types>\n  <type name="Demo_Torch">\n    <nominal>4</nominal>\n  </typ>\n</types>\n',
  };
}
export function writeServer(folder) {
  const files = madeUpServer();
  for (const [rel, text] of Object.entries(files)) { const full = join(folder, ...rel.split('/')); mkdirSync(dirname(full), { recursive: true }); writeFileSync(full, text); }
  return Object.keys(files);
}
