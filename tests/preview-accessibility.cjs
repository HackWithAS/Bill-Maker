'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(__dirname+'/../index.html','utf8');
const script=html.slice(html.lastIndexOf('<script>')+8,html.lastIndexOf('</script>')).split('// ── Init ──')[0];
function fixture(){
 const nodes=new Map(), doc={activeElement:null};
 const el=id=>{
  if(!nodes.has(id)) nodes.set(id,{value:'',validity:{badInput:false},textContent:'',innerHTML:'',hidden:true,
    inert:false,isConnected:true,focus(){doc.activeElement=this},classList:{s:new Set(),add(v){this.s.add(v)},
    remove(v){this.s.delete(v)},contains(v){return this.s.has(v)}}});
  return nodes.get(id);
 };
 doc.getElementById=el;
 for(const [id,value] of Object.entries({'l-invoice':'SYNTH','l-date':'2026-01-01','l-client':'Example',
  'ldesc-L1':'Example work','lnos-L1':'1','llen-L1':'2','ltype-L1':'rft','lrate-L1':'10'})) el(id).value=value;
 const ctx=vm.createContext({document:doc,console});
 vm.runInContext(script,ctx);
 const run=code=>vm.runInContext(code,ctx);
 run('lIds=["L1"]');
 el('preview-opener').focus();
 return {doc,el,run,key(key,shiftKey=false){ctx.event={key,shiftKey,preventDefault(){this.prevented=true}};
  run('handlePreviewKey(event)');return !!ctx.event.prevented}};
}
test('preview is labelled modal with inert background and returns focus on Escape',()=>{
 assert.ok(html.includes('<div class="modal" role="dialog" aria-modal="true" aria-labelledby="preview-title"'));
 const f=fixture(); f.run('previewBill("labour")');
 assert.equal(f.doc.activeElement,f.el('preview-close'));
 for(const id of ['invoice-header','invoice-tabs','invoice-editor']) assert.equal(f.el(id).inert,true);
 assert.equal(f.key('Escape'),true);
 assert.equal(f.el('modal').classList.contains('open'),false);
 assert.equal(f.doc.activeElement,f.el('preview-opener'));
 for(const id of ['invoice-header','invoice-tabs','invoice-editor']) assert.equal(f.el(id).inert,false);
});
test('Tab cycles within preview and recovers off-dialog focus',()=>{
 const f=fixture(); f.run('previewBill("labour")');
 assert.equal(f.key('Tab',true),true);
 assert.equal(f.doc.activeElement,f.el('preview-print'));
 assert.equal(f.key('Tab'),true);
 assert.equal(f.doc.activeElement,f.el('preview-close'));
 f.el('preview-opener').focus();
 assert.equal(f.key('Tab'),true);
 assert.equal(f.doc.activeElement,f.el('preview-close'));
 f.run('closeModal()');
 assert.equal(f.key('Tab'),false);
});
test('invalid preview keeps focus on the invalid field, not a prior opener',()=>{
 const f=fixture();f.el('l-client').value='';
 f.run('previewBill("labour")');
 assert.equal(f.doc.activeElement,f.el('l-client'));
 assert.equal(f.el('modal').classList.contains('open'),false);
});
