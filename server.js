const http=require('http'),crypto=require('crypto'),fs=require('fs'),path=require('path');
const rooms=new Map(),PORT=process.env.PORT||3000;
const json=(res,status,obj)=>{res.writeHead(status,{'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type','Cache-Control':'no-store'});res.end(JSON.stringify(obj))};
const clean=s=>String(s||'').trim().replace(/[^\w -]/g,'').slice(0,24);
const code=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8);
const roomOf=c=>rooms.get(code(c));
const publicState=r=>({code:r.code,host:r.host,started:r.started,finished:r.finished,turn:r.players[r.turn]?.id||null,players:r.players.map(p=>({id:p.id,name:p.name,score:p.score,spins:p.spins,marked:p.marked,card:p.card})),reels:r.reels,winner:r.winner,round:r.round});
const rand=(a,b)=>a+crypto.randomInt(b-a+1);
function card(){let cols=[];for(let c=0;c<5;c++){let nums=new Set();while(nums.size<5)nums.add(rand(c*15+1,c*15+15));cols.push([...nums])}return cols}
function lines(marked){let out=0;for(let i=0;i<5;i++){if([0,1,2,3,4].every(j=>marked.includes(i*5+j)))out++;if([0,1,2,3,4].every(j=>marked.includes(j*5+i)))out++}if([0,6,12,18,24].every(j=>marked.includes(j)))out++;if([4,8,12,16,20].every(j=>marked.includes(j)))out++;return out}
function reset(r){r.started=true;r.finished=false;r.round=0;r.turn=0;r.winner=null;r.reels=[];for(const p of r.players){p.card=card();p.marked=[12];p.score=0;p.spins=0;p.lines=0}}
function next(r){let found=false;for(let k=1;k<=r.players.length;k++){const i=(r.turn+k)%r.players.length;if(r.players[i].spins<15){r.turn=i;found=true;break}}if(!found){r.finished=true;const best=Math.max(...r.players.map(p=>p.score));r.winner=r.players.filter(p=>p.score===best).map(p=>p.name)}}
async function body(req){let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>10000)throw Error('Request too large')}return JSON.parse(raw||'{}')}
const server=http.createServer(async(req,res)=>{try{
const u=new URL(req.url,'http://localhost');
if(req.method==='OPTIONS')return json(res,204,{});
if(req.method==='GET'&&u.pathname==='/healthz')return json(res,200,{ok:true});
if(req.method==='GET'&&u.pathname==='/api/state'){const r=roomOf(u.searchParams.get('room'));return r?json(res,200,publicState(r)):json(res,404,{error:'Room not found'})}
if(req.method==='POST'&&u.pathname.startsWith('/api/')){
const d=await body(req),r=roomOf(d.room),p=r?.players.find(x=>x.token===d.token);
if(u.pathname==='/api/join'){
const name=clean(d.name);if(!name)return json(res,400,{error:'Enter your name'});
let room=r;if(!room){if(!d.create)return json(res,404,{error:'Room not found'});const c=code(d.room)||crypto.randomBytes(3).toString('hex').toUpperCase();if(rooms.has(c))return json(res,409,{error:'Room already exists'});room={code:c,host:null,players:[],started:false,finished:false,turn:0,reels:[],winner:null,round:0};rooms.set(c,room)}
if(room.started)return json(res,409,{error:'Game already started'});if(room.players.length>=4)return json(res,409,{error:'Room is full'});
const token=crypto.randomBytes(24).toString('hex'),id=crypto.randomUUID();room.players.push({id,token,name,score:0,spins:0,marked:[12],card:card(),lines:0});if(!room.host)room.host=id;return json(res,200,{token,id,room:room.code})}
if(!r||!p)return json(res,403,{error:'Please join the room first'});
if(u.pathname==='/api/start'){if(r.host!==p.id)return json(res,403,{error:'Only the host can start'});if(r.players.length<2)return json(res,400,{error:'At least 2 players required'});reset(r);return json(res,200,publicState(r))}
if(u.pathname==='/api/restart'){if(r.host!==p.id)return json(res,403,{error:'Only the host can restart'});reset(r);return json(res,200,publicState(r))}
if(u.pathname==='/api/spin'){if(!r.started||r.finished)return json(res,400,{error:'Game is not active'});if(r.players[r.turn]!==p)return json(res,403,{error:'Not your turn'});if(p.spins>=15)return json(res,400,{error:'No spins left'});
r.reels=Array.from({length:5},(_,c)=>rand(c*15+1,c*15+15));p.spins++;let hits=0;for(let c=0;c<5;c++){const row=p.card[c].indexOf(r.reels[c]);if(row!==-1){const idx=row*5+c;if(!p.marked.includes(idx)){p.marked.push(idx);hits++}}}p.score+=hits*10;const n=lines(p.marked);if(n>p.lines){p.score+=(n-p.lines)*100;p.lines=n}r.round++;next(r);return json(res,200,{...publicState(r),hits})}
return json(res,404,{error:'Unknown action'})}
if(req.method==='GET'&&(u.pathname==='/'||u.pathname==='/index.html')){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'});return res.end(fs.readFileSync(path.join(__dirname,'multiplayer.html')))}
return json(res,404,{error:'Not found'})
}catch(e){return json(res,400,{error:e.message||'Request failed'})}});
setInterval(()=>{if(rooms.size>1000)rooms.clear()},3600000).unref();
server.listen(PORT,'0.0.0.0',()=>console.log('KENLINGO on '+PORT));