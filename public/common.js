const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
let token=sessionStorage.getItem(location.pathname)||'';
async function api(url,body){
  const r=await fetch(url,{method:body?'POST':'GET',headers:{authorization:token},body:body&&JSON.stringify(body)});
  const j=await r.json();if(!r.ok)throw Object.assign(new Error(j.error),{status:r.status});return j;
}
const pic=(d,c='plate')=>d.img?`<img class="${c}" src="/img?id=${encodeURIComponent(d.id)}&v=${d.img}" alt="${esc(d.name)}">`:`<div class="${c}" aria-hidden="true">${esc(d.emoji)}</div>`;
function theme(S){const s=document.documentElement.style;s.setProperty('--accent',S.accent);s.setProperty('--bg',S.background);const c=parseInt(S.accent.slice(1),16);s.setProperty('--on',(c>>16)*.3+(c>>8&255)*.59+(c&255)*.11>140?'#111':'#fff');document.title=S.name}
const lines=o=>o.help?'<b>🙋 Table needs help</b>':o.items.map(i=>`<div><b>${i.qty} ×</b> ${esc(i.name)} <span class="muted">${esc(i.opts)}</span></div>`).join('');
const ago=t=>Math.max(0,Math.round((Date.now()-t)/60000))+' min ago';
function loginForm(role,done){
  $('#app').innerHTML=`<form class="card" style="max-width:340px;margin:40px auto"><h2>${role==='owner'?'👑 Owner':'👨‍🍳 Kitchen'} login</h2><label>PIN<input name="pin" type="password" inputmode="numeric" required></label><p role="alert"></p><button class="pri">Log in</button></form>`;
  $('#app form').onsubmit=async e=>{e.preventDefault();try{token=(await api('/api/login',{role,pin:e.target.pin.value})).token;sessionStorage.setItem(location.pathname,token);done()}catch(x){$('[role=alert]').textContent=x.message}};
}
const logout=()=>{sessionStorage.removeItem(location.pathname);location.reload()};
function beep(){try{const a=new AudioContext(),o=a.createOscillator();o.connect(a.destination);o.frequency.value=880;o.start();o.stop(a.currentTime+.25)}catch(e){}}
