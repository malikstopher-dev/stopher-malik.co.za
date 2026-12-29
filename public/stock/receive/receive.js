(async()=>{
'use strict';
const $=id=>document.getElementById(id), show=(id,on=true)=>$(id).hidden=!on;
const section=parent!==window&&parent.stockSection?.(window);
if(!section?.admin||!section.db)return;
const db=section.db, sa=()=>new Date(Date.now()+7200000).toISOString().slice(0,10);
const norm=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const msg=(s,bad=false)=>{$('message').className=bad?'bad':'';$('message').textContent=s};
const make=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e};
const check=r=>{if(r.error)throw r.error;return r.data};
async function pages(get){
 const out=[];for(let i=0;;i+=500){const part=check(await get().range(i,i+499));out.push(...part);if(part.length<500)return out}
}
const label=p=>p.name+' · '+p.id+(p.size?' · '+p.size:'');
let products=[],places=[],tickets=[],kind,current,photo,locked,dirty,busy=false,reviewing=false;
const name=id=>places.find(p=>p.id===id)?.name||id,product=id=>products.find(p=>p.id===id);
const stockLabel = value => String(value ?? "").replace(/chat\s*gpt/gi, "Stock office");
function failure(e){
 const duplicate=e.code==='23505';
 msg(duplicate?'Already saved. Open the original reference in the register before continuing.':
  (e.code==='P0001'?e.message:'Could not verify the save. Refresh the register and check the reference before retrying.'),true);
}
function guard(fn){
 return async()=>{if(busy)return;busy=true;$('editor').disabled=true;$('post').disabled=true;$('amend').disabled=true;
 try{await fn()}catch(e){failure(e);if(e.code==='23505')await refresh().catch(()=>{})}
 finally{busy=false;$('editor').disabled=reviewing;$('post').disabled=false;$('amend').disabled=false}}
}
function paint(){
 const q=norm($('find').value);$('list').replaceChildren();
 const rows=tickets.filter(t=>norm(t.supplier+' '+t.reference).includes(q)).sort((a,b)=>Number(a.done)-Number(b.done));
 if(!rows.length)$('list').append(make('p','No matching entries in the new register.'));
 for(const t of rows.slice(0,100)){
  const row=make('div','');row.className='row';
  const info=make('div',[t.day.split('-').reverse().join('/'),t.supplier||name(t.origin),t.reference,'to '+name(t.destination)].join(' · '));
  info.append(document.createElement('br'),make('small',(t.done?'Posted':'Pending') +(t.amount!=null?' · R'+Number(t.amount).toFixed(2):'')));
  const btn=make('button',t.done?'View':'Open');btn.onclick=guard(()=>open(t));row.append(info,btn);$('list').append(row)
 }
 if(rows.length>100)$('list').append(make('small','Showing the first 100. Search by reference for older records.'));
}
async function refresh(){
 const result=await pages(()=>db.from('stock_tickets').select('id,day,kind,supplier,reference,origin,destination,amount,channel,stock_ticket_posts(ticket)').order('saved_at',{ascending:false}).order('id'));
 tickets=result.map(t=>({...t,done:Array.isArray(t.stock_ticket_posts)?!!t.stock_ticket_posts.length:!!t.stock_ticket_posts}));paint()
}
const createLabel=(text,input)=>{const el=make('label',text);el.append(input);return el};
const num=(val,step='any')=>{const e=document.createElement('input');e.type='number';e.min='0';e.step=step;e.value=val??'';return e};
function suggestProduct(text){
 const q=norm(text);if(!q)return;
 const direct=products.find(p=>norm(label(p))===q||norm(p.id)===q);if(direct)return direct;
 const exact=products.filter(p=>norm(p.name)===q);if(exact.length===1)return exact[0];
 const matches=products.filter(p=>norm(p.name).includes(q));return q.length>=3&&matches.length===1?matches[0]:null
}
function add(line={}){
 const row=make('div','');row.className='line';const search=document.createElement('input'),data=document.createElement('datalist');
 data.id='options'+crypto.randomUUID();search.setAttribute('list',data.id);search.placeholder='Type a product name';search.autocomplete='off';
 const p=product(line.product);search.value=p?label(p):line.text||'';
 const qty=num(line.qty),factor=num(line.factor??1,'1'),cost=num(line.cost,'.01'),remove=make('button','Remove'),total=make('span','');
 total.className='total';factor.min='1';
 const target=createLabel('Product',search);target.append(data);
 row.append(target,createLabel('Quantity',qty),createLabel('Units each',factor),createLabel('Line cost (R)',cost),remove,total);
 row.children[3].hidden=kind==='Transfer';
 row.read=()=>{const item=suggestProduct(search.value);return {product:item?.id,unit:item?.unit,qty:Number(qty.value),factor:Number(factor.value),cost:cost.value===''?null:Number(cost.value)}};
 function recalc(){
  const l=row.read();const item=product(l.product);
  total.textContent=item?item.name+' · '+(l.qty*l.factor).toLocaleString('en-ZA',{maximumFractionDigits:4})+' '+item.unit+
   (item.unit==='shot'?' (25 ml tots). For a 750 ml bottle enter 30 units each. For 1 litre enter 40.': ''):(search.value?'Choose a matching product and size.':'');subtotal()
 }
 search.oninput=()=>{const q=norm(search.value);data.replaceChildren();
  for(const p of products.filter(p=>norm(label(p)).includes(q)).slice(0,30))data.append(new Option(label(p)));
  const selected=suggestProduct(search.value);factor.value=selected&&['shot','stick','glass'].includes(selected.unit)?selected.units_per_pack||'':1;recalc()};
 search.onchange=()=>{const p=suggestProduct(search.value);if(p){search.value=label(p);if(p.units_per_pack&&['shot','stick','glass'].includes(p.unit))factor.value=p.units_per_pack}recalc()};
 qty.oninput=factor.oninput=cost.oninput=recalc;
 remove.onclick=()=>{row.remove();dirty=true;subtotal()};
 $('lines').append(row);recalc();return search
}
const getLines=()=>Array.from($('lines').children,r=>r.read());
function subtotal(){
 const rows=getLines(),cost=rows.reduce((sum,l)=>sum+(l.cost||0),0);
 $('subtotal').textContent=rows.length+' items'+(kind==='Delivery'?' · Entered costs R'+cost.toFixed(2):'');
 $('warning').textContent=kind==='Delivery'&&$('amount').value!==''&&Math.abs(cost-Number($('amount').value))>.005?'Line costs differ from the slip total. Check discounts and non-stock items.':''
}
function clearReview(){reviewing=false;show('review',false);$('editor').disabled=false;$('confirmed').checked=$('overlap').checked=false}
function reset(type){
 clearReview();dirty=false;kind=type;current=null;photo=null;locked=false;const d=kind==='Delivery';msg('');
 $('lines').replaceChildren();$('date').value=$('date').max=sa();
 for(const key of ['ref','supplier','amount','file','words'])$(key).value='';
 $('quick').open=false;$('progress').textContent=$('readout').textContent='';
 $('from').value='storeroom';$('to').value=d?'storeroom':'main';$('title').textContent=d?'Receive stock':'Transfer stock';
 $('refLabel').textContent=d?'Invoice number':'Dispatch reference';
 if(!d)$('ref').value='TR'+sa().replaceAll('-','')+crypto.randomUUID().slice(0,6).toUpperCase();
 $('header').disabled=false;show('save');show('amountLabel',d);show('supLabel',d);show('fromLabel',!d);show('photo',false);show('scan',false);
 show('edit');show('inbox',false);show('check');show('add');show('quick');subtotal();scrollTo(0,0)
}
const canLeave=()=>!dirty||confirm('Leave without saving these edits?');
function home(){clearReview();dirty=false;show('edit',false);show('inbox');$('find').value='';paint();scrollTo(0,0)}
function displayPhoto(){show('photo',!!photo);show('scan',!!photo&&!locked);$('photo').src=photo?'data:image/jpeg;base64,'+photo:''}
async function open(t){
 const r=check(await db.from('stock_tickets').select('draft,photo,stock_ticket_posts(lines,confirmed_by)').eq('id',t.id).single());
 const post=Array.isArray(r.stock_ticket_posts)?r.stock_ticket_posts[0]:r.stock_ticket_posts;
 reset(t.kind);current=t;locked=!!post;
 for(const [key,val] of Object.entries({date:t.day,supplier:t.supplier,ref:t.reference,amount:t.amount,from:t.origin,to:t.destination}))$(key).value=val??'';
 if(r.photo){const hex=r.photo.replace(/^\\x/,'');photo=btoa(hex.match(/../g).map(h=>String.fromCharCode(parseInt(h,16))).join(''))}
 displayPhoto();$('header').disabled=true;show('save',false);
 for(const l of post?.lines||r.draft)add(l);
 if(post){
  show('check',false);show('add',false);show('quick',false);
  for(const e of $('lines').querySelectorAll('input,button'))e.disabled=true;
  const moves=check(await db.from('movements').select('id,void').like('batch_key','BOMA-TICKET:'+t.id+':%'));
  msg('Posted by '+stockLabel(post.confirmed_by)+'. '+moves.length+' movements. '+(moves.some(m=>m.void)?'Voided movements present. Check history.':''));return
 }
 msg('Pending. Verify the items before posting. The original slip will stay on file.')
}
function validate(final){
 const delivery=kind==='Delivery',ref=$('ref').value.trim(),lines=getLines();
 if(!ref||!$('date').value||$('date').value>sa()||(delivery&&(!$('supplier').value.trim()||norm(ref).length<3))||(!delivery&&$('from').value===$('to').value))
  throw {code:'P0001',message:'Check the date, reference, supplier or transfer locations.'};
 if((final&&!lines.length)||lines.some(l=>!l.product||l.qty<=0||l.factor<1||!Number.isInteger(l.factor)||(l.factor>1&&!Number.isInteger(l.qty))||l.cost<0)||new Set(lines.map(l=>l.product)).size!==lines.length)
  throw {code:'P0001',message:'Check each product, quantity and pack size. Combine repeated products and remove empty rows.'};
 if(!final&&!lines.length&&!photo)throw {code:'P0001',message:'Add a photo or an item.'};
 return lines
}
async function save(lines){
 if(current)return;
 const d=kind==='Delivery',ref=$('ref').value.trim();
 const entry={kind,day:$('date').value,supplier:d?$('supplier').value.trim():'',reference:ref,origin:d?null:$('from').value,destination:$('to').value,
  amount:d&&$('amount').value!==''?Number($('amount').value):null,channel:'Website',draft:lines};
 if(photo)entry.photo='\\x'+Array.from(atob(photo),c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('');
 const rec=check(await db.from('stock_tickets').insert(entry).select('id').single());
 current={...entry,id:rec.id};$('header').disabled=true;show('save',false);dirty=false
}
$('save').onclick=guard(async()=>{await save(validate(false));home();msg('Pending. Stock has not changed.');await refresh()});
$('check').onclick=guard(async()=>{
 const rows=validate(true),to=$('to').value,from=kind==='Transfer'?$('from').value:null;
 const prev=check(await db.from('movements').select('product_id,from_place,qty,id').eq('day',$('date').value).eq('to_place',to).eq('type',kind).eq('void',false).in('product_id',rows.map(l=>l.product)));
 const balances=check(await db.from('stock_now').select('product_id,place_id,balance').in('place_id',from?[from,to]:[to]).in('product_id',rows.map(l=>l.product)));
 const warnings=[],details=[];
 for(const l of rows){
  const p=product(l.product),q=l.qty*l.factor,stock=id=>Number(balances.find(s=>s.place_id===id&&s.product_id===p.id)?.balance||0);
  if(from&&stock(from)<q)throw {code:'P0001',message:p.name+' has only '+stock(from)+' '+p.unit+' at '+name(from)+'. Check the count and pack size.'};
  for(const m of prev.filter(m=>m.from_place===from&&m.product_id===p.id&&Number(m.qty)===q))warnings.push(p.name+' matches movement '+m.id);
  details.push(p.name+' ('+p.id+') · '+q+' '+p.unit+'\n'+(from?name(from)+' '+stock(from)+' → '+(stock(from)-q)+'    ':'')+name(to)+' '+stock(to)+' → '+(stock(to)+q))
 }
 $('summary').textContent=[$('ref').value, ...details,$('warning').textContent,...warnings].filter(Boolean).join('\n\n');
 $('overlap').checked=$('confirmed').checked=false;show('overlapLabel',warnings.length>0);
 $('statement').textContent=from?'I checked the dispatch, locations and quantities.':'I checked the goods received, location and quantities.';
 msg('');reviewing=true;show('review');$('review').scrollIntoView()
});
$('amend').onclick=clearReview;
$('post').onclick=guard(async()=>{
 if(!$('confirmed').checked||(!$('overlapLabel').hidden&&!$('overlap').checked)){msg('Confirm the checks first.',true);return}
 const rows=validate(true);await save(rows);
 const id=current.id,ref=current.reference;
 check(await db.from('stock_ticket_posts').insert({ticket:id,channel:'Website',lines:rows,overlap_reviewed:$('overlap').checked}));
 const result=check(await db.from('movements').select('id,product_id,qty,void').like('batch_key','BOMA-TICKET:'+id+':%'));
 const verified=result.length===rows.length&&rows.every(l=>result.some(m=>!m.void&&m.product_id===l.product&&Math.abs(Number(m.qty)-l.qty*l.factor)<1e-7));
 home();msg(verified?ref+' posted. Verified '+rows.length+' stock movements.':ref+' was submitted. Check the register before retrying.',!verified);await refresh()
});

$('file').onchange=guard(async()=>{
 const file=$('file').files[0];photo=null;displayPhoto();if(!file)return;
 try{
  const image=await createImageBitmap(file);
  const c=document.createElement('canvas'),ratio=Math.min(1,2200/Math.max(image.width,image.height));
  c.width=Math.round(image.width*ratio);c.height=Math.round(image.height*ratio);const cx=c.getContext('2d');
  cx.fillStyle='#fff';cx.fillRect(0,0,c.width,c.height);cx.drawImage(image,0,0,c.width,c.height);image.close();
  for(const q of [.88,.75,.58,.42]){const data=c.toDataURL('image/jpeg',q).split(',')[1];if(data&&data.length<=2000000){photo=data;break}}
  if(!photo)throw Error();displayPhoto();msg('Check the photo. Read it now or save it for review.')
 }catch{msg('Use a smaller JPEG or PNG photo.',true)}
});
$('photo').onclick=()=>$('photo').classList.toggle('large');
$('read').onclick=guard(async()=>{
 let worker;
 try{
  $('progress').textContent='Reading…';await $('photo').decode();
  let words='';
  if(window.TextDetector)try{words=(await new TextDetector().detect($('photo'))).map(r=>r.rawValue).join('\n')}catch{}
  if(!words.trim()){
   const base=location.origin+'/stock/reader/';
   if(!window.Tesseract)await new Promise((resolve,reject)=>{const s=make('script','');s.onload=resolve;s.onerror=reject;s.src=base+'tesseract.min.js';document.head.append(s)});
   worker=await Tesseract.createWorker('eng',1,{workerPath:base+'worker.min.js',workerBlobURL:false,corePath:base+'tesseract-core-lstm.js',langPath:base.slice(0,-1),gzip:false,logger:m=>{if(m.status==='recognizing text')$('progress').textContent='Reading '+Math.round(m.progress*100)+'%'}});
   words=(await worker.recognize($('photo'))).data.text
  }
  $('words').value=words;$('quick').open=true;$('progress').textContent='Check the text, then suggest items.';
 }catch{$('progress').textContent='Reader unavailable. Paste text, add items, or save the photo pending.'}
 finally{if(worker)await worker.terminate()}
});
$('suggest').onclick=()=>{
 const rest=[];let count=0;
 for(const line of $('words').value.split(/\n/).map(s=>s.trim()).filter(Boolean)){
  const m=line.match(/^(\d{1,4})\s*(?:[x×]\s*(\d{1,4})\s+|\s+)(.+)$/i);
  if(!m){rest.push(line);continue}
  let text=m[3].replace(/\s+R?\s*\d+[,.]\d\d$/i,'').trim(),p=suggestProduct(text);
  if(!p||getLines().some(l=>l.product===p.id)||!Number(m[1])){rest.push(line);continue}
  if(['shot','stick','glass'].includes(p.unit)&&!p.units_per_pack&&!m[2]){rest.push(line+' (check bottle or pack size)');continue}
  const cost=m[3].match(/\s+R?\s*(\d+[,.]\d\d)$/i);
  add({product:p.id,qty:Number(m[1]),factor:Number(m[2])||(['shot','stick','glass'].includes(p.unit)?p.units_per_pack:1)||1,cost:cost?Number(cost[1].replace(',','.')):null});count++
 }
 dirty=true;$('readout').textContent=count+' suggested. Check all quantities, units and prices.'+(rest.length?'\nUnmatched lines to review:\n'+rest.join('\n'):'')
};
$('editor').oninput=()=>dirty=true;
$('amount').oninput=subtotal;
$('add').onclick=()=>{dirty=true;add().focus()};
$('newD').onclick=()=>{if(!busy&&canLeave())reset('Delivery')};$('newT').onclick=()=>{if(!busy&&canLeave())reset('Transfer')};
$('close').onclick=()=>{if(canLeave()){home();msg('');guard(refresh)()}};
$('back').onclick=()=>{if(!busy&&canLeave()){dirty=false;section.navigate('live')}};
$('refresh').onclick=guard(async()=>{msg('');await refresh()});$('find').oninput=paint;
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
try{
 $('help').textContent='Loading stock…';
 [products,places]=await Promise.all([pages(()=>db.from('products').select('id,name,size,unit,units_per_pack').eq('active',true).order('name').order('id')),db.from('places').select('id,name').order('sort').then(check)]);
 for(const p of places)for(const key of ['to','from'])$(key).add(new Option(p.name,p.id));
 await refresh();show('workspace');$('help').textContent='Search the register before entering a slip. Only posted entries update stock.';
 setInterval(()=>{if(!document.hidden&&!busy&&!$('inbox').hidden)refresh().catch(()=>msg('Register could not refresh. Check the connection.',true))},30000)
}catch{msg('Stock register unavailable. Check your editor login and reload.',true)}
})();