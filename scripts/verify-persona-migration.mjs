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
    patterns: [
      { pattern: 'const DEFAULT_BLOCKS', match: true }
    ]
  },
  {
    file: path.join(__dirname, '..', 'packages', 'st-core', 'src', 'prompt-blocks.js'),
    patterns: [
      { pattern: 'export const DEFAULT_PROMPT_BLOCKS', match: true },
      { pattern: 'export function migratePromptBlocks', match: true },
      { pattern: 'Persona.*{{persona}}', match: true }
    ]
  }
];

let allChecksPassed = true;

for (const test of filesToCheck) {
  console.log(`Checking ${path.basename(test.file)}...\n`);

  try {
    const content = fs.readFileSync(test.file, 'utf8');

    for (const check of test.patterns) {
      if (check.match) {
        if (check.pattern.test(content)) {
          console.log(`✓ ${check.pattern}`);
        } else {
          console.log(`✗ ${check.pattern} - NOT FOUND`);
          allChecksPassed = false;
        }
      } else {
        // Just verify the pattern exists as a reference
        if (check.pattern.test(content)) {
          console.log(`✓ Reference pattern found: ${check.pattern}`);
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

console.log('   // Get migrated blocks');
console.log('   const blocks = window.__init_useApi();');
console.log('   console.log(blocks.value);');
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
  console.log(`   "info" block with id: "${block.id}", name: "${block.name}" is present`);
});

console.log('');
console.log('5. Verify persona block content contains:');
console.log('   - {{persona}} macro');
console.log('   - Roleplay rules about never writing user dialogue');
console.log('');

console.log('6. If migration fails, clear localStorage:');
console.log('   localStorage.clear();');
console.log('   location.reload();');
console.log('');

// Run simple checks on the block structure
const promptBlocksPath = path.join(__dirname, '..', 'packages', 'st-core', 'src', 'prompt-blocks.js');
if (fs.existsSync(promptBlocksPath)) {
  const promptBlocksContent = fs.readFileSync(promptBlocksPath, 'utf8');

  const personaBlockCheck = { id: 'persona', hasMacro: false };
  const directorBlockCheck = { hasRule: false };

  // Check for persona block with {{persona}} macro
  const idMatch = '{ id: "persona"' + ',' + ' name: "Persona", role: "system", content: "Persona: {{persona}}"';
  if (idMatch && promptBlocksContent.includes(idMatch)) {
    personaBlockCheck.hasMacro = true;
    console.log(`\n✓ Persona block correctly uses {{persona}} macro`);
  } else {
    console.log(`\n✗ Persona block may not correctly use {{persona}} macro`);
    console.log('   Expected: { id: "persona", name: "Persona", role: "system", content: "Persona: {{persona}}" }');
    allChecksPassed = false;
  }

  // Check for director role boundary rule
  const neverWriteUserDialogue = /Never write.*user.*dialogue/.test(promptBlocksContent);
  const neverRepeat = /Never repeat/.test(promptBlocksContent);

  if (neverWriteUserDialogue) {
    console.log('✓ Director prompt includes role boundary rule');
  } else {
    console.log('✗ Director prompt may be missing role boundary rule');
    allChecksPassed = false;
  }

  if (neverRepeat) {
    console.log('✓ Director prompt includes anti-repetition rule');
  } else {
    console.log('✗ Director prompt may be missing anti-repetition rule');
  }
}

console.log('\n=== Summary ===\n');

if (allChecksPassed) {
  console.log('✓ All code checks passed!');
  console.log('\nRun the browser verification steps above to confirm migration works in the browser.');
  process.exit(0);
} else {
  console.log('✗ Some checks failed. Please review the prompt blocks configuration.');
  process.exit(1);
}
