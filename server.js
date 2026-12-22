// Waiterless restaurant system. Needs Node 18+, no other packages.  Run: node server.js
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto'),os=require('os');
const PORT=process.env.PORT||3000,FILE=path.join(process.env.DATA_DIR||__dirname,'data.json');
const rand=n=>crypto.randomBytes(n).toString('hex');
const hash=(pin,salt)=>crypto.scryptSync(String(pin),salt,32).toString('hex');
const makePin=pin=>{const salt=rand(8);return{salt,hash:hash(pin,salt)}};
function fresh(){
  const owner=String(crypto.randomInt(100000,1000000)),kitchen=String(crypto.randomInt(100000,1000000));
  console.log(`\n  FIRST RUN - write these down\n  Owner PIN:   ${owner}\n  Kitchen PIN: ${kitchen}\n`);
  const menu=[['Starters','Paneer tikka',240,1],['Starters','Chicken 65',260,0],['Mains','Dal makhani',220,1],['Mains','Butter chicken',340,0],['Mains','Vegetable biryani',250,1],['Breads','Butter naan',60,1],['Drinks','Sweet lassi',90,1],['Desserts','Gulab jamun',100,1]]
    .map(([cat,name,price,veg],i)=>({id:'d'+i,cat,name,price,veg:!!veg,desc:'',addons:cat==='Mains'?'Extra gravy:40':'',spice:cat==='Mains'||cat==='Starters',status:'on',emoji:{Starters:'🍢',Mains:'🍛',Breads:'🫓',Drinks:'🥤',Desserts:'🍨'}[cat]}));
  return{secret:rand(32),pins:{owner:makePin(owner),kitchen:makePin(kitchen)},next:101,orders:[],menu,
    settings:{name:'Your Restaurant',tagline:'Scan, order, enjoy.',accent:'#ff2d37',background:'#111113',headline:'Fresh and',highlight:'hot food',subline:'straight to your table',currency:'₹',tax:5,tables:12,
      notice:'',payText:'Please pay at the counter.',showNotes:true,showSpice:true,showAddons:true,showVegFilter:true,showHelp:true,ordering:true}};
}
let db=fs.existsSync(FILE)?JSON.parse(fs.readFileSync(FILE,'utf8')):fresh();
db.images=db.images||{};
for(const[k,v]of Object.entries({headline:'Fresh and',highlight:'hot food',subline:'straight to your table'}))db.settings[k]??=v;
if(db.settings.accent==='#ff5a1f'&&db.settings.background==='#170b1f'){db.settings.accent='#ff2d37';db.settings.background='#111113'}
// RESET_PIN sets both PINs once; PINs changed later in the app are kept.
const reset=process.env.RESET_PIN;
if(reset&&!(db.resetDone&&hash(reset,db.resetDone.salt)===db.resetDone.hash)){db.pins={owner:makePin(reset),kitchen:makePin(reset)};db.resetDone=makePin(reset)}
const save=()=>{fs.writeFileSync(FILE+'.tmp',JSON.stringify(db,null,1));fs.renameSync(FILE+'.tmp',FILE)};save();
const sessions=new Map(),fails=new Map();
const tableKey=n=>crypto.createHmac('sha256',db.secret).update('table'+n).digest('hex').slice(0,12);
const checkTable=(t,k)=>Number.isInteger(t)&&t>=1&&t<=db.settings.tables&&k===tableKey(t);
const addons=d=>d.addons.split(',').map(x=>x.split(':')).filter(x=>x[0].trim()).map(x=>({name:x[0].trim(),price:Math.max(0,+x[1]||0)}));
class Bad extends Error{constructor(msg,code=400){super(msg);this.code=code}}
const need=(req,...roles)=>{const s=sessions.get(req.headers.authorization);if(!s||s.until<Date.now()||!roles.includes(s.role))throw new Bad('Please log in',401);return s.role};
const text=(v,n)=>String(v??'').slice(0,n);
const api={
  'GET /api/menu':(req,q)=>{const t=+q.get('t');if(!checkTable(t,q.get('k')))throw new Bad('Please scan the QR code on your table',403);
    return{settings:db.settings,menu:db.menu.filter(d=>d.status!=='archived').map(d=>({...d,addons:addons(d)})),orders:db.orders.filter(o=>o.table===t&&!o.closed)}},
  'POST /api/order':(req,q,b)=>{const S=db.settings;if(!checkTable(b.t,b.k))throw new Bad('Please scan the QR code on your table',403);
    if(!S.ordering)throw new Bad('Ordering is paused right now');
    if(!Array.isArray(b.items)||!b.items.length||b.items.length>40)throw new Bad('Your cart is empty');
    if(db.orders.filter(o=>o.table===b.t&&o.status==='pending').length>=3)throw new Bad('Please wait for your earlier orders to be approved');
    const items=b.items.map(i=>{const d=db.menu.find(x=>x.id===i.id&&x.status==='on');if(!d)throw new Bad('A dish in your cart is no longer available');
      const qty=Math.min(20,Math.max(1,parseInt(i.qty)||1)),extra=S.showAddons?addons(d).filter(a=>(i.addons||[]).includes(a.name)):[];
      return{name:d.name,qty,price:d.price+extra.reduce((s,a)=>s+a.price,0),
        opts:[S.showSpice&&d.spice&&['Mild','Medium','Hot'].includes(i.spice)?i.spice:'',...extra.map(a=>a.name),S.showNotes?text(i.note,80):''].filter(Boolean).join(', ')}});
    const sub=items.reduce((s,i)=>s+i.price*i.qty,0);
    db.orders.push({no:db.next++,table:b.t,items,total:Math.round(sub*(100+S.tax))/100,status:'pending',at:Date.now()});save();return{ok:true}},
  'POST /api/help':(req,q,b)=>{if(!checkTable(b.t,b.k)||!db.settings.showHelp)throw new Bad('Not available',403);
    if(!db.orders.some(o=>o.table===b.t&&o.help&&o.status==='pending')){db.orders.push({no:db.next++,table:b.t,help:true,items:[],total:0,status:'pending',at:Date.now()});save()}return{ok:true}},
  'POST /api/login':(req,q,b)=>{const ip=((process.env.RAILWAY_ENVIRONMENT&&req.headers['x-real-ip'])||req.socket.remoteAddress)+b.role,f=fails.get(ip)||{n:0,until:0};
    if(f.until>Date.now())throw new Bad('Too many tries. Wait 5 minutes.',429);
    const p=['owner','kitchen'].includes(b.role)&&db.pins[b.role];
    if(!p||hash(b.pin,p.salt)!==p.hash){f.n++;if(f.n>=5){f.n=0;f.until=Date.now()+3e5}fails.set(ip,f);throw new Bad('Wrong PIN',401)}
    fails.delete(ip);const token=rand(24);sessions.set(token,{role:b.role,until:Date.now()+432e5});return{token}},
  'GET /api/kitchen':req=>{need(req,'kitchen','owner');return{settings:db.settings,orders:db.orders.filter(o=>!o.help&&['approved','cooking','ready'].includes(o.status))}},
  'GET /api/owner':req=>{need(req,'owner');return{settings:db.settings,menu:db.menu,orders:db.orders.slice(-300),tables:Array.from({length:db.settings.tables},(_,i)=>({n:i+1,k:tableKey(i+1)}))}},
  'POST /api/status':(req,q,b)=>{const role=need(req,'kitchen','owner'),o=db.orders.find(o=>o.no===b.no);if(!o)throw new Bad('Order not found',404);
    const moves={owner:{pending:['approved','rejected'],ready:['served']},kitchen:{approved:['cooking'],cooking:['ready'],ready:['served']}};
    if(!moves[role][o.status]?.includes(b.status))throw new Bad('Order already updated');o.status=b.status;save();return{ok:true}},
  'POST /api/close':(req,q,b)=>{need(req,'owner');db.orders.filter(o=>o.table===b.table).forEach(o=>{o.closed=true;if(!['served','rejected'].includes(o.status))o.status=o.status==='pending'?'rejected':'served'});save();return{ok:true}},
  'POST /api/settings':(req,q,b)=>{need(req,'owner');for(const[k,old]of Object.entries(db.settings)){if(!(k in b))continue;
      db.settings[k]=typeof old==='boolean'?!!b[k]:typeof old==='number'?Math.min(k==='tables'?200:100,Math.max(k==='tables'?1:0,+b[k]||0)):text(b[k],200)}
    db.settings.tables=Math.round(db.settings.tables);for(const k of['accent','background'])if(!/^#[0-9a-f]{6}$/i.test(db.settings[k]))db.settings[k]='#444444';save();return{ok:true}},
  'POST /api/dish':(req,q,b)=>{need(req,'owner');if(!text(b.name,60).trim())throw new Bad('Dish name is required');
    const d={id:b.id||'d'+rand(4),cat:text(b.cat,30)||'Other',name:text(b.name,60),price:Math.max(0,+b.price||0),veg:!!b.veg,spice:!!b.spice,desc:text(b.desc,160),addons:text(b.addons,200),emoji:text(b.emoji,8)||'🍽️',status:['on','soldout','archived'].includes(b.status)?b.status:'on'};
    d.img=db.menu.find(x=>x.id===d.id)?.img||0;
    if(b.removePhoto){delete db.images[d.id];d.img=0}
    else if(b.photo){if(!/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(b.photo))throw new Bad('That photo could not be used');db.images[d.id]=b.photo.split(',')[1];d.img=Date.now()}
    const i=db.menu.findIndex(x=>x.id===d.id);i<0?db.menu.push(d):db.menu[i]=d;save();return{ok:true}},
  'POST /api/pins':(req,q,b)=>{need(req,'owner');if(!['owner','kitchen'].includes(b.role)||!/^\d{6,10}$/.test(b.pin))throw new Bad('PIN must be 6 to 10 digits');
    db.pins[b.role]=makePin(b.pin);for(const[t,s]of sessions)if(s.role===b.role&&t!==req.headers.authorization)sessions.delete(t);save();return{ok:true}},
};
const files={'/':'customer.html','/owner':'owner.html','/kitchen':'kitchen.html','/common.js':'common.js','/style.css':'style.css'};
http.createServer((req,res)=>{
  const send=(code,body,type='application/json')=>{res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store'});res.end(body)};
  let raw='';req.on('data',c=>{raw+=c;if(raw.length>(req.url==='/api/dish'?300000:20000))req.destroy()});
  req.on('end',()=>{try{const u=new URL(req.url,'http://x'),h=api[req.method+' '+u.pathname];
    if(req.method==='GET'&&u.pathname==='/img'){const i=u.searchParams.get('id');
      if(Object.hasOwn(db.images,i)){res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'max-age=31536000'});return res.end(Buffer.from(db.images[i],'base64'))}}
    if(h)return send(200,JSON.stringify(h(req,u.searchParams,raw?JSON.parse(raw):{})));
    const f=files[u.pathname];if(!f)return send(404,'Not found','text/plain');
    send(200,fs.readFileSync(path.join(__dirname,'public',f)),f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':'text/html');
  }catch(e){if(!e.code||typeof e.code!=='number')console.error(e);send(typeof e.code==='number'?e.code:400,JSON.stringify({error:e instanceof Bad?e.message:'Something went wrong'}))}});
}).listen(PORT,()=>{const ip=Object.values(os.networkInterfaces()).flat().find(i=>i&&i.family==='IPv4'&&!i.internal)?.address||'localhost';
  console.log(`Owner:   http://${ip}:${PORT}/owner\nKitchen: http://${ip}:${PORT}/kitchen\nCustomers: scan the QR codes from the owner screen`)});
