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
    window:{open(){return {document:{readyState:"complete",write(s){printed.push(s)},close(){}},addEventListener(){},focus(){},print(){}}}},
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

// Simulate the browser's actual replacement of the dimension cells:
// assigning innerHTML removes old inputs and creates fresh value fields.
function measurementModeDraft() {
  const elements = new Map();
  const make = (value='') => ({value, validity:{badInput:false}, textContent:'',
    innerHTML:'', hidden:true, style:{}, focus(){},
    classList:{classes:new Set(),add(v){this.classes.add(v)},remove(v){this.classes.delete(v)},
      contains(v){return this.classes.has(v)}}});
  const element = id => elements.get(id) ?? null;
  const header = {'l-invoice':'TEST-MODES','l-date':'2026-01-01','l-client':'Fictional client',
    'ldesc-L1':'Synthetic work','lnos-L1':'1','llen-L1':'2','lht-L1':'3',
    'ldepth-L1':'4','lrate-L1':'10','ltype-L1':'cft'};
  for (const [key,value] of Object.entries(header)) elements.set(key,make(value));
  for (const id of ['l-bill-error','l-total-display','l-words-display','l-item-count',
    'ltot-L1','lamt-L1','modal','modal-body']) elements.set(id,make());
  const cell = {dataset:{}};
  Object.defineProperty(cell,'innerHTML',{set(markup){
    for (const id of ['lht-L1','ldepth-L1']) {
      elements.delete(id);
      if (markup.includes('id="'+id+'"')) elements.set(id,make());
    }
  }});
  elements.set('lhtcell-L1',cell);
  const printed=[];
  const sandbox={document:{getElementById:element},console,
    window:{open(){return {document:{readyState:"complete",write(s){printed.push(s)},close(){}},addEventListener(){},focus(){},print(){}}}},
    setTimeout(fn){fn()}};
  const context=vm.createContext(sandbox);vm.runInContext(script,context);
  const run=code=>vm.runInContext(code,context);
  const choose=type=>{element('ltype-L1').value=type;run('onTypeChange("L1")')};
  const total=()=>element('l-total-display').textContent;
  run('lIds=["L1"];calcL("L1")');
  assert.equal(total(),'₹240');
  choose('rft');
  assert.equal(total(),'₹65.60');
  assert.equal(element('lht-L1'),null);
  assert.equal(element('ldepth-L1'),null);
  run('previewBill("labour");doPrint();closeModal()');
  const printedCells=markup=>[...markup.match(/<tbody><tr>(.*?)<\/tr><\/tbody>/s)[1].matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map(m=>m[1]);
  assert.equal(printedCells(printed[0])[3],'2');
  choose('cft');
  assert.equal(element('lht-L1').value,'3','restore previously visible width after RFT');
  assert.equal(element('ldepth-L1').value,'4','restore previously visible depth after RFT');
  assert.equal(total(),'₹240');
  choose('sqft');
  assert.equal(total(),'₹645.60');
  assert.equal(element('ldepth-L1'),null);
  element('lht-L1').value='5';
  choose('cft');
  assert.equal(element('lht-L1').value,'5');
  assert.equal(element('ldepth-L1').value,'4');
  assert.equal(total(),'₹400');
  run('previewBill("labour");doPrint();closeModal()');
  assert.equal(printedCells(printed[1])[3],'2<br><small>W: 5<br>D: 4</small>');
  element('ldepth-L1').value='';
  choose('rft');
  choose('cft');
  assert.equal(element('ldepth-L1').value,'','do not revive an explicitly cleared dimension');
  run('previewBill("labour")');
  assert.equal(element('modal').classList.contains('open'),false);
  assert.match(element('l-bill-error').textContent,/positive depth/);
}
try {measurementModeDraft();console.log('PASS measurement mode draft and print consistency')}
catch(e){failures++;console.error('FAIL measurement mode draft',e.message)}

if(failures)process.exitCode=1;
else console.log('5/5 labour dimension preview, mode switching and print scenarios passed');
