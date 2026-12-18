import fs from 'node:fs/promises';
// SmartDuke Technologies, Indian Government Schemes Dataset 2026, CC BY 4.0.
// https://huggingface.co/datasets/smartduketech/indian-government-schemes-2025
const url='https://huggingface.co/datasets/smartduketech/indian-government-schemes-2025/resolve/main/Schemes.csv';
const response=await fetch(url,{signal:AbortSignal.timeout(90000)});
if(!response.ok) throw new Error('Dataset download HTTP '+response.status);
const csv=await response.text();
const rows=[];let row=[],field='',quoted=false;
for(let i=0;i<csv.length;i++){const c=csv[i];if(c==='"'){if(quoted&&csv[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}else if(!quoted&&c===','){row.push(field);field='';}else if(!quoted&&c==='\n'){row.push(field.replace(/\r$/,''));rows.push(row);row=[];field='';}else field+=c;}
if(field||row.length){row.push(field);rows.push(row);}
if(quoted) throw new Error('Invalid CSV quoting');
const header=rows.shift().map(s=>s.replace(/^\uFEFF/,''));
for(const key of ['slug','name','state','official_url']) if(!header.includes(key)) throw new Error('Missing column '+key);
const seen=new Set();const out=[];
for(const values of rows){if(values.length!==header.length)continue;const r=Object.fromEntries(header.map((k,i)=>[k,values[i]]));if(!r.name||!r.state||!/^[a-z0-9][a-z0-9-]*$/i.test(r.slug)||seen.has(r.slug))continue;let u;try{u=new URL(r.official_url)}catch{continue}if(u.protocol!=='https:'||!['myscheme.gov.in','www.myscheme.gov.in'].includes(u.hostname))continue;seen.add(r.slug);out.push({'Scheme Slug':r.slug,'Scheme Name':r.name,'Level':r.state==='Central'?'Central Government':'State / UT Government','State / UT / Ministry':r.state==='Central'?(r.ministry||'Central Government'):r.state,'Tags / Categories':r.category,'Description':r.description,'Eligibility Criteria':r.eligibility_text,'Benefits':r.benefits,'Documents Required':r.documents_required,'Application Process':r.application_process});}
if(out.length<1000)throw new Error('Insufficient valid unique records: '+out.length);
await fs.writeFile('backend/data/bulk-schemes.json.tmp',JSON.stringify(out));await fs.rename('backend/data/bulk-schemes.json.tmp','backend/data/bulk-schemes.json');
console.log(JSON.stringify({uniqueSchemes:out.length,madhyaPradesh:out.filter(r=>r['State / UT / Ministry']==='Madhya Pradesh').length,source:url}));
