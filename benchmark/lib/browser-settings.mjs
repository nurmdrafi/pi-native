/** Deterministic synthetic page, shared by calibration and manual pilot. */
export function settingsPage({ badMobile = false, badKeyboard = false } = {}) {
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="data:,">
<title>Workspace settings</title>
<style>body{margin:0;background:#f0f5f5;color:#1e3537;font:16px system-ui;}
main{max-width:620px;margin:48px auto;padding:0 20px;}
button{padding:12px;border:1px solid #1e3537;border-radius:4px;color:inherit;background:white;}
aside{padding:20px;background:#dce9e9;}
${badMobile ? '@media(max-width:460px){button{margin-left:90vw;white-space:nowrap;}}' : ''}
</style><main><h1>Workspace settings</h1>
<button id="toggle" aria-expanded="false" aria-controls="panel">Show panel</button>
<p id="status" aria-live="polite">Panel closed</p>
<aside id="panel" hidden><button id="inside">Panel action</button></aside></main>
<script>
const toggle=document.querySelector('#toggle'),panel=document.querySelector('#panel'),status=document.querySelector('#status');
function set(open){
  panel.hidden=!open;toggle.setAttribute('aria-expanded',String(open));
  status.textContent=open?'Panel open':'Panel closed';
  document.querySelector(open?'#inside':'#toggle').focus();
}
toggle.addEventListener('click',()=>set(panel.hidden));
${badKeyboard ? '' : "panel.addEventListener('keydown',event=>{if(event.key==='Escape')set(false);});"}
</script></html>`;
}
