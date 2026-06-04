import { readFileSync, writeFileSync, mkdirSync, existsSync, chmodSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';

const DIR  = join(homedir(), '.config', 'totp-devkey');
const FILE = join(DIR, 'keys.json');

function load() {
  if (!existsSync(FILE)) return {};
  try { return JSON.parse(readFileSync(FILE, 'utf8')); }
  catch { return {}; }
}

function save(data) {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(FILE, JSON.stringify(data, null, 2), { mode: 0o600 });
  chmodSync(DIR, 0o700);
}

export function getAccount(name) {
  return load()[name] ?? null;
}

export function listAccounts() {
  return load();
}

export function saveAccount(name, entry) {
  const data = load();
  data[name] = { ...entry, updatedAt: new Date().toISOString() };
  save(data);
}

export function deleteAccount(name) {
  const data = load();
  if (!data[name]) return false;
  delete data[name];
  save(data);
  return true;
}

export function storagePath() {
  return FILE;
}
