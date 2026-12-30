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
    'Do not move, copy or delete anything, here or on your server.', 'Do not go back in History.', 'Do not copy or delete anything.', 'If you do not know why it changed, copy nothing yet, and ask ….', 'Do not put a fresh copy of the mod over it: that would take away what you changed in it.', ', before you move or delete them):',
  ],
  'it says what is so, and asks for nothing': [
    'Going back in History can bring … back, but that also undoes everything that was saved after it, mod updates too.', 'Git was told to ignore this file, so Studio cannot compare it, save it or copy it.', 'The running server keeps this file for itself, so Studio must not copy it, replace it or ask you to delete it.',
    'The commit for the batch does not hold exactly what Studio wrote (…), so Studio took the commit back and put the files back as they were.', "Git's staging area could not be brought up to date after the last save or restore", 'Another batch or restore may have been saved in between, so what it would undo is no longer what you saw.',
    'But the disk did not confirm that it has really stored ……, so the restore is NOT reported as verified: after a power cut … could be old, empty or damaged.', 'But Studio cannot save, or go back in History, while a change to such a file is not saved in Git.', '… changes from … go back to their old values.', 'put back by a restore (… undone)', 'Studio printed no Git command; if you need this finished, ask for help and keep the snapshot.', 'Nothing is lost: the files can be put back as they were before it.', 'After that you can restore again.', 'Restoring an earlier state (…) failed, and something of it is still on the disk.', '…, and nothing of it has to be put back.',
    'They may use the numbers of an older version of the map, so their other tiers may be wrong too.', 'What you can go back to is ….', 'Restoring undoes every later change, not just this one.', ', to put each mod\'s settings folder into server-copy\\mods and save it in Git.', 'If this one had settings, or should have, ask …: a copy from your server can be older than what you approved.', 'Items you moved can be moved back.',
    "Studio edits copies of your server's config files in this folder, and keeps every approved change in Git there so you can roll back.", 'Studio will make this folder, start its history, and set Git so Windows never changes line endings in your server files.', 'Studio kept a snapshot from before this, so the files can be put back.',
    'Server owners do not agree on what the game does then: it may leave those items out, or bring no loot back at all.', 'An unknown category or place was not tried, and server owners do not agree on it: the game may leave those items out, or bring no loot back at all.', 'This one has another name, so Studio does not know which items are in it.', '… … put back as they were before …, and the kept snapshot was deleted.', 'Studio will only finish tidying up and delete the kept snapshot "…".',
    'Delete zone deletes the zone file; you choose each time whether the traders standing in it stay in traders.map.', 'Remove takes one placed trader (one traders.map line) out; its trader file stays.', 'Mods that search the profile folder found nothing, so they ran as if their settings were gone (empty traders, default loadouts).',
  ],
  "a button or a box of Studio's own: it goes through Proposals, or no server file changes": [
    'Only if you no longer want the loot that was in this file on your server: take the line out, on the Loot files screen.', 'You can discard this proposal.', 'You can discard it.', 'You can undo it on the Categories tab.', 'Merge the two instead.', 'Choose where the guns of your mods spawn, one line for each ammunition.', 'Choose a trader file.',
    'is too close to 0 to be written plainly in the file: use 0, or a value from 0.000001 up.', 'Look at the new list, then make the folder.', 'If you have not copied its files, make the folder again.', 'If you have not copied it yet, make a new folder', 'Look at the file, then make the proposal again.',
    'These proposals now show as "Save not confirmed" because Studio did not record the save: that is expected, so make no new proposal for them; you can discard them.', 'Open Traders again to see who stands there now, and delete the zone there.', 'Put them right on the Sorting screen first, where that is possible.', 'Correct that on the Sorting screen, and Studio can look at each of them here.', 'Choose another name.',
    ', and undo what you typed in it,', 'Press "Save change" on the right, or put the old number back.', 'Make it again, or discard it.', 'Click one to rename it, merge it or move items out.', 'Click a subcategory to rename it, merge it or move items out of it, or add one of your own.', 'You can also leave this empty and move items later.',
    'Put a comma between words.', '… move… to …….', 'Undo: keep the different percentages of …', 'Copy from the game or iZurvive; any number of decimals.', 'Put … new price… in the boxes', 'Take out this zone and its … new trader…', 'Delete the lock … that Git left?', 'Put the files back from before …?',
  ],
  'he only looks, or presses a button again': ['Open History to see whether it was saved; do not make it again before you have looked.', 'Open History to see whether it was saved, and do not make it again until you have looked.', 'Open History and choose it: Studio checks its backup once more there.', 'Look at …, then restore again.', 'Close the program that uses it (an editor, antivirus, backup or sync tool), then restore again.…'],
  'the export folder: what he copies from it stood on the list, and no server file is made from it': ['Copy each file to the same place you took it from.', 'Delete on the server:', 'Make any folder your server does not have.', 'This file would be deleted from your server.', 'These files would be deleted from your server.', 'Choose Yes only if you did all of it while the server was stopped, with the files exactly as Studio made them.',
    'If you are not sure, or you changed a file in that folder, choose No: its files then stay on the list, so copying the new folder puts your server right either way.'],
  "a lock that Git left behind, named, after every program that uses Git is closed: it holds nothing of his": ['If the file is still there then, close Studio, delete only that file, and start Studio again.', 'If … still there then, close Studio, delete only …, and start Studio again.', 'If … still there then, close Studio, delete only …, and start Studio again'],
  'only capitals differ: to Windows it is the same file, with the same bytes': ['Rename … to the capitals Git has before you save a change there.', 'Rename the file back to the name Git has, then try again.', 'Give the file the capitals that Git has first.'],
  'only desktop.ini and Thumbs.db, which Windows makes by itself': ['Delete … there, then check again.', 'Windows made …: delete … there, then try again.'],
  'the first start: nothing is approved yet, and his server still has every file (when the page comes back for a folder he worked in, it says so above the steps)': [
    'If one of them belongs in another place, put it there, as on your server.', 'Move another map or a backup out of the Studio data folder.', 'Your server has a folder with the name of the map in mpmissions, such as empty.deerisle: copy that whole folder, not what is in it, and take away what lies straight in mpmissions now.',
    'Move only this file out of the Studio data folder, not the folder it lies in.', 'If all of it is a backup or another map, move the folder out of the Studio data folder.', 'If your server needs anything else in it, move only those files out.', 'Copy it from your server now: Export makes no folder without it.',
    'Remove it (it could make Git leave out or change your files), then try again.', 'Move it into server-copy, or move it away.', 'Copy your mission folder (for example empty.deerisle) there.', 'Delete it (Studio writes it again), then try again.', 'Then copy your server files in, by hand:', 'Only for a new folder, and never in one that you worked in before: then copy your server files in, by hand:',
    "Nothing was saved yet; copy the files in, then press I've copied them again.",
  ],
  'a file that Studio only reads and never writes': [
    'If not, run it again, and if that fails too, delete the file studio/item-facts.sqlite first, and no other: it is made again from the mods.', 'Copy item-facts.sqlite into the folder …, and open this page again.', "Put a copy of your map's file here: …", 'Best before you approve their tiers, put it here: …',
  ],
  'where the data folder is to be: only of a folder that cannot be one, and where he can have worked in it the sentence before says to leave it and ask': [
    'Choose another name, such as DayZ-Studio-Data.', '… choose an empty or new folder.', '… choose an empty or new folder, so Studio\'s history holds only your server files.', 'If not, choose an empty or new folder.', 'If it keeps happening, choose an empty or new folder.', 'Choose the folder again so Studio can finish it.', 'Make the data folder first.',
    '… choose a folder on an NTFS drive, such as D:\\DayZ-Studio-Data.', 'Use a folder on a drive of this PC, such as D:\\DayZ-Studio-Data (not a network path).', 'Choose a folder on the drive, not the whole drive, such as D:\\DayZ-Studio-Data.', "Choose a folder of your own: Studio never works in the live server's folders.",
    'Choose a folder outside it, such as D:\\DayZ-Studio-Data.', 'Choose a folder of its own, such as D:\\DayZ-Studio-Data.', '… choose a normal folder, such as D:\\DayZ-Studio-Data.', '… choose another name.', 'Choose a folder you can write to, such as D:\\DayZ-Studio-Data.',
  ],
  'an empty folder': ['Studio left nothing of its own in …: … can be deleted when empty.'],
  'an answer to a program that asks wrongly, which he sees only when Studio itself is broken': ['Give the name of the trader on that line.', 'Give the mark of that line as Studio gave it.', 'Give the traders.map lines to remove.', 'Give the trader on each of those lines.', 'Give the export folder that was copied, such as E-0001.'],
  'no words for the owner, or the AI key': ['Paste your Anthropic key first.', 'Press "Change" and paste your key again.', 'Give the folder that holds your mods, for example: npm run facts -- "D:\\DayZServer\\mods".', 'Give the folder that holds your mods.', 'Edit out of range: …-… (file is … bytes)', 'repair kit, repair, cleaning kit, sewing kit, sewing, sharpening stone, whetstone, epoxy, duct tape, tire repair, solder', 'DELETE FROM settings WHERE name = ?', 'DELETE FROM wanted WHERE about = ?', 'INSERT OR REPLACE INTO failed_runs (id, record, created_at) VALUES (?,?,?)', 'DELETE FROM failed_runs WHERE id = ?',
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
    "Put your server's own file in that folder.", 'Restore it from Git, then check again.', 'What to do: move or delete the file yourself (look at it first if you are not sure what it is).',
    // and those that the reviewer of pull request 113 made up
    'Overwrite it with the one from your server.', 'Get a fresh copy from the mod.', 'You can delete it.', 'Change that line by hand.', 'Use the older copy from your server.', 'It is best to delete it yourself.', 'Choose an empty or new folder.', 'Give the file that name again first.', 'Once you have moved or deleted that file, try the change again.', 'It can be deleted when empty.', 'Drop the file into server-copy.', 'If you do not need it, just get rid of it.', 'Pull the file from Git.', 'Make it the same as on your server.'])('%s', (s) => { expect(sentences('a.ts', `export const a = ${JSON.stringify(s)};`).some(tells)).toBe(true); });

  it('the safe ending names everything he must not do, and who to ask', () => { expect(SAFE).toBe('Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files.'); expect(backAgain('it')).toContain('also undoes everything that was saved after it'); });
  it('only what Windows itself makes may be deleted, and never the copy an editor made: that can be the last good one', () => {
    for (const f of ['desktop.ini', 'server-copy/mods/A/Desktop.ini', 'server-copy/Thumbs.db']) expect(windowsOwn(f), f).toBe(true);
    for (const f of ['types.xml.bak', 'types - Copy.xml', '~types.xml', 'server-copy/mods/desktop.ini/types.xml', 'my-desktop.ini', 'thumbs.db.xml', 'types.xml.orig']) expect(windowsOwn(f), f).toBe(false);
  });
});
