// What counts as advice to do something to a file, for advice-words.test.ts (every text in Studio) and for obey-advice.test.ts in the service (what he reads after an accident).
// It knows the usual ways to say such a thing, not every one. A new sentence is still read by whoever reviews it.
const OFTEN = '(?:first |only |just |please |now |then |also |instead |simply )*';
/** To do this to anything is worth a look. */
const DO = 'put|copy|move|delete|remove|restore|rename|replace|overwrite|take|save|commit|unstage|stage|go back|going back|undo|roll back|edit|correct|repair|fix|bring|write|unpack|unzip|download|reinstall|install|revert|swap|discard|clone|drag|paste|empty|erase|throw|drop|pull|merge|reset|copying|moving|deleting|putting|replacing|restoring';
/** To do this to a file, a line or a copy. */
const DO_TO = 'change|use|get|give|make|set|add|update|choose|keep|fetch|start with|swap|clear|turn|let';
const THING = '(?=.*\\b(?:files?|folders?|lines?|copy|copies|versions?|Git|xml|json)\\b)';
const LEAD = '(?:^|[:;,(…]\\s?|\\bthen |\\band |\\b(?:you|he) (?:can|may|could|should|must|have to|need to|will have to) |\\b(?:best|better|safest|easiest|enough|try|remember|want|need) to |\\bby )';
const TELLS = [new RegExp(`${LEAD}${OFTEN}(?:${DO})\\b`, 'i'), new RegExp(`^(?!.*Studio).*\\bor (?:${DO})\\b`, 'i'), new RegExp(`^${THING}(?:.*(?:[:;,(…]\\s?|\\bthen |\\band (?!Studio)|\\byou (?:can|may|could|should|must|have to|need to) ))?${OFTEN}(?:${DO_TO})\\b(?! up\\b)`, 'i'),
  /\b(?:can|may|must|should|has to|have to|needs? to) be (?:deleted|moved|removed|replaced|renamed|copied|put back|restored|overwritten|taken out|changed by)/i, /\byou (?:have|had) (?:moved|deleted|replaced|copied|restored|renamed)/i, /\b(?:older|old|fresh|new|earlier|another|your own) (?:copy|version) (?:from|of)\b/i, /\bfrom your server\b/i,
  /\bget rid of\b|\bthe same as (?:on|in) your\b|another name|\brename (?!it, merge)|server's own|out of (?:your|the) (?:working copy|Studio)|(?:save|commit|put|stage) .{0,20}\bin Git\b|\bunstage|replace it with|History (?:brings?|gets?|puts?|gives?)|(?:back|open|through|from|with) (?:in )?History/i];
/** Whether a sentence tells the owner to do something to a file or in Git. A label of a few words without a full stop is a button or a heading, and "Ask …" sends him to somebody who can look first. */
export const tells = (s: string): boolean => TELLS.some((r) => r.test(s)) && (/[.!:]$/.test(s) || s.split(' ').length > 6) && !/^Ask …, (?:to|before|how) /.test(s);
