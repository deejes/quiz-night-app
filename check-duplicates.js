#!/usr/bin/env node

/**
 * Duplicate Question Checker for Quiz Night App
 *
 * Verifies that quiz-pick.html has no duplicate questions:
 * - Within itself
 * - Against other quiz files in the repo (trivia, head-to-head, feud-board)
 * - Against previous quiz-pick question banks stored in question-history/
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LIVE_FILES = [
  'quiz-pick.html',
  'trivia.html',
  'head-to-head.html',
  'feud-board.html',
];

const HISTORY_DIR = path.join(__dirname, 'question-history');

function normalizeQuestion(q) {
  return q
    .toLowerCase()
    .replace(/['']/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/[^\w\s'-]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractPickQuestions(content) {
  const questions = [];
  const regex = /\{v:\d+,(?:logo:"[^"]*",)?q:"([^"]+)",a:"([^"]*)"\}/g;
  let match;
  while ((match = regex.exec(content)) !== null) {
    questions.push({
      question: match[1],
      answer: match[2],
      normalized: normalizeQuestion(match[1]),
    });
  }
  return questions;
}

function extractTriviaQuestions(content) {
  const questions = [];
  const regex = /\{t:"[^"]*",\s*q:"([^"]+)"/g;
  let match;
  while ((match = regex.exec(content)) !== null) {
    questions.push({
      question: match[1],
      normalized: normalizeQuestion(match[1]),
    });
  }
  return questions;
}

function extractHeadToHeadQuestions(content) {
  const questions = [];
  // {t:"...", v:30, q:"...", o:[...], a:"..."}
  const regex = /\{t:"[^"]*",\s*v:\d+,\s*q:"([^"]+)"/g;
  let match;
  while ((match = regex.exec(content)) !== null) {
    questions.push({
      question: match[1],
      normalized: normalizeQuestion(match[1]),
    });
  }
  return questions;
}

function extractFromFile(file, content) {
  if (file === 'trivia.html') return extractTriviaQuestions(content);
  if (file === 'head-to-head.html') return extractHeadToHeadQuestions(content);
  return extractPickQuestions(content);
}

function loadHistoryBanks() {
  if (!fs.existsSync(HISTORY_DIR)) return [];
  return fs
    .readdirSync(HISTORY_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      const data = JSON.parse(fs.readFileSync(path.join(HISTORY_DIR, f), 'utf-8'));
      const questions = (data.questions || []).map((q) => ({
        question: q,
        normalized: normalizeQuestion(q),
      }));
      return { name: `history/${f}`, questions };
    });
}

function checkDuplicates() {
  const errors = [];
  const warnings = [];
  const pickQuestions = [];
  const external = new Map(); // normalized -> { source, original }

  // Live files
  for (const file of LIVE_FILES) {
    const filePath = path.join(__dirname, file);
    if (!fs.existsSync(filePath)) {
      warnings.push(`⚠️  File not found: ${file}`);
      continue;
    }
    const content = fs.readFileSync(filePath, 'utf-8');
    const questions = extractFromFile(file, content);
    console.log(`\n📄 ${file}: ${questions.length} questions`);

    if (file === 'quiz-pick.html') {
      const seen = new Map();
      for (const q of questions) {
        if (seen.has(q.normalized)) {
          errors.push(
            `❌ DUPLICATE within quiz-pick.html:\n   "${q.question}"\n   Previously: "${seen.get(q.normalized)}"`
          );
        } else {
          seen.set(q.normalized, q.question);
        }
        pickQuestions.push(q);
      }
      continue;
    }

    // Other live quiz files: index for cross-checks against quiz-pick only.
    // Pre-existing duplicates among non-pick files are warnings, not failures.
    const seenHere = new Map();
    for (const q of questions) {
      if (seenHere.has(q.normalized)) {
        warnings.push(
          `⚠️  Duplicate within ${file} (ignored for pick check): "${q.question}"`
        );
      } else {
        seenHere.set(q.normalized, q.question);
      }
      if (!external.has(q.normalized)) {
        external.set(q.normalized, { source: file, original: q.question });
      } else {
        const prev = external.get(q.normalized);
        warnings.push(
          `⚠️  Pre-existing overlap ${prev.source} ↔ ${file}: "${q.question}"`
        );
      }
    }
  }

  // Historical quiz-pick banks
  const historyBanks = loadHistoryBanks();
  for (const bank of historyBanks) {
    console.log(`\n📜 ${bank.name}: ${bank.questions.length} questions`);
    for (const q of bank.questions) {
      if (!external.has(q.normalized)) {
        external.set(q.normalized, { source: bank.name, original: q.question });
      }
    }
  }

  // Cross-check quiz-pick against external + history
  for (const q of pickQuestions) {
    if (external.has(q.normalized)) {
      const prev = external.get(q.normalized);
      errors.push(
        `❌ DUPLICATE vs ${prev.source}:\n   quiz-pick.html: "${q.question}"\n   ${prev.source}: "${prev.original}"`
      );
    }
  }

  console.log('\n' + '='.repeat(60));
  console.log('DUPLICATE CHECK RESULTS');
  console.log('='.repeat(60));
  console.log(`quiz-pick.html questions: ${pickQuestions.length}`);
  console.log(`external/history unique:  ${external.size}`);

  if (warnings.length > 0) {
    console.log('\n⚠️  WARNINGS:');
    warnings.forEach((w) => console.log(w));
  }

  if (errors.length === 0) {
    console.log('\n✅ SUCCESS: quiz-pick.html has no duplicate questions');
    console.log('   (within itself, vs other quiz pages, or vs history banks)');
    return true;
  }

  console.log(`\n❌ FAILED: Found ${errors.length} duplicate(s):\n`);
  errors.forEach((e) => console.log(e + '\n'));
  return false;
}

const success = checkDuplicates();
process.exit(success ? 0 : 1);
