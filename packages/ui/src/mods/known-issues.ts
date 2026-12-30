// Known problems with DayZ 1.30 (D-025). A list to read, not a check: almost all sit in the mods' own scripts or on the server, where Studio does not look.
// It names no mod and no map (D-016). Every line comes from the sources beside it (GR-031); nothing goes in without one. Change the date when the list is looked over again.
import { HELPER } from '@studio/core/src/words';

export interface KnownIssue { id: string; title: string; effect: string; todo: string; status: string; sources: { name: string; url: string }[] }

export const CHECKED_ON = '22 Dec 2026';
const WIKI = { name: 'Update 1.30 change log (DayZ Wiki)', url: 'https://dayz.wiki.gg/wiki/Update_1.30' };
const NOTES = { name: 'Bohemia patch notes', url: 'https://dayz.com/article/game-update/1-30-experimental-release/dayz-steam-patch-notes' };

export const KNOWN_ISSUES: KnownIssue[] = [
  {
    id: 'navmesh', title: 'Map mods need a new walking map (navmesh)',
    effect: 'With an old one, infected stand still or never appear. The server log says "Navmesh could not be loaded: Invalid version".',
    todo: `Your map mod has to be made for the exact server version you run (the format changed again within 1.30). Ask ${HELPER}, before you change its files: a fresh copy would take away what you approved in it.`,
    status: 'Since 15 Oct 2026 (1.30.164078). Each map mod has to fix it itself.',
    sources: [NOTES, { name: 'Report with the log line', url: 'https://steamcommunity.com/sharedfiles/filedetails/?id=3820602476' }],
  },
  {
    id: 'unlock-server', title: 'Mods that use combination locks can stop the server starting',
    effect: 'DayZ renamed UnlockServer to UnlockOnServer. The log says "Undefined function \'CombinationLock.UnlockServer\'".',
    todo: `The mod that the log names needs an update. Ask ${HELPER}, before you change its files: a fresh copy would take away what you approved in it.`,
    status: 'Since 15 Oct 2026 (1.30.164078). Each mod has to fix it itself.',
    sources: [{ name: 'Example fix on GitHub', url: 'https://github.com/VanillaPlusPlus/VPP-Admin-Tools/pull/217' }, WIKI],
  },
  {
    id: 'cfggameplay-on', title: 'cfggameplay.json is now used by default',
    effect: 'Before 1.30 it had to be switched on. Settings in a file you never used can now take effect.',
    todo: 'Check that cfggameplay.json in your mission folder says what you want.',
    status: 'Since 15 Oct 2026 (1.30.164078). A change, not a fault.',
    sources: [WIKI],
  },
  {
    id: 'find-file', title: 'Mods did not find their own settings files',
    effect: 'Mods that search the profile folder found nothing, so they ran as if their settings were gone (empty traders, default loadouts).',
    todo: 'Run server version 1.30.164200 or later.',
    status: 'Fixed by Bohemia on 21 Oct 2026 (1.30.164200).',
    sources: [NOTES, WIKI, { name: 'What it looks like (LOW.MS)', url: 'https://low.ms/knowledgebase/dayz-1-30-mods-not-working' }],
  },
  {
    id: 'compressed-pbo', title: 'Some mods with compressed files did not load',
    effect: 'A mod file (PBO) with compressed files inside could fail to load.',
    todo: 'Run server version 1.30.164289 or later.',
    status: 'Fixed by Bohemia on 3 Nov 2026 (1.30.164289).',
    sources: [NOTES, WIKI],
  },
  {
    id: 'spawned-objects', title: 'Objects added through cfggameplay.json were invisible',
    effect: 'Buildings and props placed that way were there but could not be seen.',
    todo: 'Run server version 1.30.164393 or later.',
    status: 'Fixed by Bohemia on 30 Nov 2026 (1.30.164393).',
    sources: [NOTES, WIKI],
  },
];
