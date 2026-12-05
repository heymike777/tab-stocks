#!/usr/bin/env bash
set -euo pipefail

repo_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

exec node --input-type=module - "$repo_dir" "$@" <<'JS'
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

const [, , repo, ...options] = process.argv;
const signingFile = process.env.TABSTOCKS_SIGNING_ENV_FILE ??
  join(homedir(), 'Projects', 'keys', 'tabstocks-android', 'signing.env');
const settings = parseEnv(readFileSync(signingFile, 'utf8'));
const env = { ...process.env };
for (const name of ['STORE_FILE', 'STORE_PASSWORD', 'KEY_ALIAS', 'KEY_PASSWORD']) {
  const variable = 'ORG_GRADLE_PROJECT_TABSTOCKS_UPLOAD_' + name;
  if (!settings[variable]) throw new Error('Missing signing setting ' + variable);
  env[variable] = settings[variable];
}

const result = spawnSync(
  './gradlew',
  [':app:assembleRelease', '--no-daemon', '-PreactNativeArchitectures=arm64-v8a', ...options],
  { cwd: join(repo, 'app', 'android'), env, stdio: 'inherit' },
);
process.exitCode = result.status ?? 1;
JS
