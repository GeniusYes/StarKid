// Встраивает стили Tailwind прямо в index.html приложения, чтобы оно открывалось без интернета.
// На сайте (GitHub Pages) остаётся CDN Tailwind, в APK и в обновлениях — готовый CSS.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const file = process.argv[2];
const tmp = fs.mkdtempSync('/tmp/tw-');
fs.writeFileSync(path.join(tmp, 'in.css'), '@tailwind base;@tailwind components;@tailwind utilities;');
fs.writeFileSync(path.join(tmp, 'tailwind.config.js'), `module.exports={content:[${JSON.stringify(path.resolve(file))}]}`);
execFileSync(path.resolve('node_modules/.bin/tailwindcss'), ['-c', path.join(tmp, 'tailwind.config.js'), '-i', path.join(tmp, 'in.css'), '-o', path.join(tmp, 'out.css'), '--minify'], { stdio: 'inherit' });
const css = fs.readFileSync(path.join(tmp, 'out.css'), 'utf8');
let html = fs.readFileSync(file, 'utf8');
const tag = '<script src="https://cdn.tailwindcss.com"></script>';
if (!html.includes(tag)) throw new Error('Tailwind CDN tag not found');
html = html.replace(tag, () => '<style>' + css + '</style>');
fs.writeFileSync(file, html);
console.log('Tailwind inlined:', css.length, 'bytes');
