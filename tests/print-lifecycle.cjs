'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
const script = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>')).split('// ── Init ──')[0];
function fixture() {
  const nodes = new Map();
  const windows = [];
  let blocked = false;
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, { value:'', validity:{badInput:false}, textContent:'', innerHTML:'',
      style:{}, hidden:true, focus(){}, classList:{entries:new Set(), add(v){this.entries.add(v)},
      remove(v){this.entries.delete(v)}, contains(v){return this.entries.has(v)}} });
    return nodes.get(id);
  };
  const fields = {'l-invoice':'L-FAKE','l-date':'2026-01-01','l-client':'Example client',
    'ldesc-L1':'Fictional work','lnos-L1':'1','llen-L1':'2','ltype-L1':'rft','lrate-L1':'10',
    'm-invoice':'M-FAKE','m-date':'2026-01-01','m-client':'Sample client',
    'mdesc-M1':'Fictional materials','mqty-M1':'2','munit-M1':'pcs','mrate-M1':'5'};
  for (const [id,v] of Object.entries(fields)) node(id).value=v;
  const open = () => {
    if (blocked) return null;
    const w = { renders:[], prints:0, closed:false, handlers:[], focus(){},
      document:{readyState:'loading',write(s){w.renders.push(s)},close(){}},
      addEventListener(name, fn){if(name==='load') this.handlers.push(fn)},
      print(){this.prints++}, close(){this.closed=true},
      loaded(){this.document.readyState='complete';this.handlers.forEach(fn=>fn())} };
    windows.push(w); return w;
  };
  const ctx=vm.createContext({document:{getElementById:node},window:{open},console,setTimeout(fn){fn()}});
  vm.runInContext(script,ctx);
  const run = code => vm.runInContext(code,ctx);
  run('lIds=["L1"];mIds=["M1"]');
  return {node,windows,run,block(){blocked=true}};
}
test('waits for popup document load, prints once and skips a closed popup',()=>{
  const f=fixture();
  f.run('printBill("labour")');
  const w=f.windows[0];
  assert.equal(w.renders.length,1);
  assert.match(w.renders[0],/L-FAKE/);
  assert.equal(w.prints,0);
  w.loaded();w.loaded();
  assert.equal(w.prints,1);
  f.run('printBill("material")');
  const second=f.windows[1];
  second.closed=true;second.loaded();
  assert.equal(second.prints,0);
});
test('closed preview and direct print do not leave reusable stale snapshots',()=>{
  const f=fixture();
  f.run('previewBill("labour");closeModal();doPrint()');
  assert.equal(f.windows.length,0);
  f.run('printBill("material");doPrint()');
  assert.equal(f.windows.length,1);
  assert.match(f.windows[0].renders[0],/M-FAKE/);
  assert.equal(f.node('modal-body').innerHTML,'');
});
test('blocked popup reports error on the bill that requested print, not other tab',()=>{
  const f=fixture();
  f.node('form-labour').style.display=''; // background tab, not the material preview
  f.run('previewBill("material")');
  f.block(); f.run('doPrint()');
  assert.match(f.node('m-bill-error').textContent,/allow the print popup/i);
  assert.equal(f.node('l-bill-error').textContent,'');
  assert.equal(f.node('modal').classList.contains('open'),false);
});
