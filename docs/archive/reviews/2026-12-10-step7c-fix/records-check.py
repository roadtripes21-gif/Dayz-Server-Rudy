# Scripted records check (routine step 26). Run from repo root on the build branch.
import re,subprocess
files={'design-register':'docs/design/design-register.md','requirements':'docs/records/requirements-register.md','plan':'docs/records/milestone-plan.md','continuity':'docs/records/continuity-file.md','fix-report':'docs/reports/2026-12-10-step7c-fix.md','7c-report':'docs/reports/2026-12-10-step7c-economy.md','parked':'docs/records/parked-items.md','findings':'docs/records/findings-log.md'}
txt={k:open(v).read() for k,v in files.items()}
ids=['DV-030','DV-031','DV-032','DV-033','DV-034','DV-035','R-039','M-12','M-13','M-14','M-15','M-16','F-001','F-002','F-003','F-004','F-007','P-01','A-01','L-01']
print('%-8s'%'id',' '.join('%-10s'%k[:10] for k in txt))
for i in ids: print('%-8s'%i,' '.join('%-10s'%('yes' if i in t else '-') for t in txt.values()))
print('\nStatus words per DV row in design register:')
for i in ['DV-030','DV-031','DV-032','DV-033','DV-034','DV-035']:
    for l in txt['design-register'].splitlines():
        if l.lstrip('| ').startswith(i): print(' ',l[:230])
print('\nLines saying approved/accepted near 7c or DV-03x in the other registers:')
for k in ['requirements','plan','continuity','fix-report']:
    for n,l in enumerate(txt[k].splitlines(),1):
        if re.search(r'DV-03[0-5]|7c|step 7c',l) and re.search(r'approved|accepted|Accepted|Approved',l): print(' ',k,n,l.strip()[:220])
print('\nScreenshots named in design register for s04-12..16 and whether file exists:')
import os
for n in re.findall(r's04-1[2-6][a-z0-9-]*\.png',txt['design-register']+txt['fix-report']): print(' ',n,os.path.exists('docs/reports/screenshots/'+n))
print('\nFindings log status of F-001..F-007:')
for l in txt['findings'].splitlines():
    if re.match(r'\| F-00[1-7] ',l): print(' ',l[:12],'...',l.split('|')[-2].strip()[:80])
