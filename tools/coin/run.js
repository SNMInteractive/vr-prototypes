// node tools/coin/run.js  (three 0.170 unpacked at THREE_DIR, default /tmp/three/package) -> 03-ape-gore-playground/assets/coin.glb
const OUT = require('path').join(__dirname, '../../03-ape-gore-playground/assets/coin.glb');
const { chromium } = require('playwright'); const fs=require('fs'),path=require('path');
(async()=>{const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});const p=await b.newPage();
p.on('pageerror',e=>console.log('ERR',e.message));
await p.route('**/*',r=>{const u=new URL(r.request().url());let f=u.host==='cdn.jsdelivr.net'?path.join(process.env.THREE_DIR||'/tmp/three/package',u.pathname.replace('/npm/three@0.170.0/','')):path.join(__dirname,u.pathname==='/coin.glb'?'coin-shady.glb':u.pathname);
if(!fs.existsSync(f))return r.fulfill({status:404,body:''});r.fulfill({status:200,body:fs.readFileSync(f),contentType:f.endsWith('.js')?'text/javascript':f.endsWith('.html')?'text/html':'application/octet-stream'});});
await p.goto('http://x.test/build.html');await p.waitForFunction(()=>window.out||window.err,null,{timeout:60000});
const e=await p.evaluate(()=>window.err); if(e) console.log(e); else { fs.writeFileSync(OUT,Buffer.from(await p.evaluate(()=>window.out),'base64')); console.log('ok', fs.statSync(OUT).size);} await b.close();})();
