import { readFileSync, writeFileSync } from 'fs';
import { readdirSync, statSync } from 'fs';
import { join, relative, dirname } from 'path';

const ROOT = '/Users/jimmyli/Antigravity Projects/HiveMind-Native';
const APPTEXT_ABS = join(ROOT, 'components/AppText.tsx');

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

function getRelativeImport(fromFile) {
  // Compute relative path from fromFile's directory to AppText (without .tsx)
  const fromDir = dirname(fromFile);
  const rel = relative(fromDir, join(ROOT, 'components/AppText'));
  return rel.startsWith('.') ? rel : './' + rel;
}

let changed = 0;
for (const file of walk(ROOT)) {
  // Skip AppText itself and GradientText (uses Text as mask, still ok but skip for safety)
  if (file.endsWith('AppText.tsx')) continue;

  let src = readFileSync(file, 'utf8');

  // Check if this file imports Text from react-native
  const rnImportMatch = src.match(/import\s*\{([^}]+)\}\s*from\s*['"]react-native['"]/);
  if (!rnImportMatch) continue;

  const importedNames = rnImportMatch[1];
  // Check if Text (not TextInput) is in the import
  const hasText = /(?<![A-Za-z])Text(?!Input)(?![A-Za-z])/.test(importedNames);
  if (!hasText) continue;

  const relImport = getRelativeImport(file);

  // Remove Text from the react-native import list
  let newImportedNames = importedNames
    .split(',')
    .map(s => s.trim())
    .filter(s => !/^Text$/.test(s))
    .join(', ');

  let newSrc = src.replace(
    /import\s*\{([^}]+)\}\s*from\s*['"]react-native['"]/,
    (match) => {
      if (newImportedNames.trim() === '') {
        // All imports removed — remove entire line (rare)
        return `// (react-native imports removed)`;
      }
      return `import { ${newImportedNames} } from 'react-native'`;
    }
  );

  // Add AppText import after the react-native import line (or at top of imports)
  // Insert after the last import line that exists
  const alreadyHasAppText = newSrc.includes('AppText');
  if (!alreadyHasAppText) {
    // Insert after the react-native import
    newSrc = newSrc.replace(
      /(import\s*\{[^}]+\}\s*from\s*['"]react-native['"][^\n]*\n)/,
      `$1import AppText from '${relImport}';\n`
    );
  }

  // Replace JSX Text usage: <Text, </Text>, <Text>
  // Be careful not to replace TextInput or other Text-prefixed things
  newSrc = newSrc.replace(/<Text(\s|>)/g, '<AppText$1');
  newSrc = newSrc.replace(/<\/Text>/g, '</AppText>');

  if (newSrc !== src) {
    writeFileSync(file, newSrc, 'utf8');
    console.log('Updated:', file.replace(ROOT + '/', ''));
    changed++;
  }
}

console.log(`\nDone. Updated ${changed} files.`);
