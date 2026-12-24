import { scanMods } from '../../../../packages/service/src/facts/scan';
const t=Date.now();const r=scanMods([process.argv[2]!]);
console.log('ms',Date.now()-t,'maxRSS MB',Math.round(process.resourceUsage().maxRSS/1024),'classes',r.sources[0]?.classes);
