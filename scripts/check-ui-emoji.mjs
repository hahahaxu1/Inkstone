import fs from 'node:fs';
import path from 'node:path';

const roots = ['design', 'src'];
const extensions = new Set(['.html', '.js', '.css', '.svg', '.ts', '.tsx']);
const emojiPattern = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u{FE0F}\u{20E3}]/gu;

function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'screenshots' || entry.name === 'node_modules') return [];
      return walk(fullPath);
    }
    return extensions.has(path.extname(entry.name).toLowerCase()) ? [fullPath] : [];
  });
}

let failures = 0;
let scanned = 0;

for (const file of roots.flatMap(walk)) {
  scanned += 1;
  const text = fs.readFileSync(file, 'utf8');
  for (const match of text.matchAll(emojiPattern)) {
    failures += 1;
    const line = text.slice(0, match.index).split('\n').length;
    console.error(`${file}:${line}: UI emoji code point U+${match[0].codePointAt(0).toString(16).toUpperCase()}`);
  }
}

if (failures > 0) {
  console.error(`UI emoji check failed with ${failures} finding(s).`);
  process.exit(1);
}

console.log(`UI emoji check passed across ${scanned} source file(s).`);


