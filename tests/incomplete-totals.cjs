'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
const script = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>')).split('// ── Init ──')[0];
function fixture(type, prefix, valid, invalid, fixField, fixValue, expected) {
  const fields = new Map();
  function el(id) {
    if (!fields.has(id)) fields.set(id, {value:'', validity:{badInput:false}, textContent:'', hidden:true, focus(){}});
    return fields.get(id);
  }
  for (const [id,value] of Object.entries({...valid,...invalid})) el(id).value=value;
  const ctx=vm.createContext({document:{getElementById:el}, console});
  vm.runInContext(script,ctx);
  const run=code=>vm.runInContext(code,ctx);
  const update=()=>run(type === 'labour' ? 'updateLTotal()' : 'updateMTotal()');
  run(type === 'labour' ? 'lIds=["L1","L2","L3"]' : 'mIds=["M1","M2","M3"]');
  update();
  assert.equal(el(prefix+'-total-display').textContent,'—','do not display a partial subtotal as the bill total');
  assert.match(el(prefix+'-words-display').textContent,/complete.*item/i);
  assert.equal(el(prefix+'-item-count').textContent,1);
  el(fixField).value=fixValue;
  update();
  assert.equal(el(prefix+'-total-display').textContent,expected);
  assert.equal(el(prefix+'-item-count').textContent,2,'empty placeholder row is ignored');
  assert.doesNotMatch(el(prefix+'-words-display').textContent,/complete.*item/i);
}
test('material total remains hidden until invalid row is corrected',()=>fixture('material','m',{
  'mdesc-M1':'Fictional material','mqty-M1':'2','munit-M1':'pcs','mrate-M1':'10'
},{
  'mdesc-M2':'Fictional item','mqty-M2':'3','munit-M2':'pcs','mrate-M2':''
},'mrate-M2','4','₹32'));
test('labour total remains hidden until invalid row is corrected',()=>fixture('labour','l',{
  'ldesc-L1':'Fictional labour','lnos-L1':'1','llen-L1':'2','ltype-L1':'rft','lrate-L1':'10'
},{
  'ldesc-L2':'Fictional measurement','lnos-L2':'1','llen-L2':'2','ltype-L2':'cft','lht-L2':'3','ldepth-L2':'','lrate-L2':'10'
},'ldepth-L2','4','₹305.60'));

