import json,sys
def norm(c):
    return {'name':c['name'],'parent':c['parent'],'props':c['props'],'fwd':sorted(c['fwd']),'kids':sorted((norm(k) for k in c['kids']),key=lambda k:(k['name'].lower(),json.dumps(k,sort_keys=True)))}
for f in sys.argv[1:]:
    a=norm(json.load(open(f'/tmp/realfiles/tools/{f}.json')));b=norm(json.load(open(f'/tmp/realfiles/tools/{f}.repo.json')))
    print(f,'IDENTICAL' if a==b else 'DIFFERENT')
