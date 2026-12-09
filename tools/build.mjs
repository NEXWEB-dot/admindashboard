import {mkdir, copyFile, cp, writeFile} from 'node:fs/promises';

// Explicit public-file allowlist: server source and credentials never enter static dist/.
await mkdir('dist', {recursive: true});
for (const file of ['index.html', 'orders.html', 'order.html', 'products.html', 'product.html']) {
  await copyFile(file, `dist/${file}`);
}
for (const dir of ['js', 'css']) {
  await cp(dir, `dist/${dir}`, {recursive: true});
}
await writeFile('dist/_routes.json', JSON.stringify({version: 1, include: ['/api/*'], exclude: []}));
await writeFile('dist/_headers', [
  '/*',
  '  X-Content-Type-Options: nosniff',
  '  X-Frame-Options: DENY',
  "  Content-Security-Policy: default-src 'self'; img-src 'self' https://anraaf.com data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'",
  '',
].join('\n'));
await writeFile('dist/.nojekyll', '');
console.log('Standalone dashboard + API routes built in dist/. Pages deploys functions/ alongside it.');
