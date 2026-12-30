// Copies the pages a public host should serve into site/. The API runs from api/ beside it.
// Murals, original artwork and tests stay out of the hosted copy.
import { cp, mkdir, readdir, rm } from 'node:fs/promises';
await rm('site', { recursive: true, force: true });
await mkdir('site/src', { recursive: true });
await mkdir('site/lab/assets', { recursive: true });
for (const page of ['valley.html','index.html', 'practice.html', 'record.html', 'live.html', 'session.html', 'transcribe.html', 'worlds.html', 'lab.html']) await cp(page, 'site/' + page);
for (const file of await readdir('src')) if (/^[a-z-]+\.(js|css)$/.test(file)) await cp('src/' + file, 'site/src/' + file);
// The lab: its scripts and the stand-in pictures it shows until a real one is painted.
for (const file of await readdir('lab')) if (/^[a-z-]+\.(js|css)$/.test(file)) await cp('lab/' + file, 'site/lab/' + file);
for (const file of await readdir('lab/assets')) if (/^[a-z-]+\.(jpg|png|webp)$/.test(file)) await cp('lab/assets/' + file, 'site/lab/assets/' + file);
await cp('public/valley.jpg','site/valley.jpg');
await cp('public/station.jpg', 'site/station.jpg');
await cp('public/artwork-pack.json', 'site/artwork-pack.json');
console.log('Built Formant → site/ (pages and the lab) with api/ (painted pictures)');
