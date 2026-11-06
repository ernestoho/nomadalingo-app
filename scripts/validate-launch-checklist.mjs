#!/usr/bin/env node
/**
 * Validates a launch checklist against the App Factory rules.
 *
 *   node scripts/validate-launch-checklist.mjs docs/launches/<app-slug>.md
 *
 * Enforces:
 *   - all 12 phases present, in order, with a valid status
 *   - all 10 gates present, in order, with a valid status
 *   - PASS requires real evidence (not a placeholder)
 *   - N/A requires a written reason
 *   - a BLOCKED gate requires a Blockers section
 *
 * Exit code 1 on any violation. Read-only: never modifies the checklist.
 */
import { readFileSync } from 'node:fs';

const ALLOWED = new Set(['NOT_STARTED', 'IN_PROGRESS', 'PASS', 'FAIL', 'BLOCKED', 'N/A']);

const PHASES = [
  'Project initialization',
  'Development & implementation',
  'UI/UX QA',
  'Branding & assets',
  'Screenshots',
  'Metadata & listing',
  'Technical & compliance',
  'Production builds',
  'App Store submission',
  'Google Play submission',
  'Review resolution',
  'Approval & release verification',
];

const GATES = [
  'Development readiness',
  'UI/UX validation',
  'Branding & asset completeness',
  'Screenshot validation',
  'Metadata completeness',
  'Technical & compliance',
  'Production build verification',
  'Submission readiness',
  'Review feedback resolution',
  'Final release verification',
];

const PLACEHOLDER = /^(|<.*>|tbd|todo|n\/a|—|-|\?\?+)$/i;

const file = process.argv[2];
if (!file) {
  console.error('usage: node scripts/validate-launch-checklist.mjs <checklist.md>');
  process.exit(2);
}

const text = readFileSync(file, 'utf8');

// Split into "## heading" sections so identically named rows in different
// tables cannot be confused with each other.
const sections = {};
let current = '_preamble';
for (const line of text.split('\n')) {
  const heading = line.match(/^##\s+(.+?)\s*$/);
  if (heading) {
    current = heading[1].toLowerCase();
    sections[current] = [];
    continue;
  }
  (sections[current] ||= []).push(line);
}

// Keep empty cells: an empty evidence cell is meaningful.
const parseTable = (lines) => {
  const rows = [];
  for (const line of lines) {
    if (!line.trim().startsWith('|')) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    if (!cells.length) continue;
    if (/^[-:\s]+$/.test(cells.join(''))) continue;
    if (!/^\d+$/.test(cells[0])) continue;
    rows.push(cells);
  }
  return rows;
};

const findSection = (needle) => {
  const key = Object.keys(sections).find((k) => k.includes(needle));
  return key ? sections[key] : null;
};

const errors = [];
const warnings = [];

const phaseLines = findSection('phase progress');
const gateLines = findSection('quality gates');

if (!phaseLines) errors.push('missing "## Phase progress" section');
if (!gateLines) errors.push('missing "## Quality gates" section');

const phaseRows = phaseLines ? parseTable(phaseLines) : [];
const gateRows = gateLines ? parseTable(gateLines) : [];

if (phaseRows.length !== 12) errors.push(`expected 12 phase rows, found ${phaseRows.length}`);
if (gateRows.length !== 10) errors.push(`expected 10 gate rows, found ${gateRows.length}`);

const checkRow = (row, expected, kind, index) => {
  const [, name, status, evidence = ''] = row;
  const label = `${kind} ${index + 1} (${name || 'unnamed'})`;
  if (!expected.includes(name)) errors.push(`${label}: unexpected name`);
  if (!ALLOWED.has(status)) errors.push(`${label}: invalid status "${status}"`);
  if (status === 'PASS') {
    if (!evidence || evidence.length < 8 || PLACEHOLDER.test(evidence)) {
      errors.push(`${label}: PASS without real evidence`);
    }
  }
  if (status === 'N/A' && (!evidence || evidence.length < 4 || PLACEHOLDER.test(evidence))) {
    errors.push(`${label}: N/A without a written reason`);
  }
};

phaseRows.forEach((row, i) => checkRow(row, PHASES, 'phase', i));
gateRows.forEach((row, i) => checkRow(row, GATES, 'gate', i));

if (gateRows.some((row) => row[2] === 'PASS') && phaseRows.every((row) => row[2] === 'NOT_STARTED')) {
  warnings.push('gates are passing while every phase is NOT_STARTED');
}
const blocked = gateRows.filter((row) => row[2] === 'BLOCKED');
if (blocked.length) {
  const blockersSection = findSection('blockers');
  if (!blockersSection) {
    errors.push('a gate is BLOCKED but there is no "## Blockers" section');
  } else {
    // A blocker row must actually say something: any row with a non-empty cell
    // beyond the header/separator.
    const entries = blockersSection.filter((line) => {
      if (!line.trim().startsWith('|')) return false;
      const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
      if (!cells.length || /^[-:\s]+$/.test(cells.join(''))) return false;
      if (cells[0].toLowerCase() === 'date') return false;
      return cells.some((cell) => cell.length > 2);
    });
    if (!entries.length) {
      errors.push(`a gate is BLOCKED (${blocked.map((row) => row[1]).join(', ')}) but no blocker is recorded`);
    }
  }
}

const count = (rows, status) => rows.filter((row) => row[2] === status).length;

console.log(`${file}`);
console.log(`  phases ${phaseRows.length}/12  gates ${gateRows.length}/10`);
console.log(
  `  pass ${count(gateRows, 'PASS')}  fail ${count(gateRows, 'FAIL')}  blocked ${count(
    gateRows,
    'BLOCKED',
  )}  pending ${count(gateRows, 'NOT_STARTED')}  na ${count(gateRows, 'N/A')}`,
);

for (const warning of warnings) console.log(`  WARN  ${warning}`);
for (const error of errors) console.log(`  ERROR ${error}`);

console.log(errors.length ? `\nINVALID — ${errors.length} error(s)` : '\nVALID');
process.exit(errors.length ? 1 : 0);
