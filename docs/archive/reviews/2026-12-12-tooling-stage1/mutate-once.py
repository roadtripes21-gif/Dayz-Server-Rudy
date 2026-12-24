import sys
p,a,b=sys.argv[1:4]; s=open(p).read(); assert a in s,'NOTFOUND '+a[:40]; open(p,'w').write(s.replace(a,b,1))
