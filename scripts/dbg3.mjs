import puppeteer from 'puppeteer-core';
const base='http://127.0.0.1:3100';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const p=await b.newPage(); await p.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2});
await p.goto(base+'/',{waitUntil:'networkidle2'});
await p.evaluate(async()=>{await fetch('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},credentials:'include',body:JSON.stringify({email:'manager@yard.demo',password:'yard2026'})});});
await p.goto(base+'/',{waitUntil:'networkidle2'}); await new Promise(r=>setTimeout(r,2000));
await p.click('.pg-bell button'); await new Promise(r=>setTimeout(r,600));
console.log(JSON.stringify(await p.evaluate(()=>{
  const out=[];
  for (const sh of document.styleSheets) {
    let rules; try { rules = sh.cssRules; } catch { continue; }
    const walk = (rs, media) => { for (const r of rs) {
      if (r.cssRules && r.conditionText !== undefined) walk(r.cssRules, r.conditionText);
      else if (r.selectorText && /\.pg-notif\b/.test(r.selectorText) && !/panel|head|list|item|kind|msg|time|empty|bell/.test(r.selectorText)) out.push((media?('@'+media+' '):'') + r.cssText.slice(0,220));
    } };
    walk(rules, '');
  }
  return out;
}),null,1));
await b.close();
