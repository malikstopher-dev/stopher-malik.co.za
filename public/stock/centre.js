/* The Boma Café · same-origin stock workspace */
(() => {
'use strict';
const by=id=>document.getElementById(id), base=location.origin+'/stock/';
const bytes=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const callback=new URLSearchParams(location.hash.slice(1));
const recovery=callback.get('type')==='recovery';
let recoveryUID='',mode='login',ctx=null,db=null,busy=false,rev=0;
try { localStorage.removeItem('boma_stock_pw'); }catch{}
try {
 db=window.supabase.createClient(window.BOMA_DB.url,window.BOMA_DB.anonKey);
}catch{}
const forms={
 login:['Boma stock','One sign in for Live stock, Dashboard, Stock database and Staff register.','Sign in'],
 reset:['Reset password','Enter your account email to request a link. Username only? Ask Malik for help if you can’t sign in.','Send reset link'],
 signup:['Create account','Use your own email. New accounts need approval before they can see stock.','Sign up'],
 legacy:['Saved reports','Use the existing stock page password for view-only access to the saved reports.','View reports'],
 change:['Choose a password','Set a new password for your own account. Use at least 8 characters.','Save new password'],
 pending:['Stock access pending','You’re signed in. Ask Malik to approve stock access for this email.','']
};
function tell(message='',bad=false){by('msg').textContent=message;by('msg').classList.toggle('bad',bad)}
function reveal(on){
 by('pass').type=on?'text':'password';
 by('show').textContent=on?'Hide':'Show';
 by('show').setAttribute('aria-pressed',String(on));
}
function form(m,info='',bad=false){
 mode=m;
 const [title,help,label]=forms[m];
 by('title').textContent=title;by('intro').textContent=help;by('submit').textContent=label;
 by('workspace').hidden=true;by('gate').hidden=false;
 by('auth').hidden=m==='pending';
 const emailOnly=m==='reset'||m==='signup',newPW=m==='signup'||m==='change';
 by('userLabel').textContent=emailOnly?'Email':'Email or username';
 by('user').type=emailOnly?'email':'text';
 by('user').autocomplete=emailOnly?'email':'username';
 if(emailOnly&&!by('user').value.includes('@'))by('user').value='';
 by('user').disabled=by('userField').hidden=m==='legacy'||m==='change';
 by('pass').disabled=by('passField').hidden=m==='reset';
 by('pass').value='';by('pass').minLength=newPW?8:1;
 by('pass').autocomplete=newPW?'new-password':'current-password';
 by('passLabel').textContent=newPW?'New password (8+ characters)':'Password';
 by('links').hidden=by('legacy').hidden=m!=='login';
 by('back').hidden=['login','change','pending'].includes(m);
 by('other').hidden=m!=='pending'&&m!=='change';
 reveal(false);tell(info,bad);
}
by('show').onclick=()=>reveal(by('pass').type==='password');
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{if(!busy)form(b.dataset.mode)});
async function encryptedReport(){
 if(typeof LOCKED==='undefined'||!LOCKED?.c)throw Error('report');
 return LOCKED;
}
async function shared(pw){
 const data=await encryptedReport();
 const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveBits']);
 const key=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:bytes(data.s),iterations:data.n,hash:'SHA-256'},material,256));
 const k=await crypto.subtle.importKey('raw',key,'AES-GCM',false,['decrypt']);
 try{await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(data.i)},k,bytes(data.c))}
 catch{key.fill(0);throw Error('legacy')}
 openWorkspace({key,stock:true,staff:false,admin:false,uid:null,db:null,name:'Saved reports'});
}
async function account(){
 const step=++rev;
 const userResult=await db.auth.getUser();
 const u=userResult.data?.user;
 if(!u||userResult.error)throw Error('session');
 const [role,manager]=await Promise.all([db.from('user_roles').select('name,role').eq('user_id',u.id).maybeSingle(),db.rpc('is_register_manager')]);
 if(step!==rev)return;
 if(role.error||manager.error)throw Error('role');
 const staff=manager.data===true;
 if(!role.data){
  // A register login opens the Staff register only, never stock.
  if(!staff){form('pending');return}
  const name=await db.rpc('my_name');
  if(step!==rev)return;
  openWorkspace({uid:u.id,name:name.data||'Manager',stock:false,staff,admin:false,db,key:null});return;
 }
 const k=await db.rpc('stock_page_key');
 if(step!==rev)return;
 if(k.error||!k.data)throw Error('role');
 // The database authorises writes against the authenticated user ID.
 openWorkspace({uid:u.id,name:role.data.name||'Stock account',stock:true,staff,admin:role.data.role==='admin',db,key:bytes(k.data)});
}
const level=()=>ctx.admin?'Editor':ctx.staff?'Manager':'View only';
function openWorkspace(data){
 ctx=data;by('pass').value='';reveal(false);
 by('role').disabled=!data.uid||!data.stock;
 by('role').setAttribute('aria-label',data.uid?'My account, '+data.name+', '+level():'Saved reports, view only');
 by('role').textContent=data.name+' · '+level();
 by('gate').hidden=true;by('workspace').hidden=false;route();
}
const intakeLink=document.createElement('a');
intakeLink.href='#receive';intakeLink.textContent='Receive & transfer';intakeLink.hidden=true;
document.querySelector('.sitebar nav a[href="#live"]').after(intakeLink);
const views={receive:['Receive & transfer','/stock/receive/'],dashboard:['Dashboard','/stock/planning.html'],live:['Live stock','/stock/live.html'],database:['Stock database','/stock/db/'],staff:['Staff register','/stock/staff/']};
let current='';
const aliases={overview:'live',sheets:'live',day:'live',range:'live',movements:'live',slips:'live',expenses:'live',damages:'live',bookings:'live',equipment:'live',roster:'live',buy:'live',stock:'database',moves:'database',till:'database',batch:'database',balances:'dashboard',count:'dashboard',departments:'dashboard'};
// Staff register pages are #staff, #staff-pay and so on, because Live stock has its own #roster.
const staffPage=hash=>/^staff-(today|grid|roster|summary|pay|staff)$/.exec(hash)?.[1];
function route(){
 if(!ctx)return;
 const hash=location.hash.slice(1),open=[...(ctx.stock?['live','dashboard','database']:[]),...(ctx.admin&&ctx.uid?['receive']:[]),...(ctx.staff?['staff']:[])];
 let section=Object.hasOwn(views,hash)?hash:Object.hasOwn(aliases,hash)?aliases[hash]:staffPage(hash)?'staff':'';
 if(!open.includes(section))section=open[0];
 current=section;
 const [label,url]=views[section];
 document.querySelectorAll('.sitebar nav a').forEach(a=>{const id=a.hash.slice(1);a.hidden=!open.includes(id);if(id===section)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
 document.title=label+' · The Boma Cafe';
 const needs=section==='database'&&!ctx.uid;
 by('screen').hidden=needs;by('needsAccount').hidden=!needs;
 by('screen').replaceChildren();if(needs)return;
 const frame=document.createElement('iframe');frame.title=label;
 const inner=section==='staff'?staffPage(hash):aliases[hash]===section&&hash;
 frame.src=url+'?workspace=20261230papers1'+(inner?'#'+inner:'');
 by('screen').append(frame);
}
window.stockSection=(w)=>{
 if(!ctx||w!==by('screen').firstElementChild?.contentWindow||w.location.origin!==location.origin)return null;
 const navigate=section=>{if(Object.hasOwn(views,section))location.hash=section};
 if(current==='staff')return {db:ctx.db,uid:ctx.uid,navigate,sync:hash=>{if(staffPage('staff-'+hash))history.replaceState(null,'','#staff-'+hash)}};
 return {admin:ctx.admin,db:ctx.db,uid:ctx.uid,raw:()=>ctx?.key.slice(),encryptedReport,navigate,
 sync:hash=>{if(aliases[hash]===current)history.replaceState(null,'','#'+hash)}};
};
window.addEventListener('hashchange',route);
function clear(){
 by('settings').close();by('own').reset();rev++;ctx?.key?.fill(0);ctx=null;recoveryUID='';by('screen').replaceChildren();by('role').textContent='';
 form('login');
}
async function signout(event){
 const authUser=ctx?.uid||mode==='change'||mode==='pending'||!by('other').hidden;
 if(event?.currentTarget!==by('switch'))history.replaceState(null,'','/stock/');
 clear();
 if(authUser&&db){
  by('fields').disabled=true;
  try{const x=await db.auth.signOut({scope:'local'});if(x.error)throw x.error}
  catch{tell('Could not confirm sign-out. Reconnect and try again before leaving this device.',true);by('other').hidden=false}
  finally{by('fields').disabled=false}
 }
}
by('logout').onclick=by('switch').onclick=by('other').onclick=signout;
function showBoth(on){
 by('current').type=by('next').type=on?'text':'password';
 by('both').textContent=on?'Hide passwords':'Show passwords';
 by('both').setAttribute('aria-pressed',String(on));
}
by('role').onclick=()=>{
 if(!ctx?.uid)return;
 by('accessInfo').textContent=ctx.name+(ctx.admin?' · Stock editor':ctx.staff?' · Staff register: can mark. Stock: view only':' · View only');
 by('feedback').textContent='';by('own').reset();showBoth(false);by('settings').showModal();
};
by('settings').onclose=()=>{by('own').reset();showBoth(false)};
by('both').onclick=()=>showBoth(by('next').type==='password');
by('own').onsubmit=async e=>{
 e.preventDefault();
 const uid=ctx?.uid,oldPW=by('current').value,next=by('next').value;
 if(!uid||by('update').disabled)return;
 by('update').disabled=true;showBoth(false);by('feedback').textContent='Checking your password…';
 try{
  const {data:{user}}=await db.auth.getUser();
  if(!user?.email||user.id!==uid||ctx?.uid!==uid)throw Error();
  const check=await db.auth.signInWithPassword({email:user.email,password:oldPW});
  if(check.error||check.data.user?.id!==uid||ctx?.uid!==uid||!by('settings').open)throw Error();
  const result=await db.auth.updateUser({password:next});
  if(result.error)throw Error();
  by('own').reset();by('feedback').textContent='Your password has been changed.';
 }catch{by('feedback').textContent='Could not update your password. Check your current password and choose a different new password.'}
 finally{by('update').disabled=false}
};
by('auth').onsubmit=async e=>{
 e.preventDefault();if(busy)return;
 const email=by('user').value.trim().toLowerCase(),password=by('pass').value;
 busy=by('fields').disabled=true;tell('Please wait…');reveal(false);
 try{
  if(mode==='legacy'){await shared(password);return}
  if(!db)throw Error('network');
  if(mode==='reset'){
   const r=await db.auth.resetPasswordForEmail(email,{redirectTo:base});
   if(r.error)throw r.error;
   form('login','If this account exists, check your inbox and spam folder for a reset link.');return;
  }
  if(mode==='signup'){
   const r=await db.auth.signUp({email,password,options:{emailRedirectTo:base}});
   if(r.error)throw r.error;
   if(r.data.session)await account();
   else form('login','Check your email for a confirmation link. Stock access requires approval.');return;
  }
  if(mode==='change'){
   const u=await db.auth.getUser();
   if(!recoveryUID||u.error||u.data.user?.id!==recoveryUID)throw Error('session');
   const r=await db.auth.updateUser({password});if(r.error)throw r.error;
   await signout();if(!by('msg').textContent)tell('Password updated. Sign in with your new password.');return;
  }
  const login=email.includes('@')?email:email.replace(/\s+/g,'')+'@register.thebomacafe.co.za';
  const r=await db.auth.signInWithPassword({email:login,password});if(r.error)throw r.error;
  await account();
 }catch(err){
  const msg={legacy:'Check the stock page password and try again.',report:'Could not download the saved report. Please retry.',session:'Session expired. Sign in again or request a fresh link.',role:'Could not confirm stock access. Please try again.',invalid_credentials:'Check your email or username and password.',email_not_confirmed:'Confirm your email before signing in.',weak_password:'Choose a stronger password.',same_password:'Choose a different password.',over_email_send_rate_limit:'Please wait before asking for another email.',signup_disabled:'Account creation is disabled. Ask Malik for access.'};
  tell(msg[err.code]||msg[err.message]||'Could not complete this request. Check your connection or try again later.',true);
 }finally{busy=by('fields').disabled=false}
};
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
async function init(){
 if(!db){form('login','Stock account service unavailable. Reload to retry.',true);return}
 db.auth.onAuthStateChange((event,session)=>{
  if(event==='SIGNED_OUT'||(ctx?.uid&&session&&ctx.uid!==session.user.id)){clear();return}
  if(event==='PASSWORD_RECOVERY'&&session){clear();recoveryUID=session.user.id;form('change')}
 });
 try{
  const current=await db.auth.getSession();
  if(callback.has('error')||callback.has('access_token'))history.replaceState(null,'','/stock/');
  if(callback.has('error'))return form('login','This email link has expired or is invalid. Request another link.',true);
  if(recovery||recoveryUID){
   if(recoveryUID)return;
   if(current.error||!current.data.session||current.data.session.access_token!==callback.get('access_token'))return form('login','Request a new password reset link.',true);
   recoveryUID=current.data.session.user.id;form('change');return;
  }
  if(current.data.session)await account();else form('login');
 }catch{form('login','Could not open this session. Please sign in again.',true)}
}
init();
})();
