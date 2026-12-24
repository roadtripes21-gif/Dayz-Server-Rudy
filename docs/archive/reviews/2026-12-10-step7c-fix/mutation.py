# Mutation run for the 7c follow-up review. Usage: python3 mutation.py  (from repo root). Each break is applied, vitest run, then restored.
import subprocess,re,sys
E='packages/ui/src/economy/EconomyScreen.tsx'; I='packages/ui/src/economy/ItemRow.tsx'; A='packages/ui/src/App.tsx'
M=[
 ('M1 untouched box checked like a typed one (F-004)',I,"const n = nominalChanged ? parseWhole(e.nominal) : r.nominal;","const n = parseWhole(e.nominal);"),
 ('M2 edit removed even if text changed (F-002)',I,"now.nominal === then.nominal && now.min === then.min","true"),
 ('M3 undo of a refused Back goes the wrong way (F-003)',A,"window.history.go(how === 'forward' ? -1 : 1);","window.history.go(how === 'forward' ? 1 : -1);"),
 ('M4 running send not counted as unsent work (F-001)',E,"const hasEdits = dirty.length > 0 || busy;","const hasEdits = dirty.length > 0;"),
 ('M5 send made for the current file, not the one it started for (F-001)',E,"file: sendFile, name: r.name","file: fileRef.current, name: r.name"),
 ('M6 previews not cleared on file change (F-007)',E,"latest.current = {}; // a price","/* */ // a price"),
 ('M7 double-undo guard removed (F-003)',A,"if (undoing.current) return;",""),
 ('M8 typing allowed during send (F-002)',E,"if (busyRef.current) return; // nothing can be typed while a send runs",""),
 ('M9 file select not disabled during send (F-001)',E,"<select value={file} disabled={busy} ","<select value={file} "),
 ('M10 busy dialog text never used (F-001 words)',E,"        busy ? (\n          <ModalDialog title=\"A send is still running\" confirmLabel=\"Leave anyway\"","        false ? (\n          <ModalDialog title=\"A send is still running\" confirmLabel=\"Leave anyway\""),
 ('M11 send ends before the proposals list refreshed (F-001)',E,"try { if (fileRef.current === sendFile) await loadOpen(sendFile); }","try { if (fileRef.current === sendFile) void loadOpen(sendFile); }"),
 ('M12 over-999 note removed (F-004 label)',I,"r.editable && (r.nominal! > COUNT_MAX || r.min! > COUNT_MAX) ?","false ?"),
 ('M13 preview answer file check off, still the text check (F-007)',E,"if (fileRef.current !== reqFile || latest.current[r.name] !== text) return; // the file","if (latest.current[r.name] !== text) return; // the file"),
 ('M14 Back/Forward numbering: landed entry not stored (F-003)',A,"else idx.current = landed;","else idx.current = idx.current;"),
 ('M15 inputs not disabled while locked (F-001)',I,"disabled={!r.editable || locked} value={e?.nominal","disabled={!r.editable} value={e?.nominal"),
]
for lab,f,a,b in M:
    s=open(f).read()
    if a not in s: print('MUT',lab,'PATTERN NOT FOUND'); continue
    open(f,'w').write(s.replace(a,b,1))
    try:
        o=subprocess.run(['npx','vitest','run'],capture_output=True,text=True).stdout
    finally:
        open(f,'w').write(s)
    t=re.search(r'Tests\s+(.*)',o); print('MUT',lab,'=>',t.group(1) if t else 'no summary'); sys.stdout.flush()
