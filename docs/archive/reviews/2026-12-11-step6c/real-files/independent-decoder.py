# Independent PBO + raP decoder (written from the file layout, not from the repo code).
import struct, sys, json
def pbo(path):
    f=open(path,'rb'); data=f.read(); pos=0; ents=[]; props={}
    def cstr():
        nonlocal pos
        e=data.index(b'\0',pos); s=data[pos:e].decode('latin1'); pos=e+1; return s
    while True:
        n=cstr(); mt,osz,res,ts,sz=struct.unpack_from('<5I',data,pos); pos+=20
        if n=='' and mt==0x56657273 and not ents and not props:
            while True:
                k=cstr()
                if k=='': break
                props[k]=cstr()
            continue
        if n=='': break
        ents.append([n,mt,osz,ts,sz])
    off=pos; out=[]
    for n,mt,osz,ts,sz in ents:
        out.append((n,mt,osz,sz,off)); off+=sz
    return data,props,out
def cint(b,p):
    v=0;s=0
    while True:
        x=b[p];p+=1;v|=(x&0x7f)<<s;s+=7
        if not x&0x80: return v,p
def cstr(b,p):
    e=b.index(b'\0',p); return b[p:e].decode('latin1'),e+1
def arr(b,p):
    n,p=cint(b,p);o=[]
    for _ in range(n):
        t=b[p];p+=1
        if t==0: s,p=cstr(b,p);o.append(s)
        elif t==1: o.append(round(struct.unpack_from('<f',b,p)[0],6));p+=4
        elif t==2: o.append(struct.unpack_from('<i',b,p)[0]);p+=4
        elif t==3: a,p=arr(b,p);o.append(a)
        else: raise Exception('arr type %d'%t)
    return o,p
def cls(b,off,name):
    parent,p=cstr(b,off); n,p=cint(b,p); c={'name':name,'parent':parent,'props':{},'kids':[], 'fwd':[]}
    for _ in range(n):
        t=b[p];p+=1
        if t==0:
            nm,p=cstr(b,p); o=struct.unpack_from('<I',b,p)[0];p+=4; c['kids'].append(cls(b,o,nm))
        elif t==1:
            st=b[p];p+=1;nm,p=cstr(b,p)
            if st==0: v,p=cstr(b,p)
            elif st==1: v=round(struct.unpack_from('<f',b,p)[0],6);p+=4
            elif st==2: v=struct.unpack_from('<i',b,p)[0];p+=4
            else: raise Exception('val type %d'%st)
            c['props'][nm]=v
        elif t==2:
            nm,p=cstr(b,p);v,p=arr(b,p);c['props'][nm]=v
        elif t==3: nm,p=cstr(b,p);c['fwd'].append(nm)
        elif t==4: nm,p=cstr(b,p)
        elif t==5:
            fl=struct.unpack_from('<I',b,p)[0];p+=4;nm,p=cstr(b,p);v,p=arr(b,p);c['props'][nm]=('+=' if fl==1 else 'flag%d'%fl,v)
        else: raise Exception('entry type %d'%t)
    return c
def count(c): return sum(1+count(k) for k in c['kids'])+len(c['fwd'])
if __name__=='__main__':
    data,props,ents=pbo(sys.argv[1])
    print('header props',props,'entries',len(ents))
    for e in ents[:8]: print(e)
    cfg=[e for e in ents if e[0].lower()=='config.bin']
    print('method set',{e[1] for e in ents})
    if cfg:
        n,mt,osz,sz,off=cfg[0]; b=data[off:off+sz]
        print('raP',b[:4],struct.unpack_from('<III',b,4))
        root=cls(b,16,'')
        json.dump(root,open(sys.argv[2],'w'),indent=1,sort_keys=True); print('classes',count(root))
