// Public leaderboard for /gamja/. Gameplay saves stay in the browser.
const endpoint = '/gamja/api/board';
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== endpoint) return env.ASSETS.fetch(request);
    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin && origin !== 'https://rawcdn.githack.com') return new Response(null,{status:403});
    const headers = {'Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type'};
    if (origin) headers['Access-Control-Allow-Origin']=origin;
    if (request.method==='OPTIONS') return new Response(null,{status:204,headers});
    if (!['GET','POST'].includes(request.method)) return new Response(null,{status:405,headers});
    if (request.method==='POST' && (!request.headers.get('content-type')?.startsWith('application/json') ||
        !request.headers.has('content-length') || +request.headers.get('content-length')>24576)) return new Response(null,{status:400,headers});
    const board=env.PEEL_BOARD.get(env.PEEL_BOARD.idFromName('potato-speed-1'));
    const result=await board.fetch(request);
    return new Response(result.body,{status:result.status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
  }
};

// Check that the claimed strokes actually sweep across the potato's core.
function validCuts(cuts) {
  if(!Array.isArray(cuts)||cuts.length<4||cuts.length>1024)return false;
  const seen=new Uint8Array(441);
  let hits=0;
  for(const row of cuts){
    if(!Array.isArray(row)||row.length!==4||!row.every(n=>Number.isInteger(n)&&Math.abs(n)<=2048))return false;
    const [a,b,c,d]=row,dx=c-a,dy=d-b,ll=dx*dx+dy*dy;
    for(let y=Math.max(-10,Math.ceil((Math.min(b,d)-32)/10));y<=Math.min(10,(Math.max(b,d)+32)/10);y++)
      for(let x=Math.max(-10,Math.ceil((Math.min(a,c)-32)/10));x<=Math.min(10,(Math.max(a,c)+32)/10);x++){
        const i=(y+10)*21+x+10;
        if(seen[i]||x*x+y*y>100)continue;
        const u=x*10-a,v=y*10-b,t=ll?Math.min(1,Math.max(0,(u*dx+v*dy)/ll)):0;
        if((u-dx*t)**2+(v-dy*t)**2<=1024){seen[i]=1;hits++}
      }
  }
  return hits>=287;
}
export class PeelBoard {
  constructor(ctx) {
    this.sql=ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS runners (owner TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE, ms INTEGER, stamp INTEGER NOT NULL)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS fastest ON runners(ms,stamp)');
    this.sql.exec("CREATE TABLE IF NOT EXISTS score_resets (season INTEGER PRIMARY KEY)");
    this.sql.exec("UPDATE runners SET ms=NULL WHERE ms IS NOT NULL AND NOT EXISTS (SELECT 1 FROM score_resets WHERE season=2)");
    this.sql.exec("INSERT OR IGNORE INTO score_resets(season) VALUES(2)");
  }
  rows(owner){
    const top=this.sql.exec('SELECT name,ms FROM runners WHERE ms IS NOT NULL ORDER BY ms,stamp,name LIMIT 10').toArray();
    const me=owner?this.sql.exec('SELECT name,ms FROM runners WHERE owner=?',owner).toArray()[0]:null;
    if(me?.ms)me.rank=this.sql.exec('SELECT count(*)+1 AS place FROM runners WHERE ms<?',me.ms).one().place;
    return Response.json({top,me:me||null});
  }
  async fetch(req){
    if(req.method==='GET') return this.rows();
    const error=(msg,status=400)=>Response.json({error:msg},{status});
    const data=await req.json().catch(()=>null);
    if(!data||typeof data.token!=='string'||!/^[a-f0-9]{64}$/.test(data.token))return error('invalid');
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data.token));
    const owner=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
    const now=Date.now();
    if(data.action==='join'){
      const name=typeof data.name==='string'?data.name.trim().normalize('NFC'):'';
      if(!/^[가-힣A-Za-z0-9_]{1,12}$/.test(name))return error('name');
      if(this.sql.exec('SELECT 1 FROM runners WHERE name=? AND owner<>?',name,owner).toArray().length)return error('taken',409);
      this.sql.exec('INSERT INTO runners(owner,name,stamp) VALUES(?,?,?) ON CONFLICT(owner) DO UPDATE SET name=excluded.name',owner,name,now);
    }else if(data.action==='finish'){
      if(data.season!==2)return error('refresh',409);
      if(!Number.isInteger(data.ms)||data.ms<100||data.ms>3600000||!validCuts(data.cuts))return error('invalid');
      const prev=this.sql.exec('SELECT name,ms FROM runners WHERE owner=?',owner).toArray()[0];
      if(!prev||prev.name!==data.name)return error('player',409);
      if(!prev.ms||data.ms<prev.ms)this.sql.exec('UPDATE runners SET ms=?,stamp=? WHERE owner=?',data.ms,now,owner);
    }else if(data.action!=='list')return error('invalid');
    return this.rows(owner);
  }
}
