import {readFileSync, writeFileSync} from 'node:fs';
const read = name => readFileSync(new URL('src/' + name, import.meta.url), 'utf8');
const page = read('page.html').replace(/<!-- embed:([.\w-]+) -->/g, (_,name)=>read(name));
if (/<!-- embed:/.test(page)) throw new Error('Unresolved asset');
writeFileSync(new URL('index.html',import.meta.url),page);
