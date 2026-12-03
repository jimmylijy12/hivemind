import { readFileSync, writeFileSync } from 'fs';
import { readdirSync, statSync } from 'fs';
import { join, relative, dirname } from 'path';

const ROOT = '/Users/jimmyli/Antigravity Projects/HiveMind-Native';

function walk(dir) {
  const results = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      if (entry === 'node_modules' || entry === '.expo' || entry === 'scripts') continue;
      results.push(...walk(full));
    } else if (entry.endsWith('.tsx') || entry.endsWith('.ts')) {
      results.push(full);
    }
  }
  return results;
}

let changed = 0;
for (const file of walk(ROOT)) {
  if (file.endsWith('AppText.tsx')) continue;

  let src = readFileSync(file, 'utf8');
  if (!src.includes('AppText')) continue;

  let newSrc = src;

  // Replace <AppText → <Text and </AppText → </Text
  newSrc = newSrc.replace(/<AppText(\s|>)/g, '<Text$1');
  newSrc = newSrc.replace(/<\/AppText>/g, '</Text>');

  // Remove AppText import lines
  newSrc = newSrc.replace(/^import AppText from ['"][^'"]+['"];\n/gm, '');

  // Add Text back into react-native import if not already there
  const rnImportMatch = newSrc.match(/import\s*\{([^}]+)\}\s*from\s*['"]react-native['"]/);
  if (rnImportMatch) {
    const importedNames = rnImportMatch[1];
    const hasText = /(?<![A-Za-z])Text(?!Input|Style|Props)(?![A-Za-z])/.test(importedNames);
    if (!hasText) {
      newSrc = newSrc.replace(
        /import\s*\{([^}]+)\}\s*from\s*['"]react-native['"]/,
        (match, names) => {
          const cleaned = names.trim().replace(/,\s*$/, '');
          return `import { Text, ${cleaned} } from 'react-native'`;
        }
      );
    }
  } else if (newSrc.includes('<Text') || newSrc.includes('</Text>')) {
    // No react-native import but uses Text — add one
    // insert after first import line
    newSrc = newSrc.replace(/(import [^\n]+\n)/, `$1import { Text } from 'react-native';\n`);
  }

  if (newSrc !== src) {
    writeFileSync(file, newSrc, 'utf8');
    console.log('Reverted:', file.replace(ROOT + '/', ''));
    changed++;
  }
}

console.log(`\nDone. Reverted ${changed} files.`);
