#!/usr/bin/env node

/**
 * Test Persona Block Migration Verification Script
 *
 * This script verifies that persona blocks migration is properly configured
 * and provides guidance for browser-based verification.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log('=== Persona Block Migration Verification ===\n');

// Check if files exist and have correct content
const filesToCheck = [
  {
    file: path.join(__dirname, '..', 'composables', 'useApi.ts'),
    requiredPatterns: [
      { pattern: 'const DEFAULT_BLOCKS', checkType: 'exists' }
    ]
  },
  {
    file: path.join(__dirname, '..', 'packages', 'st-core', 'src', 'prompt-blocks.js'),
    requiredPatterns: [
      { pattern: 'export const DEFAULT_PROMPT_BLOCKS', checkType: 'exists' },
      { pattern: 'export function migratePromptBlocks', checkType: 'exists' },
      { pattern: '{ id: "persona", name: "Persona", role: "system", content: "Persona: {{persona}}"', checkType: 'exists' },
      { pattern: 'Never write.*user.*dialogue', checkType: 'exists' },
      { pattern: 'Never repeat', checkType: 'exists' }
    ]
  }
];

let allChecksPassed = true;

for (const test of filesToCheck) {
  console.log(`Checking ${path.basename(test.file)}...\n`);

  try {
    const content = fs.readFileSync(test.file, 'utf8');

    for (const check of test.requiredPatterns) {
      const regex = new RegExp(check.pattern, 's'); // 's' flag for multi-line matching

      if (check.checkType === 'exists') {
        if (regex.test(content)) {
          console.log(`✓ ${check.pattern}`);
        } else {
          console.log(`✗ ${check.pattern} - NOT FOUND`);
          allChecksPassed = false;
        }
      }
    }
  } catch (error) {
    console.log(`✗ Error reading file: ${error.message}`);
    allChecksPassed = false;
  }
  console.log('');
}

console.log('=== Browser Verification Steps ===\n');

console.log('1. Start dev server:');
console.log('   npm run dev');
console.log('');

console.log('2. Open browser console (F12) and visit http://127.0.0.1:3000');
console.log('');

console.log('3. Verify migration by running:');
console.log('');

console.log('   // Get migrated blocks from useApi composable');
console.log('   const { useApi } = await import(\'./composables/useApi.ts\').then(m => m.default() || m.useApi);');
console.log('   const blocks = useApi().blocks.value;');
console.log('   console.log(blocks);');
console.log('');

console.log('4. Check that all expected blocks are present:');
console.log('');

const expectedBlocks = [
  { id: 'director', name: 'Roleplay Rules' },
  { id: 'persona', name: 'Persona' },
  { id: 'character', name: 'Character' },
  { id: 'world', name: 'World State' },
  { id: 'memory', name: 'Story Memory' },
  { id: 'example', name: 'Example Dialogue' },
  { id: 'history', name: 'Chat History' }
];

expectedBlocks.forEach(block => {
  console.log(`   Block with id: "${block.id}", name: "${block.name}" is present`);
});

console.log('');
console.log('5. Verify persona block content contains:');
console.log('   - {{persona}} macro');
console.log('   - Role boundaries (never write user dialogue)');
console.log('   - Anti-repetition rule');
console.log('');

console.log('6. If migration fails, reset and reload:');
console.log('   localStorage.clear();');
console.log('   location.reload();');
console.log('');

// Quick checks on the block structure
const promptBlocksPath = path.join(__dirname, '..', 'packages', 'st-core', 'src', 'prompt-blocks.js');
if (fs.existsSync(promptBlocksPath)) {
  const promptBlocksContent = fs.readFileSync(promptBlocksPath, 'utf8');

  const personaBlockCheck = /{ id: "persona"/.test(promptBlocksContent);
  const macroCheck = /{{persona}}/.test(promptBlocksContent);
  const ruleCheck = /Never write.*user.*dialogue/.test(promptBlocksContent);

  if (personaBlockCheck) {
    console.log(`✓ Persona block definition exists`);
  } else {
    console.log(`✗ Persona block definition may be missing`);
    allChecksPassed = false;
  }

  if (macroCheck) {
    console.log(`✓ Persona block uses {{persona}} macro`);
  } else {
    console.log(`✗ Persona block may not use {{persona}} macro`);
    allChecksPassed = false;
  }

  if (!ruleCheck) {
    const secondRule = promptBlocksContent.match(/Never\s+(write|repeat|re-narrate)/);
    if (secondRule) {
      console.log(`✓ Director prompt has rules (found: ${secondRule[1]})`);
    } else {
      console.log(`✗ Director prompt may have different rules`);
    }
  } else {
    console.log(`✓ Director prompt has role boundary rule`);
  }
}

console.log('\n=== Summary ===\n');

if (allChecksPassed) {
  console.log('✓ All code structure checks passed!');
  console.log('\n⚠ Note: Actual behavior depends on browser localStorage content.');
  console.log('Run the browser verification steps above to confirm migration works correctly.');
  console.log('\nThe migration function in prompt-blocks.js:54 handles:');
  console.log('- Adding missing blocks to existing localStorage content');
  console.log('- Maintaining existing blocks in their current positions');
  console.log('- Preserving the NSFW block if it exists');
  console.log('');
  process.exit(0);
} else {
  console.log('✗ Some structure checks failed.');
  console.log('The migration code appears to be in place, but may need manual cleanup.');
  process.exit(1);
}
