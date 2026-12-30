// The owner does word for word what a screen says. The hunts of 29 and 30 December obeyed Studio's sentences one by one: each time one told him to repair a file by himself, a copy, a delete or a step back in History cost him something he had
// approved, and no list showed it. So every sentence in Studio that tells him to do something to a file or in Git must stand here, with the reason why it cannot cost him anything (docs/records/milestone-2/export-stops.md, "What a sentence may say").
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseSync } from 'vite';
import { describe, expect, it } from 'vitest';
import { backAgain, SAFE, windowsOwn } from '@studio/core/src/words';
import { tells } from './advice';

const root = join(__dirname, '../../..');
const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : []; });
/** Every text in a source file, in sentences. What is filled in later is a "…". */
const sentences = (name: string, source: string): string[] => {
  const read = parseSync(name, source); expect(read.errors, name).toEqual([]); const out: string[] = [];
  const visit = (n: any): void => {
    if (Array.isArray(n)) { n.forEach(visit); return; } if (!n || typeof n !== 'object') return;
    if (n.type === 'TemplateLiteral') out.push(n.quasis.map((q: any) => q.value.cooked ?? '').join('…')); else if ((n.type === 'Literal' && typeof n.value === 'string') || n.type === 'JSXText') out.push(n.value);
    for (const k of Object.keys(n)) visit(n[k]);
  };
  visit(read.program); return out.map((t) => t.replace(/\s+/g, ' ').trim()).filter((t) => t.includes(' ')).flatMap((t) => t.split(/(?<=[.!?])\s+(?=\S)/));
};
const MAY: Record<string, string[]> = {
  'it tells him to leave everything as it is': [
    'Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History.', 'Do not move, copy or delete anything, here or on your server, and do not go back in History.', 'Leave everything else where it is, and do not go back in History.',
    'Do not move, copy or delete anything, here or on your server.', 'Do not go back in History.', 'Do not copy or delete anything.', 'If you do not know why it changed, copy nothing yet, and ask ….', ', before you move or delete them):',
  ],
  'it says what is so, and asks for nothing': [
    'Going back in History can bring … back, but that also undoes everything that was saved after it, mod updates too.', 'Git was told to ignore this file, so Studio cannot compare it, save it or copy it.', 'The running server keeps this file for itself, so Studio must not copy it, replace it or ask you to delete it.',
    'The commit for the batch does not hold exactly what Studio wrote (…), so Studio took the commit back and put the files back as they were.', "Git's staging area could not be brought up to date after the last save or restore", 'Another batch or restore may have been saved in between, so what it would undo is no longer what you saw.',
    'But the disk did not confirm that it has really stored ……, so the restore is NOT reported as verified: after a power cut … could be old, empty or damaged.', 'But Studio cannot save, or go back in History, while a change to such a file is not saved in Git.', '… changes from … go back to their old values.', 'put back by a restore (… undone)',
    'Server owners do not agree on what the game does then: it may leave those items out, or bring no loot back at all.', 'This one has another name, so Studio does not know which items are in it.', '… … put back as they were before …, and the kept snapshot was deleted.', 'Studio will only finish tidying up and delete the kept snapshot "…".',
    'Delete zone deletes the zone file; you choose each time whether the traders standing in it stay in traders.map.', 'Remove takes one placed trader (one traders.map line) out; its trader file stays.', 'Mods that search the profile folder found nothing, so they ran as if their settings were gone (empty traders, default loadouts).',
  ],
  "a button or a box of Studio's own: it goes through Proposals, or no server file changes": [
    'Only if you no longer want … on your server: take the line out, on the Loot files screen.', 'Open Traders again to see who stands there now, and delete the zone there.', 'Put them right on the Sorting screen first, where that is possible.', 'Correct that on the Sorting screen, and Studio can look at each of them here.', 'Choose another name.',
    ', and undo what you typed in it,', 'Press "Save change" on the right, or put the old number back.', 'Make it again, or discard it.', 'Click one to rename it, merge it or move items out.', 'Click a subcategory to rename it, merge it or move items out of it, or add one of your own.', 'You can also leave this empty and move items later.',
    'Put a comma between words.', '… move… to …….', 'Undo: keep the different percentages of …', 'Copy from the game or iZurvive; any number of decimals.', 'Put … new price… in the boxes', 'Take out this zone and its … new trader…', 'Delete the lock … that Git left?', 'Put the files back from before …?',
  ],
  'he only looks, or presses a button again': ['Open History to see whether it was saved; do not make it again before you have looked.', 'Open History to see whether it was saved, and do not make it again until you have looked.', 'Open History and choose it: Studio checks its backup once more there.', 'Look at …, then restore again.', 'Close the program that uses it (an editor, antivirus, backup or sync tool), then restore again.…'],
  'the export folder: what he copies from it stood on the list, and no server file is made from it': ['Copy each file to the same place you took it from.', 'Delete on the server:', 'Move it away and try again.'],
  "a lock that Git left behind, named, after every program is closed: it holds nothing of his": ['If it keeps failing and a .lock file is named here: close Studio, delete that file, and start Studio again.', 'If … still there then, close Studio, delete only …, and start Studio again.', 'If … still there then, close Studio, delete only …, and start Studio again'],
  'only capitals differ: to Windows it is the same file, with the same bytes': ['Rename … to the capitals Git has before you save a change there.', 'Rename the file back to the name Git has, then try again.'],
  'only desktop.ini and Thumbs.db, which Windows makes by itself': ['Delete … there, then check again.', 'Windows made …: delete … there, then try again.'],
  'the first start: nothing is approved yet, and his server still has every file': [
    'If one of them belongs in another place, put it there, as on your server.', 'Move another map or a backup out of the Studio data folder.', 'Your server has a folder with the name of the map in mpmissions, such as empty.deerisle: copy that whole folder, not what is in it, and take away what lies straight in mpmissions now.',
    'Move only this file out of the Studio data folder, not the folder it lies in.', 'If all of it is a backup or another map, move the folder out of the Studio data folder.', 'If your server needs anything else in it, move only those files out.', 'Copy it from your server now: Export makes no folder without it.',
    'Choose another name, such as DayZ-Studio-Data.', 'Remove it (it could make Git leave out or change your files), then try again.', 'Move it into server-copy, or move it away.', 'Copy your mission folder (for example empty.deerisle) there.', 'Delete it (Studio writes it again), then try again.', 'Then copy your server files in, by hand:',
    "Nothing was saved yet; copy the files in, then press I've copied them again.", 'If you never put any mods there, copy each mod\'s settings folder into server-copy\\mods, then press "Check again".',
  ],
  'a file that Studio only reads and never writes, or one that was not read before': [
    'If not, run it again, and if that fails too, delete the file studio/item-facts.sqlite first, and no other: it is made again from the mods.', 'Copy item-facts.sqlite into the folder …, and open this page again.', "Put a copy of your map's file here: …", 'Best before you approve their tiers, put it here: …', 'Put the mod folders themselves there.',
    'Update the mod the log names, or take it out until it is updated.',
  ],
  'no words for the owner, or the AI key': ['Edit out of range: …-… (file is … bytes)', 'repair kit, repair, cleaning kit, sewing kit, sewing, sharpening stone, whetstone, epoxy, duct tape, tire repair, solder', 'DELETE FROM settings WHERE name = ?', 'DELETE FROM wanted WHERE about = ?', 'INSERT OR REPLACE INTO failed_runs (id, record, created_at) VALUES (?,?,?)', 'DELETE FROM failed_runs WHERE id = ?',
    'Copy the whole key and paste it again.', 'Anthropic does not accept this key, so it was not kept.… Copy it again, or make a new one on the Anthropic page.', 'A second safety net: put credit on the Anthropic account in small amounts, and leave automatic top-up off.'],
};

describe('no screen tells the owner to repair a file by himself', () => {
  const all = ['core', 'service', 'ui'].flatMap((p) => files(join(root, 'packages', p, 'src'))).flatMap((f) => sentences(f, readFileSync(f, 'utf8')).filter(tells));
  const allowed = Object.values(MAY).flat();

  it('each sentence that tells him to do something to a file is one of those above, with the reason why it cannot cost him anything', () => {
    expect([...new Set(all)].filter((s) => !allowed.includes(s))).toEqual([]);
  });
  it('and nothing stands above that Studio does not say any more', () => { expect(allowed.filter((s) => !all.includes(s))).toEqual([]); expect(new Set(allowed).size).toBe(allowed.length); });

  // the sentences that lost him something when they were obeyed (the hunts of 29 and 30 December): each of them would be found
  it.each(['Put it back, or go back in History to before it was lost.', 'Rollback in History brings it back.', 'Copy the one from the folder of your map on the server.', 'Take the one that is only an example out of the working copy.', 'Save it in Git, or take the line out.', 'Give one of them another name, as the Loot files screen says.',
    "Delete this one from your working copy.", "If you changed something in it, make that change in the mod's file first, and replace it with a new one.", 'Commit or unstage them, then try again.', 'Rename one of them.', 'Put the file back and save it in Git, or take the line out by hand.', 'If you changed it, take out what you changed and save it in Git.',
    "Put your server's own file in that folder.", 'Restore it from Git, then check again.', 'What to do: move or delete the file yourself (look at it first if you are not sure what it is).'])('%s', (s) => { expect(sentences('a.ts', `export const a = ${JSON.stringify(s)};`).some(tells)).toBe(true); });

  it('the safe ending names everything he must not do, and who to ask', () => { expect(SAFE).toBe('Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files.'); expect(backAgain('it')).toContain('also undoes everything that was saved after it'); });
  it('only what Windows itself makes may be deleted, and never the copy an editor made: that can be the last good one', () => {
    for (const f of ['desktop.ini', 'server-copy/mods/A/Desktop.ini', 'server-copy/Thumbs.db']) expect(windowsOwn(f), f).toBe(true);
    for (const f of ['types.xml.bak', 'types - Copy.xml', '~types.xml', 'server-copy/mods/desktop.ini/types.xml', 'my-desktop.ini', 'thumbs.db.xml', 'types.xml.orig']) expect(windowsOwn(f), f).toBe(false);
  });
});
