import { generateRandomMapping } from './src/app/model/random-layout/random-layout';
type P=[number,number,number];
const N=Number(process.env.N);
const ov=(a:number,b:number)=>Math.abs(a-b)<2;
function build(m:P[]){return m.map(([z,x,y])=>({top:m.flatMap((q,i)=>q[0]>z&&ov(q[1],x)&&ov(q[2],y)?[i]:[]),l:m.flatMap((q,i)=>q[0]===z&&q[1]===x-2&&ov(q[2],y)?[i]:[]),r:m.flatMap((q,i)=>q[0]===z&&q[1]===x+2&&ov(q[2],y)?[i]:[])}))}
const free=(g:any,p:boolean[],i:number)=>!p[i]&&g[i].top.every((j:number)=>p[j])&&(g[i].l.every((j:number)=>p[j])||g[i].r.every((j:number)=>p[j]));
const pick=(a:any[])=>a.splice(Math.floor(Math.random()*a.length),1)[0];
function deal(g:any){for(let t=0;t<500;t++){const p=g.map(()=>false),v=Array(N);const fs:number[]=[];const kinds=[...Array(34).keys(),...Array(34).keys()];
 for(let k=0;k<N/2;k++)fs.push(pick(kinds));let ok=true;
 for(const f of fs){const c=g.map((_:any,i:number)=>i).filter((i:number)=>free(g,p,i));if(c.length<2){ok=false;break}const a=pick(c),b=pick(c);v[a]=v[b]=f;p[a]=p[b]=true}
 if(ok)return v}return null}
// smart=false: takes visible pairs, otherwise parks a random free stone
function play(g:any,v:number[]){const p=g.map(()=>false);const h=new Set<number>();let left=N;
 for(;;){if(!left)return true;const c=g.map((_:any,i:number)=>i).filter((i:number)=>free(g,p,i));
 let i=c.find((i:number)=>h.has(v[i]));if(i!==undefined){p[i]=true;left--;h.delete(v[i]);continue}
 const m=new Map<number,number>();let pr:any;for(const i of c){if(m.has(v[i])){pr=[m.get(v[i]),i];break}m.set(v[i],i)}
 if(pr){p[pr[0]]=p[pr[1]]=true;left-=2;continue}
 if(h.size===3||!c.length)return false;i=pick(c);p[i!]=true;left--;h.add(v[i!])}}
const modes=['checker','lines','rings','areas','cross','diamond','triangle','shapes'];
const H=Array(10).fill(0);let made=0,fail=0,dealt=0,win=0,plays=0;const lay:Record<number,number>={},seen=new Set();const t0=Date.now();let maxw=0,maxh=0;const show:P[][]=[];
for(const mode of modes){let ok=0;for(let k=0;k<40;k++){const m=generateRandomMapping('true',k%2?'true':'false',mode as any) as P[];if(!m.length){fail++;continue}ok++;made++;seen.add(JSON.stringify(m));
 const xs=m.map(q=>q[1]),ys=m.map(q=>q[2]);maxw=Math.max(maxw,(Math.max(...xs)-Math.min(...xs))/2+1);maxh=Math.max(maxh,(Math.max(...ys)-Math.min(...ys))/2+1);
 const z=Math.max(...m.map(q=>q[0]))+1;lay[z]=(lay[z]||0)+1;const g=build(m);const v=deal(g);if(v){dealt++;let w=0;for(let i=0;i<40;i++){plays++;if(play(g,v)){win++;w++}}const b=Math.min(9,Math.floor(w/4));H[b]++}
 if(k===1)show.push(m)}
 console.log(mode,ok+'/12')}
console.log({N,Z:process.env.Z,made,unique:seen.size,maxw,maxh,layers:lay,dealt,naiveBotWin:(100*win/plays).toFixed(0)+'%',ms:Date.now()-t0});
if(process.env.SHOW)for(const m of show.slice(0,8)){const w=Array.from({length:14},()=>Array(10).fill('.'));for(const[z,x,y]of m)for(const a of[0,1])for(const b of[0,1])if(w[y+a])w[y+a][x+b]=String(Math.max(z+1,Number(w[y+a][x+b])||0));console.log(w.map(r=>r.join('')).join('\n')+'\n')}
console.log("deals by bot win rate, 0-10%..90-100%:",H.join(" "))
