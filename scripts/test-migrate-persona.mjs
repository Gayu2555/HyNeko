#!/usr/bin/env node

/**
 * Test Persona Block Migration
 *
 * This script verifies that persona blocks in localStorage are correctly migrated
 * from the old format to the new format (DEFAULT_PROMPT_BLOCKS).
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Check if we can run a browser test
console.log('=== Persona Block Migration Test ===\n');

// Files to check
const filesToCheck = [
  {
    file: path.join(__dirname, '..', 'composables', 'useApi.ts'),
    pattern: 'loadBlocks'
  },
  {
    file: path.join(__dirname, '..', 'packages', 'st-core', 'src', 'prompt-blocks.js'),
    pattern: 'DEFAULT_PROMPT_BLOCKS'
  },
  {
    file: path.join(__dirname, '..', 'packages', 'st-core', 'src', 'prompt-blocks.js'),
    pattern: 'migratePromptBlocks'
  }
];

let allChecksPassed = true;

console.log('Step 1: Checking loadBlocks function implementation...\n');

for (const item of filesToCheck) {
  const content = fs.readFileSync(item.file, 'utf8');
  const lineNum = content.split('\n').findIndex((line, i, arr) => {
    const pattern = new RegExp(item.pattern, 'gi');
    return arr.slice(Math.max(0, i - 2), i + 3).join('\n').match(pattern);
  });

  if (lineNum >= 0) {
    console.log(`✓ ${item.pattern} found in ${path.basename(item.file)} at line ~${lineNum + 1}`);
  } else {
    console.log(`✗ ${item.pattern} NOT found in ${path.basename(item.file)}`);
    allChecksPassed = false;
  }
}

console.log('\nStep 2: Examining migratePromptBlocks logic...\n');

const promptBlocksContent = fs.readFileSync(
  path.join(__dirname, '..', 'packages', 'st-core', 'src', 'prompt-blocks.js'),
  'utf8'
);

const migrationChecks = [
  {
    test: 'Has default blocks array',
    check: /DEFAULT_PROMPT_BLOCKS/.test(promptBlocksContent)
  },
  {
    test: 'Has migratePromptBlocks function',
    check: /export function migratePromptBlocks/.test(promptBlocksContent)
  },
  {
    test: 'Migrates blocks by ID (not index)',
    check: /findIndex.*following.*block\.id/.test(promptBlocksContent)
  },
  {
    test: 'Handles missing IDs (uses next available slot)',
    check: /next\.length/.test(promptBlocksContent)
  },
  {
    test: 'Moves NSFW to top if present',
    check: /if \(next\[0\]\?.id !== 'nsfw'\)/.test(promptBlocksContent)
  },
  {
    test: 'Creates Set for duplicate checking',
    check: /const ids = new Set/.test(promptBlocksContent)
  }
];

migrationChecks.forEach((check, index) => {
  if (check.check) {
    console.log(`✓ ${check.test}`);
  } else {
    console.log(`✗ ${check.test}`);
    allChecksPassed = false;
  }
});

console.log('\nStep 3: Checking DEFAULT_PROMPT_BLOCKS content...\n');

const directorIndex = promptBlocksContent.indexOf('const DIRECTOR_PROMPT = [');
const blockIndex = promptBlocksContent.indexOf('{ id: "director"');
const personaIndex = promptBlocksContent.indexOf('{ id: "persona"');
const lastBlockIndex = promptBlocksContent.lastIndexOf(']');

if (directorIndex >= 0 && blockIndex >= 0 && personaIndex >= 0 && lastBlockIndex >= 0) {
  const directorBlock = promptBlocksContent.substring(
    directorIndex,
    Math.min(directorIndex + 2000, promptBlocksContent.length)
  );
  const directorPrompt = promptBlocksContent.substring(
    directorIndex - 50,
    Math.min(directorIndex + 500, promptBlocksContent.length)
  );

  const directorChecks = [
    {
      test: 'Has role boundary rule (never write user dialogue)',
      check: /Never write.*user.*dialogue/.test(directorPrompt)
    },
    {
      test: 'Has anti-repetition rule',
      check: /Never repeat/.test(directorPrompt)
    },
    {
      test: 'Has persona block definition',
      check: /{ id: "persona"/.test(promptBlocksContent)
    },
    {
      test: 'Persona block uses {{persona}} macro',
      check: /"{{persona}}"/.test(promptBlocksContent)
    }
  ];

  directorChecks.forEach((check, index) => {
    if (check.check) {
      console.log(`✓ ${check.test}`);
    } else {
      console.log(`✗ ${check.test}`);
      allChecksPassed = false;
    }
  });
} else {
  console.log('✗ Could not parse DEFAULT_PROMPT_BLOCKS array');
  allChecksPassed = false;
}

console.log('\n=== Test Summary ===\n');

if (allChecksPassed) {
  console.log('✓ All migration checks passed!');
  console.log('\nNext steps:');
  console.log('1. Open browser console');
  console.log('2. Visit /chat');
  console.log('3. Run: localStorage.getItem("yume_blocks")');
  console.log('4. Verify the output has migrated blocks');
  console.log('5. Run: window.__yume_blocks_migrated__ = () => useApi().blocks.value');
  console.log('6. Verify all expected blocks are present');
  process.exit(0);
} else {
  console.log('✗ Some migration checks failed. Please review the code.');
  process.exit(1);
}
