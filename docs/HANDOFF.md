# Handoff, 2026-12-23

The game is finished and online at https://kakaoninja.github.io/mahjong-mobile/.
Read `DESIGN.md` for the rules; this file only covers what is open.

## State

- Work packages 1 to 7 of `ORCHESTRATION.md` are built, reviewed, committed and pushed to `main` of the public
  repository `kakaoninja/mahjong-mobile`. GitHub Pages is enabled with GitHub Actions as its source.
- `main` is deployed. 122 unit and 54 browser tests pass, locally and on GitHub.
- The live check script below passed at phone and desktop size.
- The build job stays on `ubuntu-24.04`, because Playwright 1.56 does not support Ubuntu 26.04 (`ubuntu-latest`).

## Open

- Try it on a real phone: installing it, touch feel, and the time to generate a Hard deal
  (worst case 438 ms on the desktop).

## Not obvious from the code

- User request on 2026-12-23: matching stones glide to the holder before they fade. It is in `DESIGN.md`.
- Pairing a face-up stone with the holder leaves an unrelated flipped stone open. The action table does not say; this was the agent's reading.
- `Haku` is a blank stone in the chosen artwork, and was kept that way.
- On wide, low windows the height limits the stone size: about 66 px wide at 1280x800, against about 70 px at 390x844.
- The app looks for a new version when it is opened or comes back into view. A new version takes over at once and
  reloads the page; the running game is restored from its save. Copies from before this change need opening twice.
- The user wants haiku subagents for implementation, and questions instead of repeated workarounds when something is truly blocked.

## Live check script

```js
import { createRequire } from 'module';
const { chromium } = createRequire(process.env.REPO + '/package.json') /* REPO = absolute path of this repository */('@playwright/test');
const url='https://kakaoninja.github.io/mahjong-mobile/';
const b=await chromium.launch();
const run=async(name,o)=>{
  const c=await b.newContext(o); const p=await c.newPage(); const errs=[]; const foreign=new Set();
  c.on('request',r=>{ if(!r.url().startsWith(url)) foreign.add(r.url()); });
  p.on('pageerror',e=>errs.push(e.message));
  await p.goto(url); await p.evaluate(()=>navigator.serviceWorker.ready);
  const cdp=await c.newCDPSession(p); const inst=await cdp.send('Page.getInstallabilityErrors');
  await c.setOffline(true);
  const q=await c.newPage(); q.on('pageerror',e=>errs.push(e.message));
  await q.goto(url); await q.getByRole('button',{name:'Hard'}).click();
  await q.waitForFunction(()=>document.querySelectorAll('.stone[data-place]').length===100);
  await q.waitForFunction(()=>[...document.querySelectorAll('.stone[data-side=face] img')].every(i=>i.naturalWidth>0));
  const [a,x]=await q.evaluate(()=>JSON.parse(localStorage['mahjong.game']).deal.solution.slice(0, 2));
  const tap=s=>o.hasTouch?q.locator(`[data-stone="${s}"]`).tap():q.locator(`[data-stone="${s}"]`).click();
  if(await q.locator(`[data-stone="${a}"]`).getAttribute('data-side')==='back') await tap(a);
  await tap(a); await q.waitForSelector(`[data-stone="${a}"][data-place=holder]`); await q.waitForTimeout(300);
  await tap(x); await q.waitForFunction(()=>document.querySelectorAll('.stone').length===98);
  await q.reload(); await q.waitForFunction(()=>document.querySelectorAll('.stone[data-place]').length===98);
  await q.screenshot({path:`live-${name}.png`});
  console.log(name,'offline play + reload OK; installability errors:',JSON.stringify(inst.installabilityErrors),'page errors:',errs.length,'foreign requests:',foreign.size);
};
await Promise.all([run('phone',{viewport:{width:390,height:844},hasTouch:true,isMobile:true}),run('desktop',{viewport:{width:1280,height:800}})]);
await b.close();
```
