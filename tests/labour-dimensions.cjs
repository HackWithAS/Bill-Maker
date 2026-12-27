'use strict';
// Synthetic DOM/print popup adapters exercise the exact legacy page entrypoints.
// This validates calculated and printed cell content, not physical PDF layout.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
const script = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'))
  .split('// ── Init ──')[0];
function fixture(row, expected) {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id, {value:'',validity:{badInput:false},
      textContent:'',innerHTML:'',hidden:true,style:{},focus(){},
      classList:{classes:new Set(),add(v){this.classes.add(v)},remove(v){this.classes.delete(v)},
        contains(v){return this.classes.has(v)}}});
    return elements.get(id);
  }
  for(const [id,value] of Object.entries({'l-invoice':'TEST-001','l-date':'2026-01-01',
    'l-client':'Synthetic client','ldesc-L1':'Synthetic work','lnos-L1':'1','llen-L1':'2',
    'lht-L1':'3','ldepth-L1':'4','lrate-L1':'10','ltype-L1':'sqft',...row}))element(id).value=value;
  const printed=[];
  const sandbox={document:{getElementById:element},console,
    window:{open(){return {document:{write(s){printed.push(s)},close(){}},focus(){},print(){}}}},
    setTimeout(fn){fn()}};
  const context=vm.createContext(sandbox);vm.runInContext(script,context);
  const run=code=>vm.runInContext(code,context);
  run('lIds=["L1"];calcL("L1");previewBill("labour")');
  assert.equal(element('l-total-display').textContent,expected.total);
  const preview=element('modal-body').innerHTML;
  assert.ok(element('modal').classList.contains('open'));
  const check=markup=>{
    const tr=markup.match(/<tbody><tr>(.*?)<\/tr><\/tbody>/s)[1];
    const cells=[...tr.matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map(m=>m[1]);
    assert.equal(cells.length,8,'keep the existing eight invoice columns');
    assert.equal(cells[3],expected.dimension,'length and all billed dimensions must be printed');
    assert.equal(cells[5],expected.quantity);
    assert.equal(cells[7],'<strong>'+expected.total+'</strong>');
  };
  check(preview);
  run('doPrint();closeModal();printBill("labour")');
  assert.equal(printed.length,2);
  printed.forEach(check);
}
const cases=[
 ['square-foot',{},{dimension:'2<br><small>H/W: 3</small>',quantity:'64.56 sqft',total:'₹645.60'}],
 ['cubic-foot',{'ltype-L1':'cft'},{dimension:'2<br><small>W: 3<br>D: 4</small>',quantity:'24 cft',total:'₹240'}],
 ['running-foot',{'ltype-L1':'rft'},{dimension:'2',quantity:'6.56 rft',total:'₹65.60'}],
 ['small precise width',{'lht-L1':'1e-7','lrate-L1':'1e7'},
   {dimension:'2<br><small>H/W: 0.0000001</small>',quantity:'0.000002152 sqft',total:'₹21.52'}],
];
let failures=0;
for(const [name,row,expected] of cases){
  try{fixture(row,expected);console.log('PASS',name)}catch(e){failures++;console.error('FAIL',name,e.message)}
}
if(failures)process.exitCode=1;
else console.log('4/4 labour dimension preview and print scenarios passed');
