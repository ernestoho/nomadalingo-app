#!/usr/bin/env node
/**
 * PreToolUse hook for connector (MCP) tools.
 *
 * Permission rules in settings.json match tools by exact name, and connector
 * tool names differ between a laptop and a cloud session (the server prefix
 * changes). This hook matches on the *end* of the name instead, so the hard
 * stops in AGENTS.md §5 hold wherever the session runs.
 *
 * It never blocks. It only turns a matching call into a prompt for the owner
 * ("ask"), with a reason that says what would happen. Everything else passes
 * through untouched, so preview builds, cloud simulators, screenshots, docs
 * reads and store reads stay autonomous.
 *
 * Input:  the PreToolUse JSON on stdin ({ tool_name, tool_input, ... }).
 * Output: nothing (allow normal flow) or a permissionDecision of "ask".
 */

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);

let event;
try {
  event = JSON.parse(Buffer.concat(chunks).toString('utf8'));
} catch {
  process.exit(0); // Not our business to break the session on bad input.
}

const name = typeof event.tool_name === 'string' ? event.tool_name : '';
const input = event.tool_input ?? {};
const text = JSON.stringify(input).toLowerCase();
const short = name.split('__').pop() ?? name;
const sql = String(input.query ?? input.sql ?? '').toLowerCase();

/** A read is SELECT / WITH … SELECT / EXPLAIN / SHOW with no write keyword anywhere. */
function writesData(q) {
  if (!q.trim()) return true; // Unknown shape: ask rather than guess.
  const startsAsRead = /^\s*(select|with|explain|show)\b/.test(q);
  const hasWrite =
    /\b(insert|update|delete|drop|alter|truncate|create|grant|revoke|comment\s+on|vacuum|copy)\b/.test(
      q,
    );
  return !startsAsRead || hasWrite;
}

/** [test, reason] — first match wins. */
const rules = [
  // Store submission and anything a reviewer or the public sees.
  [
    () => /(^|_)(build_submit|submit)$/.test(short),
    'Store submission (App Store / Google Play). Irreversible once in review.',
  ],
  [
    () => /(reply_review|delete_review_response)$/.test(short),
    'Posts or deletes a public reply on a store review.',
  ],

  // Builds and workflows: preview is free to run, production is not.
  [
    () => short === 'build_run' && /production/.test(text),
    'Production store build. Costs Expo build credit and produces a store binary.',
  ],
  [
    () => short === 'workflow_run' && /(release|production|submit|capture)/.test(text),
    'Runs a release/production/capture workflow, which can build for the stores, submit, or use real demo accounts.',
  ],

  // Over-the-air updates and hosting reach live users immediately.
  [
    () =>
      /(publish_ota_update|publish_ios|publish_android|publish_web|unpublish_web|set_custom_domain)$/.test(
        short,
      ),
    'Publishes to live users, stores or a public domain.',
  ],
  [() => short.endsWith('dns_records'), 'DNS change.'],

  // Production database and backend.
  [
    () =>
      /(apply_migration|deploy_edge_function|create_edge_function_secret|merge_branch|reset_branch|delete_branch|pause_project|restore_project|create_project)$/.test(
        short,
      ),
    'Changes the Supabase backend that the live app uses.',
  ],
  [
    () => (short === 'execute_sql' || short === 'query_database') && writesData(sql),
    'SQL that writes or changes schema, against a live database.',
  ],

  // Secrets, env vars, money, irreversible deletes.
  [
    () => /(set_env_var|create_secret|rotate)/.test(short),
    'Changes secrets or production environment variables.',
  ],
  [() => /(invoice|payment|payout|refund)/.test(short), 'Money: invoices or payments.'],
  [
    () => /(^|_)delete(_|$)/.test(short) && !/sandbox|branch_preview/.test(short),
    'Deletes something that may not be recoverable.',
  ],
];

for (const [test, reason] of rules) {
  if (test()) {
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'ask',
          permissionDecisionReason: `${String(reason)} (${name}) — hard stop in AGENTS.md §5, needs the owner's yes.`,
        },
      }),
    );
    process.exit(0);
  }
}

process.exit(0);
