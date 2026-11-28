#!/usr/bin/env node

/**
 * Duplicate Question Checker for Quiz Night App
 * 
 * Verifies that quiz-pick.html has no duplicate questions:
 * - Within itself
 * - Against other quiz files in the repo
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const files = [
  'quiz-pick.html',
  'trivia.html',
  'head-to-head.html',
  'feud-board.html'
];

// Extract questions from quiz-pick.html format: {v:10,q:"...",a:"..."}
function extractPickQuestions(content) {
  const questions = [];
  const regex = /\{v:\d+,(?:logo:"[^"]*",)?q:"([^"]+)",a:"([^"]+)"\}/g;
  let match;
  while ((match = regex.exec(content)) !== null) {
    questions.push({
      question: match[1],
      answer: match[2],
      normalized: normalizeQuestion(match[1])
    });
  }
  return questions;
}

// Extract questions from trivia.html format: {t:"...",q:"...",o:[...],a:0}
function extractTriviaQuestions(content) {
  const questions = [];
  const regex = /\{t:"[^"]*",\s*q:"([^"]+)",\s*o:\[.*?\],\s*a:\d+\}/g;
  let match;
  while ((match = regex.exec(content)) !== null) {
    questions.push({
      question: match[1],
      normalized: normalizeQuestion(match[1])
    });
  }
  return questions;
}

// Normalize question text for comparison (lowercase, remove punctuation, collapse whitespace)
function normalizeQuestion(q) {
  return q
    .toLowerCase()
    .replace(/['']/g, "'")  // normalize quotes
    .replace(/[–—]/g, '-')   // normalize dashes
    .replace(/[^\w\s'-]/g, '') // remove other punctuation
    .replace(/\s+/g, ' ')
    .trim();
}

function checkDuplicates() {
  const allQuestions = new Map(); // normalized -> { file, original, count }
  let errors = [];
  let warnings = [];

  for (const file of files) {
    const filePath = path.join(__dirname, file);
    if (!fs.existsSync(filePath)) {
      warnings.push(`⚠️  File not found: ${file}`);
      continue;
    }

    const content = fs.readFileSync(filePath, 'utf-8');
    const questions = file === 'trivia.html' 
      ? extractTriviaQuestions(content)
      : extractPickQuestions(content);

    console.log(`\n📄 ${file}: ${questions.length} questions`);

    // Check for duplicates within this file
    const seen = new Map();
    for (const q of questions) {
      if (seen.has(q.normalized)) {
        errors.push(`❌ DUPLICATE within ${file}:\n   "${q.question}"\n   Previously: "${seen.get(q.normalized)}"`);
      } else {
        seen.set(q.normalized, q.question);
      }

      // Check for duplicates across files
      if (allQuestions.has(q.normalized)) {
        const prev = allQuestions.get(q.normalized);
        errors.push(`❌ DUPLICATE across files:\n   ${file}: "${q.question}"\n   ${prev.file}: "${prev.original}"`);
      } else {
        allQuestions.set(q.normalized, { file, original: q.question, count: 1 });
      }
    }
  }

  // Print results
  console.log('\n' + '='.repeat(60));
  console.log('DUPLICATE CHECK RESULTS');
  console.log('='.repeat(60));

  if (warnings.length > 0) {
    console.log('\n⚠️  WARNINGS:');
    warnings.forEach(w => console.log(w));
  }

  if (errors.length === 0) {
    console.log('\n✅ SUCCESS: No duplicate questions found!');
    console.log(`   Total unique questions: ${allQuestions.size}`);
    return true;
  } else {
    console.log(`\n❌ FAILED: Found ${errors.length} duplicate(s):\n`);
    errors.forEach(e => console.log(e + '\n'));
    return false;
  }
}

// Run the check
const success = checkDuplicates();
process.exit(success ? 0 : 1);
