import {mkdir, copyFile, cp, writeFile} from 'node:fs/promises';
// Explicit public-file allowlist: server source and credentials never enter Pages.
await mkdir('dist',{recursive:true});
for (const file of ['index.html','orders.html','order.html','products.html','product.html']) await copyFile(file,`dist/${file}`);
for (const dir of ['js','css']) await cp(dir,`dist/${dir}`,{recursive:true});
await writeFile('dist/.nojekyll','');
console.log('Dashboard built in dist. Deploy the Worker separately.');
