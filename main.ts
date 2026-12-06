import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const faces = 'URFDLB';
const normal = [[0,1,0], [1,0,0], [0,0,1], [0,-1,0], [-1,0,0], [0,0,-1]];
const east = [1,5,1,1,2,4];
const south = [2,3,3,5,3,3];
const solved = Array.from({length:54}, (_, i) => Math.floor(i / 9));
const dot = (a: number[], b: number[]) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const square = solved.map((f, i) => normal[f].map((v, a) =>
  v + (i%3-1)*normal[east[f]][a] + (Math.floor(i%9/3)-1)*normal[south[f]][a]));
const faceOf = (v: number[]) => normal.findIndex(n => dot(v,n) === 1);
const indexOf = (v: number[], f: number) =>
  9*f + 3*(1+dot(v,normal[south[f]])) + 1+dot(v,normal[east[f]]);

// Ordered sticker slots, with cyclic handedness for corners. The four middle
// edges follow the eight edges that touch the U/D layers.
const cornerSlots = [[8,9,20],[6,18,38],[0,36,47],[2,45,11],
                     [29,26,15],[27,44,24],[33,53,42],[35,17,51]];
const edgeSlots = [[5,10],[7,19],[3,37],[1,46],[32,16],[28,25],
                   [30,43],[34,52],[23,12],[21,41],[50,39],[48,14]];

function pieceDecoder(slots: number[][]) {
  const codes = new Int16Array(216).fill(-1);
  const colors = slots.map(slot => slot.map(i => solved[i]));
  function code(values: number[]) {
    return values.reduce((key, color) => key*6+color, 0);
  }
  for (let piece=0; piece<slots.length; piece++) {
    for (let turn=0; turn<slots[piece].length; turn++) {
      const rotated = colors[piece].map((_, i, a) => a[(i+a.length-turn)%a.length]);
      codes[code(rotated)] = piece*slots[piece].length+turn;
    }
  }
  return (stickers: number[]) => Uint8Array.from(slots, slot => {
    const packed = codes[code(slot.map(i => stickers[i]))];
    if (packed < 0) throw new Error('Invalid cubie');
    return packed;
  });
}
const decodeCorners = pieceDecoder(cornerSlots);
const decodeEdges = pieceDecoder(edgeSlots);
type Cube = { c: Uint8Array; e: Uint8Array };
const decode = (stickers: number[]): Cube => ({c:decodeCorners(stickers),e:decodeEdges(stickers)});

function rotate(v: number[], face: number) {
  const axis = normal[face];
  return v.map((_, a) => axis[a]*dot(v,axis) +
    v[(a+1)%3]*axis[(a+2)%3] - v[(a+2)%3]*axis[(a+1)%3]);
}
const turns: Cube[] = [];
for (let face=0; face<6; face++) {
  const routing = square.map((v, i) => dot(v,normal[face]) === 1
    ? indexOf(rotate(v,face),faceOf(rotate(normal[solved[i]],face))) : i);
  let stickers = solved;
  for (let power=0; power<3; power++) {
    const next = new Array<number>(54);
    routing.forEach((destination, i) => {next[destination]=stickers[i];});
    turns.push(decode(next));
    stickers=next;
  }
}

const flatMoves = turns.map((_, m) => m);
const faceOfMove = flatMoves.map(m => Math.floor(m/3));
const phase2Moves = flatMoves.filter(m => faceOfMove[m]%3 === 0 || m%3 === 1);
const reverseMove = (m: number) => m+2-2*(m%3);

function prepend(turn: Cube, cube: Cube, result: Cube) {
  function product(left: Uint8Array, right: Uint8Array, out: Uint8Array, radix: number) {
    for (let i=0; i<right.length; i++) {
      const value=right[i], old=left[Math.floor(value/radix)];
      out[i]=old-old%radix+(old%radix+value%radix)%radix;
    }
  }
  product(turn.c,cube.c,result.c,3);
  product(turn.e,cube.e,result.e,2);
}

function inverse(cube: Cube): Cube {
  function reverse(pieces: Uint8Array, radix: number) {
    const result = new Uint8Array(pieces.length);
    pieces.forEach((p,i) => {result[Math.floor(p/radix)] = i*radix+(radix-p%radix)%radix;});
    return result;
  }
  return {c:reverse(cube.c,3),e:reverse(cube.e,2)};
}

// Signed axis permutations include reflections. A reflection reverses the
// handedness of each face turn, so the mapped answer also swaps quarter turns.
const frames = [[0,1,2],[2,1,0],[1,2,0],[0,2,1],[2,0,1],[1,0,2]].flatMap(axes =>
  Array.from({length:8}, (_, signs) => {
    const transform = (v: number[]) => axes.map((a,i) => signs&(1<<i) ? -v[a] : v[a]);
    const odd = Number(axes[0]>axes[1])+Number(axes[0]>axes[2])+Number(axes[1]>axes[2]);
    const reflected = (odd+Number(!!(signs&1))+Number(!!(signs&2))+Number(!!(signs&4)))%2;
    const colors = normal.map(v => faceOf(transform(v)));
    return {
      axis: axes[1],
      colors,
      squares: square.map((v,i) => indexOf(transform(v),colors[solved[i]])),
      moves: flatMoves.map(m => 3*colors.indexOf(faceOfMove[m])+(reflected ? 2-m%3 : m%3)),
    };
  }));

const bits = new Uint8Array(4096);
for (let i=1; i<4096; i++) bits[i]=1+bits[i&(i-1)];
const masks = [3840];
for (let i=0; i<3840; i++) if (bits[i]===4) masks.push(i);
const maskRank = new Uint16Array(4096);
masks.forEach((m,i) => {maskRank[m]=i;});

function orientation(pieces: Uint8Array, base: number) {
  let code=0;
  for (let i=pieces.length-2; i>=0; i--) code=code*base+pieces[i]%base;
  return code;
}
function orientationTransitions(kind: 'c'|'e', base: number, size: number) {
  const count=base**(size-1);
  const table=new Uint16Array(count*18);
  const digits=new Uint8Array(size);
  for (let rank=0; rank<count; rank++) {
    let code=rank, sum=0;
    for (let i=0; i<size-1; i++) {
      digits[i]=code%base;
      sum+=digits[i];
      code=Math.floor(code/base);
    }
    digits[size-1]=(base-sum%base)%base;
    for (let m=0; m<18; m++) {
      const route=turns[m][kind];
      let next=0;
      for (let i=size-2; i>=0; i--) next=next*base+(digits[Math.floor(route[i]/base)]+route[i])%base;
      table[rank*18+m]=next;
    }
  }
  return table;
}
const twist=orientationTransitions('c',3,8);
const flip=orientationTransitions('e',2,12);
const slice=new Uint16Array(495*18);
for (let i=0; i<495; i++) {
  for (let m=0; m<18; m++) {
    let mask=0;
    for (let j=0; j<12; j++) mask|=((masks[i]>>(turns[m].e[j]>>1))&1)<<j;
    slice[18*i+m]=maskRank[mask];
  }
}

const factorial=[1,1,2,6,24,120,720,5040,40320];
function permutation(values: Uint8Array, size: number, start=0) {
  let rank=0, pool=(1<<size)-1;
  for (let i=0; i<size-1; i++) {
    const bit=1<<(values[start+i]-start);
    rank=rank*(size-i)+bits[pool&(bit-1)];
    pool^=bit;
  }
  return rank;
}
function permutationTransitions(kind: 'c'|'e', start: number, size: number) {
  const code=new Uint8Array(start+size);
  const next=code.slice();
  const table=new Uint16Array(factorial[size]*10);
  for (let rank=0; rank<factorial[size]; rank++) {
    let pool=(1<<size)-1, value=rank;
    for (let j=0; j<size; j++) {
      const place=factorial[size-1-j];
      let options=pool;
      for (let k=Math.floor(value/place); k>0; k--) options&=options-1;
      const bit=options&-options;
      code[start+j]=start+bits[bit-1];
      pool^=bit;
      value%=place;
    }
    phase2Moves.forEach((m,i) => {
      const route=turns[m][kind];
      const radix=kind==='c' ? 3 : 2;
      for (let j=start; j<start+size; j++) next[j]=code[Math.floor(route[j]/radix)];
      table[rank*10+i]=permutation(next,size,start);
    });
  }
  return table;
}
const corners=permutationTransitions('c',0,8);
const outer=permutationTransitions('e',0,8);
const middle=permutationTransitions('e',8,4);

const pairQueue=new Uint32Array(2187*2048);
function pairDistances(a: Uint16Array, b: Uint16Array, degree: number) {
  const width=b.length/degree;
  const dist=new Uint8Array(a.length/degree*width).fill(255);
  const queue=pairQueue;
  dist[0]=0;
  let end=1;
  for (let i=0; i<end; i++) {
    const key=queue[i];
    const row=Math.floor(key/width);
    const x=row*degree, y=(key-row*width)*degree;
    const nextDepth=dist[key]+1;
    for (let m=0; m<degree; m++) {
      const child=a[x+m]*width+b[y+m];
      if (dist[child]!==255) continue;
      dist[child]=nextDepth;
      queue[end++]=child;
    }
  }
  return dist;
}
const twistSlice=pairDistances(twist,slice,18);
const flipSlice=pairDistances(flip,slice,18);
const twistFlip=pairDistances(twist,flip,18);
const cornerMiddle=pairDistances(corners,middle,10);
const outerMiddle=pairDistances(outer,middle,10);

function mix(key: number) {
  const scattered=Math.imul(key^(key>>>16),0x7feb352d);
  return scattered^(scattered>>>15);
}

// Exact distances in H near identity. Keys encode all three permutations
// and may exceed 32 bits, so keep them as integer-valued doubles.
function subgroupNeighborhood(radius: number) {
  const capacity=1<<21;
  const keys=new Float64Array(capacity);
  const depths=new Uint8Array(capacity);
  const queue=new Float64Array(1<<19);
  function bucket(key: number) {
    let slot=mix((key>>>0)^Math.imul(Math.floor(key/4294967296),0x9e3779b1))&(capacity-1);
    while (keys[slot] && keys[slot]!==key) slot=(slot+1)&(capacity-1);
    return slot;
  }
  keys[bucket(1)]=1;
  let head=0, tail=1, count=1;
  for (let depth=1; depth<=radius; depth++) {
    const limit=tail;
    for (; head<limit; head++) {
      const key=queue[head];
      const pair=Math.floor(key/24);
      const corner=Math.floor(pair/40320)*10, edge=pair%40320*10, slice=key%24*10;
      for (let m=0; m<10; m++) {
        const child=(corners[corner+m]*40320+outer[edge+m])*24+middle[slice+m]+1;
        const slot=bucket(child);
        if (keys[slot]) continue;
        if (++count>=capacity) throw new Error('Subgroup hash capacity exceeded');
        keys[slot]=child;
        depths[slot]=depth;
        if (depth<radius) {
          if (tail===queue.length) throw new Error('Subgroup BFS queue full');
          queue[tail++]=child-1;
        }
      }
    }
  }
  return (key: number) => {
    const slot=bucket(key+1);
    return keys[slot] ? depths[slot] : radius+1;
  };
}

// A flip/slice pair is conjugated into its smallest representative. The
// stabilizer of that representative then minimizes twist. Reflections
// negate corner twists, and swapping the two horizontal axes changes the
// edge flip convention exactly when slot and piece belong to different layers.
function phaseOneNeighborhood(radius: number) {
  const symmetries=frames.slice(0,16);
  const inverses=symmetries.map(frame => symmetries.findIndex(other =>
    other.colors.every((color,i) => frame.colors[color]===i)));
  const pairs=2048*495;
  const twistMaps=new Uint16Array(16*2187);
  const flipMaps=new Uint16Array(16*2048);
  const sliceMaps=new Uint16Array(16*495);
  const flipCorrection=new Uint16Array(16*495);
  for (let g=0; g<16; g++) {
    const frame=symmetries[g];
    const cDest=cornerSlots.map(slot => cornerSlots.findIndex(dest => dest.includes(frame.squares[slot[0]])));
    const eDest=edgeSlots.map(slot => edgeSlots.findIndex(dest => dest.includes(frame.squares[slot[0]])));
    const swapsHorizontal=frame.colors[2]%3===1;
    const reflection=frame.moves[0]%3===2;
    const powers=Array.from({length:8}, (_,i) => i===7 ? 0 : 3**i);
    for (let t=0; t<2187; t++) {
      let code=t, transformed=0, total=0;
      for (let j=0; j<8; j++) {
        const value=j===7 ? (3-total%3)%3 : code%3;
        code=Math.floor(code/3);
        total+=value;
        transformed+=powers[cDest[j]]*(reflection ? (3-value)%3 : value);
      }
      twistMaps[g*2187+t]=transformed;
    }
    for (let f=0; f<2048; f++) {
      const full=f|(bits[f]%2<<11);
      let transformed=0;
      for (let j=0; j<12; j++) transformed|=((full>>j)&1)<<eDest[j];
      flipMaps[g*2048+f]=transformed&2047;
    }
    for (let s=0; s<495; s++) {
      let transformed=0;
      for (let j=0; j<12; j++) transformed|=((masks[s]>>j)&1)<<eDest[j];
      sliceMaps[g*495+s]=maskRank[transformed];
      flipCorrection[g*495+s]=swapsHorizontal ? (transformed^3840)&2047 : 0;
    }
  }
  const pairMap=new Uint32Array(pairs);
  const representatives: number[]=[];
  const orbitByMask=new Map<number,Uint16Array>();
  const stabilizers: Uint16Array[]=[];
  for (let p=0; p<pairs; p++) {
    if (pairMap[p]) continue;
    const f=Math.floor(p/495), s=p%495;
    let stabilizer=0;
    const ordinal=representatives.length;
    representatives.push(p);
    for (let g=15; g>=0; g--) {
      const gs=g*495+s;
      const q=(flipMaps[g*2048+f]^flipCorrection[gs])*495+sliceMaps[gs];
      if (p===q) stabilizer|=1<<g;
      pairMap[q]=((ordinal+1)<<4)|inverses[g];
    }
    let orbit=orbitByMask.get(stabilizer);
    if (!orbit) {
      orbit=Uint16Array.from({length:2187}, (_,t) => {
        let minimum=t;
        for (let g=1; g<16; g++) if (stabilizer&(1<<g)) minimum=Math.min(minimum,twistMaps[g*2187+t]);
        return minimum;
      });
      orbitByMask.set(stabilizer,orbit);
    }
    stabilizers.push(orbit);
  }
  for (let p=0; p<pairs; p++) pairMap[p]-=16;
  const routes=new Uint32Array(representatives.length*18);
  representatives.forEach((p,i) => {
    const f=Math.floor(p/495), s=p%495;
    for (let m=0; m<18; m++) routes[i*18+m]=pairMap[flip[f*18+m]*495+slice[s*18+m]];
  });

  const distance=new Uint8Array(representatives.length*2187);
  const queue=new Uint32Array(1<<24);
  let head=0, tail=1;
  distance[0]=1;
  for (let depth=1; depth<=radius; depth++) {
    const stop=tail;
    for (; head<stop; head++) {
      const key=queue[head];
      const ordinal=Math.floor(key/2187), t=key-ordinal*2187;
      const base=ordinal*18, local=t*18;
      for (let m=0; m<18; m++) {
        const dest=routes[base+m];
        const nextPair=dest>>>4;
        const rotated=twistMaps[(dest&15)*2187+twist[local+m]];
        const child=nextPair*2187+stabilizers[nextPair][rotated];
        if (distance[child]) continue;
        distance[child]=depth+1;
        if (depth<radius) {
          if (tail===queue.length) throw new Error('Phase-one symmetry queue full');
          queue[tail++]=child;
        }
      }
    }
  }
  return (t: number,f: number,s: number) => {
    const dest=pairMap[f*495+s];
    const ordinal=dest>>>4;
    const rotated=twistMaps[(dest&15)*2187+t];
    return (distance[ordinal*2187+stabilizers[ordinal][rotated]]||radius+2)-1;
  };
}
const phase1Radius=9;
const phase2Radius=7;
const nearH=phaseOneNeighborhood(phase1Radius);
const nearHome=subgroupNeighborhood(phase2Radius);
const h1 = (t: number, f: number, s: number) =>
  Math.max(twistSlice[t*495+s],flipSlice[f*495+s],twistFlip[t*2048+f]);
const h2 = (c: number, e: number, m: number) =>
  Math.max(cornerMiddle[c*24+m],outerMiddle[e*24+m]);

function coordinates(cube: Cube) {
  let mask=0;
  for (let i=0; i<12; i++) if (cube.e[i]>=16) mask|=1<<i;
  return [orientation(cube.c,3),orientation(cube.e,2),maskRank[mask]];
}

// Cache only proved absence of a phase-one completion. The same orientation
// coordinates can have different permutations and therefore different suffixes.
const cacheSize=1<<18;
const deadKeys=new Uint32Array(cacheSize);
const deadTags=new Uint32Array(cacheSize);
let cacheEpoch=0;

const moveOrders=frames.map((_,index) => {
  const options1=Array.from({length:7}, (_,last) => flatMoves.filter(m => {
    const face=faceOfMove[m];
    return face!==last && !(face===(last+3)%6 && last<6 && (index&1 ? face>last : face<last));
  }));
  return {
    options1:options1.map(allowed => Uint8Array.from(allowed)),
    options2:options1.map(allowed => Uint8Array.from(allowed.filter(m => phase2Moves.includes(m)),
      m => phase2Moves.indexOf(m))),
    endings:options1.map(allowed => Uint8Array.from(allowed.filter(m => m%3!==1 && faceOfMove[m]%3!==0))),
  };
});
function solve(stickers: number[], incumbent?: number[], extraBudget=0) {
  const working=[{c:new Uint8Array(8),e:new Uint8Array(12)},
    {c:new Uint8Array(8),e:new Uint8Array(12)}];
  function materialize(candidate: {cube: Cube; extra: number[]}) {
    let state=candidate.cube;
    let buffer=0;
    for (let i=candidate.extra.length-1; i>=0; i--) {
      prepend(turns[candidate.extra[i]],state,working[buffer]);
      state=working[buffer];
      buffer^=1;
    }
    return state;
  }
  const roots=frames.flatMap((frame,index) => {
    const colors=new Array<number>(54);
    frame.squares.forEach((j,i) => {colors[j]=frame.colors[stickers[i]];});
    const direct=decode(colors);
    return [direct,inverse(direct)].map((cube,backward) => {
      const [t,f,s]=coordinates(cube);
      return {cube,t,f,s,lower:Math.max(h1(t,f,s),nearH(t,f,s)),
        backward,frame,index,extra:[] as number[],group:2*frame.axis+backward};
    });
  }).sort((a,b) => a.lower-b.lower);
  const prefix=new Uint8Array(32);
  const suffix=new Uint8Array(32);
  const previous=new Uint8Array(32);
  const alternateCorners=new Uint8Array(8), alternateEdges=new Uint8Array(12);
  const cp=Array.from({length:33}, () => new Uint8Array(8));
  const ep=Array.from({length:33}, () => new Uint8Array(12));
  const cornerRoutes=turns.map(m => m.c.map(v => Math.floor(v/3)));
  const edgeRoutes=turns.map(m => m.e.map(v => v>>1));
  let root=roots[0], matches=0, visits=0, cap=0, target=30;
  let best=incumbent;
  if (best) target=best.length-1;
  let probing=false;
  let estimate=Infinity;
  let first=true;
  let options1: Uint8Array[], options2: Uint8Array[];
  let endings: Uint8Array[];

  function suffixSearch(c: number,e: number,s: number,left: number,last: number,index: number): boolean {
    ++visits;
    if (h2(c,e,s)>left || visits>=cap) return false;
    if ((c|e|s)===0) return true;
    if (left<=phase2Radius && nearHome((c*40320+e)*24+s)>left) return false;
    const options=options2[last];
    for (let i=0; i<options.length; i++) {
      const j=options[i], m=phase2Moves[j];
      suffix[index]=m;
      if (suffixSearch(corners[10*c+j],outer[10*e+j],middle[10*s+j],left-1,faceOfMove[m],index+1)) return true;
      if (visits>=cap) break;
    }
    return false;
  }

  function finish(depth: number,last: number) {
    let j=0;
    while (j<matches && j<depth && previous[j]===prefix[j]) j++;
    for (; j<depth; j++) {
      const m=prefix[j];
      previous[j]=m;
      const cr=cornerRoutes[m], er=edgeRoutes[m];
      for (let i=0; i<8; i++) cp[j+1][i]=cp[j][cr[i]];
      for (let i=0; i<12; i++) ep[j+1][i]=ep[j][er[i]];
    }
    matches=depth;
    const pc=cp[depth], pe=ep[depth];
    const c=permutation(pc,8), e=permutation(pe,8), s=permutation(pe,4,8);
    finishCoordinates(c,e,s,root.extra,depth,last);
    if (root.extra.length) {
      const m=root.extra[0];
      const half=turns[m-m%3+1];
      for (let i=0; i<8; i++) alternateCorners[i]=Math.floor(half.c[pc[i]]/3);
      for (let i=0; i<12; i++) alternateEdges[i]=half.e[pe[i]]>>1;
      finishCoordinates(permutation(alternateCorners,8),permutation(alternateEdges,8),
        permutation(alternateEdges,4,8),[reverseMove(m),...root.extra.slice(1)],depth,last);
    }
  }

  function finishCoordinates(c: number,e: number,s: number,extra: number[],depth: number,last: number) {
    let minimum=h2(c,e,s);
    if (minimum<=phase2Radius) minimum=nearHome((c*40320+e)*24+s);
    if (probing) {
      estimate=Math.min(estimate,extra.length+depth+minimum);
      return;
    }
    for (let n=minimum; n+depth<=target && visits<cap; n++) {
      if (!suffixSearch(c,e,s,n,last,0)) continue;
      const result=[...prefix.subarray(0,depth),...suffix.subarray(0,n),...extra];
      const directed=root.backward ? result.reverse().map(reverseMove) : result;
      best=directed.map(m => root.frame.moves[m]);
      target=best.length-1-extra.length;
      return;
    }
  }

  // Return true when a subgroup leaf exists, even if its permutation cannot
  // be solved under the current limit. An interrupted search cannot prove
  // anything about reachability.
  function prefixSearch(t: number,f: number,s: number,left: number,last: number,index: number): boolean {
    ++visits;
    if (visits>=cap || index+left>target) return true;
    if (twistSlice[t*495+s]>left || flipSlice[f*495+s]>left || twistFlip[t*2048+f]>left) return false;
    if (left===0) {
      finish(index,last);
      return true;
    }
    const key=(t*2048+f)*495+s+1;
    if (left<=phase1Radius && nearH(t,f,s)>left) return false;
    const tag=left*7+last;
    const stamp=cacheEpoch+tag;
    const slot=(mix(key)^Math.imul(tag,0x9e3779b1))&(cacheSize-1);
    if (deadKeys[slot]===key && deadTags[slot]===stamp) return false;
    let reached=false;
    const options=left===1 ? endings[last] : options1[last];
    const a=t*18, b=f*18, c=s*18;
    for (let i=0; i<options.length; i++) {
      const m=options[i];
      prefix[index]=m;
      const childT=twist[a+m], childF=flip[b+m], childS=slice[c+m];
      if (left===1) {
        if (++visits<cap && (childT|childF|childS)===0) {
          finish(index+1,faceOfMove[m]);
          reached=true;
        }
      } else if (prefixSearch(childT,childF,childS,left-1,faceOfMove[m],index+1)) reached=true;
      if (visits>=cap || (first && best) || index+left>target) return true;
    }
    if (!reached) {
      deadKeys[slot]=key;
      deadTags[slot]=stamp;
    }
    return reached;
  }

  function run(candidate: typeof root, depth: number, allowance: number) {
    root=candidate;
    ({options1,options2,endings}=moveOrders[root.index]);
    cacheEpoch+=256;
    matches=0;
    const cube=materialize(root);
    cube.c.forEach((v,i) => {cp[0][i]=Math.floor(v/3);});
    cube.e.forEach((v,i) => {ep[0][i]=v>>1;});
    cap=visits+allowance;
    const previousTarget=target;
    target-=root.extra.length;
    prefixSearch(root.t,root.f,root.s,depth,6,0);
    target=Math.min(previousTarget,target+root.extra.length);
    return visits<cap;
  }

  const groups=Array.from({length:6}, (_,g) => roots.filter(r => r.group===g))
    .sort((a,b) => a[0].lower-b[0].lower);
  // Build a beam of left-multiplied cubes. A short projected distance
  // identifies pre-move sequences that can be joined to a small H suffix.
  function terminalShift(m: number) {
    return m%3!==1 && faceOfMove[m]%3!==0;
  }
  function shiftedRoots(maxLength: number, rankEndpoints=false, width=900) {
    let frontier=groups.map(group => group[0]);
    const result: typeof roots=[];
    const scratch={c:new Uint8Array(8),e:new Uint8Array(12)};
    const seedTails=rankEndpoints && incumbent && incumbent.length>=19
      ? frontier.map(candidate => {
        const local=incumbent.map(m => candidate.frame.moves.indexOf(m));
        return {candidate,local:candidate.backward ? local.reverse().map(reverseMove) : local};
      })
      : [];
    for (let length=1; length<=maxLength; length++) {
      const next: (typeof root & {estimate: number})[]=[];
      for (const {candidate,local} of seedTails) {
        const extra=local.slice(-length);
        const [t,f,s]=coordinates(materialize({...candidate,extra}));
        const lower=Math.max(h1(t,f,s),nearH(t,f,s));
        const seed={...candidate,t,f,s,lower,extra,estimate:lower+length+10};
        if (!terminalShift(extra[0]) || lower+length>15) {
          // A subgroup turn can still lead to a useful longer shifted root.
          if (length<maxLength) next.push(seed);
          continue;
        }
        estimate=Infinity;
        run(seed,lower,180);
        seed.estimate=Number.isFinite(estimate) ? estimate : seed.estimate;
        result.unshift(seed);
        if (length<maxLength) next.push(seed);
      }
      for (const parent of frontier) {
        const state=materialize(parent);
        const last=parent.extra[0] ?? -1;
        for (const m of flatMoves) {
          const face=faceOfMove[m], lastFace=faceOfMove[last];
          if (face===lastFace || face===lastFace+3) continue;
          const terminal=length===maxLength;
          if (terminal && (m%3!==0 || face%3===0)) continue;
          prepend(turns[m],state,scratch);
          const [t,f,s]=coordinates(scratch);
          const lower=Math.max(h1(t,f,s),nearH(t,f,s));
          const eligible=m%3===0 && face%3!==0 && lower+length<=15;
          if (terminal && !eligible) continue;
          const extra=[m,...parent.extra];
          const candidate={...parent,t,f,s,lower,extra,estimate:lower+length+10};
          if (rankEndpoints && !terminal && visits<extraBudget/4 && lower+length<=15) {
            estimate=Infinity;
            run(candidate,lower,72);
            candidate.estimate=Number.isFinite(estimate) ? estimate : candidate.estimate+1;
          }
          if (eligible) result.push(candidate);
          if (!terminal) next.push(candidate);
        }
      }
      next.sort((a,b) => rankEndpoints
        ? a.estimate-b.estimate || a.lower-b.lower
        : a.lower-b.lower);
      frontier=next.slice(0,width);
    }
    return result.sort((a,b) => a.lower+a.extra.length-b.lower-b.extra.length);
  }

  if (incumbent) {
    first=false;
    probing=true;
    const shifted=shiftedRoots(4,true);
    const jobs: {candidate: typeof root; depth: number; priority: number}[]=[];
    const probeLimit=Math.floor(extraBudget/2);
    const candidates=[...groups.map(group => group[0]),...shifted];
    for (let combined=9; combined<=14 && visits<probeLimit; combined++) {
      for (const candidate of candidates) {
        const depth=combined-candidate.extra.length;
        if (depth<candidate.lower || visits>=probeLimit) continue;
        estimate=Infinity;
        run(candidate,depth,180);
        jobs.push({candidate,depth,priority:Number.isFinite(estimate) ? estimate : combined+11});
      }
    }
    probing=false;
    jobs.sort((a,b) => a.priority-b.priority ||
      a.depth+a.candidate.extra.length-b.depth-b.candidate.extra.length);
    for (const {candidate,depth,priority} of jobs) {
      if (visits>=extraBudget) break;
      if (depth+candidate.extra.length>target) continue;
      run(candidate,depth,Math.min(priority<=target+2 ? 8000 : 1900,extraBudget-visits));
    }
    return best!;
  }

  for (let d=roots[0].lower; d<=12 && !best; d++) {
    for (const group of groups) {
      if (group[0].lower<=d) run(group[0],d,100_000);
      if (best) break;
    }
  }
  first=false;
  const budget=30_000_000;
  const ordinaryBudget=4_500_000;
  for (const candidate of roots) {
    if (candidate.lower<=target) run(candidate,candidate.lower,900);
  }

  for (let d=roots[0].lower; d<=15 && d<=target && visits<ordinaryBudget; d++) {
    for (const group of groups) {
      if (group[0].lower>d || visits>=ordinaryBudget || d>target) continue;
      const allowance=d<=10 ? 450_000 : 1_800_000;
      run(group[0],d,Math.min(allowance,ordinaryBudget-visits));
    }
  }
  if (best && best.length<=16) return best;
  const shifted=shiftedRoots(4);
  const short=shifted.filter(r => r.extra.length===1);
  const deep=shifted.filter(r => r.extra.length>1);
  const shortBudget=best && best.length<=18 ? visits+2_000_000 : 19_000_000;
  for (let d=short[0]?.lower ?? target; d<target && d<=14 && visits<shortBudget && (!best || best.length>16); d++) {
    for (const candidate of short) {
      if (candidate.lower>d || d>=target || visits>=shortBudget || (best && best.length<=16)) break;
      const allowance=d<=10 ? 160_000 : 590_000;
      run(candidate,d,Math.min(allowance,shortBudget-visits));
    }
  }
  const firstCombined=deep.length ? deep[0].lower+deep[0].extra.length : target+1;
  for (let combined=firstCombined;
       combined<=target && combined<=15 && visits<budget; combined++) {
    // Keep the inexpensive deepest-shift probes even after a good solution.
    // Spend the large slices on instances still above the length goal.
    if (combined>11 && best && best.length<=18) break;
    for (const candidate of deep) {
      const d=combined-candidate.extra.length;
      if (candidate.lower>d || combined>target || visits>=budget) break;
      if (combined>11 && best && best.length<=18) break;
      const allowance=combined<=11 ? 4_000 : combined<=12 ? 16_000 : 42_000;
      run(candidate,d,Math.min(allowance,budget-visits));
    }
  }
  if (!best) {
    first=true;
    for (let d=roots[0].lower; d<=12 && !best; d++) run(roots[0],d,4_000_000);
  }
  if (!best) throw new Error('No solution within deterministic search budget');
  return best;
}

const input=process.env.MAKEFUN_INPUT_DIR ?? '/input';
const output=process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const instances=Array.from({length:10}, (_, i) => {
  const id='i'+String(i+1).padStart(3,'0');
  const stickers=Array.from(readFileSync(join(input,id,'cube.txt'),'utf8').trim(), c => faces.indexOf(c));
  return {id,stickers,moves:solve(stickers)};
});

// The draw's pars are unavailable to the entry. Use the incumbent length
// to estimate which instances have the most room to improve.
const retry=instances.filter(instance => instance.moves.length>=17)
  .sort((a,b) => b.moves.length-a.moves.length);
const weight=retry.reduce((sum, instance) => sum+(instance.moves.length-16)**2,0);
const setAllowance=21_000_000;
for (const instance of retry) {
  const allowance=Math.floor(setAllowance*(instance.moves.length-16)**2/weight);
  instance.moves=solve(instance.stickers,instance.moves,allowance);
}
for (const {id,moves} of instances) {
  const text=moves.map(m => faces[faceOfMove[m]]+['','2',"'"][m%3]).join(' ');
  mkdirSync(join(output,id),{recursive:true});
  writeFileSync(join(output,id,'solution.txt'),text+'\n');
}
