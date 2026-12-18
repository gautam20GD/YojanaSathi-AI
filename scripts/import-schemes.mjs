import fs from 'node:fs/promises';
const url='https://raw.githubusercontent.com/Aryan-Pardeshi/gov-myscheme-dataset/main/gov_myscheme_data.json';
const response=await fetch(url,{signal:AbortSignal.timeout(60000)});
if(!response.ok) throw new Error('Dataset download HTTP '+response.status);
const rows=await response.json();
if(!Array.isArray(rows)||rows.length!==2066||rows.some(r=>!r['Scheme Name']||!r['Scheme Slug'])) throw new Error('Unexpected dataset format or count');
const slugs=new Set(rows.map(r=>r['Scheme Slug']));
console.log(JSON.stringify({rows:rows.length,uniqueSlugs:slugs.size,central:rows.filter(r=>r.Level==='Central Government').length,madhyaPradesh:rows.filter(r=>r['State / UT / Ministry']==='Madhya Pradesh').length}));
await fs.writeFile('backend/data/bulk-schemes.json',JSON.stringify(rows));
