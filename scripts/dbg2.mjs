import puppeteer from 'puppeteer-core';
const base='http://127.0.0.1:3100';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const p=await b.newPage(); await p.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2});
await p.goto(base+'/',{waitUntil:'networkidle2'});
await p.evaluate(async()=>{await fetch('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},credentials:'include',body:JSON.stringify({email:'manager@yard.demo',password:'yard2026'})});});
await p.goto(base+'/',{waitUntil:'networkidle2'}); await new Promise(r=>setTimeout(r,2000));
await p.click('.pg-bell button'); await new Promise(r=>setTimeout(r,600));
console.log(JSON.stringify(await p.evaluate(()=>{
  const el=document.querySelector('.pg-notif'); const cs=getComputedStyle(el); const r=el.getBoundingClientRect();
  const top=document.querySelector('.pg-topbar'); const tcs=top?getComputedStyle(top):null;
  return {cls:el.className, pos:cs.position, w:cs.width, left:cs.left, right:cs.right, rect:[r.left,r.right,r.width], dir:getComputedStyle(document.documentElement).direction, topbarTransform:tcs&&tcs.transform, topbarFilter:tcs&&tcs.backdropFilter};
}),null,1));
await b.close();
