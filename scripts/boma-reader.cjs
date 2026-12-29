// Optional on-device OCR. Verify every asset before making it available to the browser.
// Only static assets are fetched here. No receipt data is sent to a reader service.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const dir=path.join(process.cwd(),'out','stock','reader');
const assets=[
 ['tesseract.js@7.0.0/dist/tesseract.min.js','000c27d9cd0def655f77b36c72a389c0ab13793aa31cb4d7aab56d09c0afbc7e'],
 ['tesseract.js@7.0.0/dist/worker.min.js','576b7df7e3393e137e51849357c9adb53fe7ac1bb69bfa06cf3d61520f182c6d'],
 ['tesseract.js-core@7.0.0/tesseract-core-lstm.js','6510efc4e8b45c5465df30679b9911ffe0071cd2ee982fa064e6f5136ef2de85'],
 ['tesseract.js-core@7.0.0/tesseract-core-lstm.wasm','66b17df6e20c5329a17ffa9c202a47eaa3e32500b253d4c7f38e7f2bc01457c3'],
 ['eng.traineddata','7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2']
];
async function asset([file,hash]){
 const urls=file==='eng.traineddata'?
 ['https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/4.1.0/eng.traineddata','https://cdn.jsdelivr.net/gh/tesseract-ocr/tessdata_fast@main/eng.traineddata']:
 ['https://cdn.jsdelivr.net/npm/'+file,'https://unpkg.com/'+file];
 for(const url of urls){
  try{
   const response=await fetch(url,{signal:AbortSignal.timeout(15000)});
   if(!response.ok)continue;
   const b=Buffer.from(await response.arrayBuffer());
   if(createHash('sha256').update(b).digest('hex')===hash)return [path.basename(file),b];
  }catch{}
 }
 throw Error('OCR asset unavailable: '+file);
}
Promise.all(assets.map(asset)).then(files=>{
 fs.mkdirSync(dir,{recursive:true});
 for(const [name,bytes] of files)fs.writeFileSync(path.join(dir,name),bytes);
 console.log('On-device stock slip reader ready.');
}).catch(e=>console.warn(e.message,'Manual entry, native reading and pending photos remain available.'));
