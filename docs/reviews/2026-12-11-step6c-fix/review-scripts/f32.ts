import { shortestFloat32 } from '../../../../packages/core/src/config';
let bad=0,longer=0;const b=new DataView(new ArrayBuffer(4));
for(let i=0;i<2_000_000;i++){b.setUint32(0,(Math.random()*2**32)>>>0);const x=b.getFloat32(0);if(!Number.isFinite(x))continue;const s=shortestFloat32(x);if(Math.fround(s)!==x)bad++;if(String(s).replace(/[-.e+]/g,'').length>9)longer++}
for(const x of [0.3,0.1,16777216,1e-7,3.4028234663852886e38,1.17549435e-38,-2.5,0.0001,123456.79])console.log(x,'->',shortestFloat32(Math.fround(x)));
console.log({bad,longer});
