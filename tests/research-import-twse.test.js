'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const script=path.join(__dirname,'../scripts/research-import-twse.py');
function fixture(t) {
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'mv-twse-import-'));
  t.after(()=>fs.rmSync(d,{recursive:true,force:true}));
  const write=(name,x)=>fs.writeFileSync(path.join(d,name),JSON.stringify(x));
  const read=name=>JSON.parse(fs.readFileSync(path.join(d,name)));
  for(const year of [2020,2021]) {
    write('calendar-'+year+'.json',{stat:'ok',date:year+'0101',fields:['Date','Description'],data:[]});
    for(let m=1;m<=(year===2020?12:3);m++){
      const stamp=year+String(m).padStart(2,'0'), idx=[],vol=[];
      for(let day=1;day<=new Date(Date.UTC(year,m,0)).getUTCDate();day++){
        const date=new Date(Date.UTC(year,m-1,day));
        if([0,6].includes(date.getUTCDay()))continue;
        const key=date.toISOString().slice(0,10).replaceAll('-','/');
        idx.push([key,'1,000.00','1,020.00','990.00','1,010.00']);
        vol.push([key,'500,000','x','x','1,010.00','x']);
      }
      write('MI_5MINS_HIST-'+stamp+'.json',{stat:'OK',date:stamp+'01',fields:['Date','Opening Index','Highest Index','Lowest Index','Closing Index'],data:idx});
      write('FMTQIK-'+stamp+'.json',{stat:'OK',date:stamp+'01',fields:['Date','Trade Volume','Trade Value','Transaction','TAIEX','Change'],data:vol});
    }
  }
  const run=(out='prepared',args=[])=>spawnSync('python3',[script,d,path.join(d,out),'202001','202103','2021-01-04',...args],{encoding:'utf8'});
  return {d,write,read,run};
}
test('offline TWSE importer reconciles synthetic two-feed records and labels non-tradable proxy',t=>{
  const f=fixture(t), r=f.run();
  assert.equal(r.status,0,r.stderr);
  const m=JSON.parse(fs.readFileSync(path.join(f.d,'prepared/manifest.json')));
  const p=JSON.parse(fs.readFileSync(path.join(f.d,'prepared/source-hashes.json')));
  assert.equal(m.assets[0].instrumentType,'non-tradable-index');
  assert.equal(m.assets[0].volumeBasis,'market-wide-share-volume-proxy');
  assert.equal(m.asOf,'2021-04-01');
  assert.equal(Object.keys(p.rawSha256).length,32);
  assert.ok(p.rows>300);
  assert.equal(f.run().status,1); // cannot overwrite frozen snapshot
});
test('offline importer rejects index close mismatch and missing session without evidence',t=>{
  const f=fixture(t), name='FMTQIK-202001.json', v=f.read(name);
  v.data[0][4]='1,011.00';f.write(name,v);
  assert.match(f.run().stderr,/Index close mismatch/);
  v.data.shift();f.write(name,v);
  const idx=f.read('MI_5MINS_HIST-202001.json');
  const removed=idx.data.shift()[0].replaceAll('/','-');
  f.write('MI_5MINS_HIST-202001.json',idx);
  assert.match(f.run().stderr,/Calendar mismatch/);
  f.write('closures.json',[{date:removed,source:'https://example.invalid/synthetic-closure-fixture'}]);
  assert.equal(f.run('prepared',['--extra-closures',path.join(f.d,'closures.json')]).status,0);
});
