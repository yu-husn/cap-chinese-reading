import {createHash} from 'node:crypto';
import {cpSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

const [, , root, output] = process.argv;
const related = join(root, 'cloudflare', '_related');
const siteLinks = [
  ['https://cap-chinese-reading-index.audreychien.chatgpt.site', '/'],
  ['https://bct-cap-chinese-reading-index-90.audreychien.chatgpt.site', '/bct-cap/'],
  ['https://tvet-chinese-reading-index.audreychien.chatgpt.site', '/tvet/']
];

function localLinks(html) {
  for (const [origin, path] of siteLinks) {
    html = html.replaceAll(origin + '/', path).replaceAll(origin, path);
  }
  return html;
}

function setRobots(html, directive) {
  const tag = `<meta name="robots" content="${directive}">`;
  const existing = /<meta name="robots" [^>]+>/i;
  return existing.test(html) ? html.replace(existing, tag) : html.replace('<head>', `<head>\n${tag}`);
}

const guide = join(output, 'index.html');
writeFileSync(guide, setRobots(localLinks(readFileSync(guide, 'utf8')), 'index, follow'));

for (const section of ['bct-cap', 'tvet']) {
  const source = join(related, section);
  const destination = join(output, section);
  rmSync(destination, {recursive: true, force: true});
  cpSync(source, destination, {recursive: true});
  const index = join(destination, 'index.html');
  let html = localLinks(readFileSync(index, 'utf8')).replace(/^[\t ]*<link rel="canonical" [^>]+>\r?\n?/m, '');
  html = setRobots(html, 'noindex, follow');

  if (section === 'bct-cap') {
    html = html.replaceAll('/legacy-images/', './legacy-images/');
  } else {
    const script = html.match(/<script src="(assets\/index-app\.[0-9a-f]+\.js)"/)?.[1];
    if (!script) throw new Error('Could not find the TVET app script.');
    const app = readFileSync(join(source, script), 'utf8').replaceAll("'/api/visitors'", "'api/visitors'");
    const hash = createHash('sha256').update(app).digest('hex').slice(0, 12);
    const newScript = `assets/index-app.${hash}.js`;
    if (newScript !== script) rmSync(join(destination, script));
    writeFileSync(join(destination, newScript), app);
    html = html.replace(script, newScript);
  }

  writeFileSync(index, html);
}
