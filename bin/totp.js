#!/usr/bin/env node
import { generateTOTP, timeRemaining, parseOtpauthURI } from '../lib/totp.js';
import { getAccount, listAccounts, saveAccount, deleteAccount, storagePath } from '../lib/storage.js';

const RESET  = '\x1b[0m';
const BOLD   = '\x1b[1m';
const DIM    = '\x1b[2m';
const GREEN  = '\x1b[32m';
const YELLOW = '\x1b[33m';
const CYAN   = '\x1b[36m';
const RED    = '\x1b[31m';
const GRAY   = '\x1b[90m';

function bar(remaining, period = 30) {
  const filled = Math.round((remaining / period) * 10);
  const color  = remaining <= 5 ? RED : remaining <= 10 ? YELLOW : GREEN;
  return color + '█'.repeat(filled) + GRAY + '░'.repeat(10 - filled) + RESET;
}

function printCode(name, account, code) {
  const rem    = timeRemaining(account.period || 30);
  const issuer = account.issuer ? ` ${GRAY}(${account.issuer})${RESET}` : '';
  console.log(`\n  ${BOLD}${CYAN}${name}${RESET}${issuer}`);
  console.log(`  ${BOLD}${GREEN}${code.slice(0, 3)} ${code.slice(3)}${RESET}   ${bar(rem, account.period || 30)}  ${DIM}${rem}s${RESET}`);
}

async function getCode(name) {
  const account = getAccount(name);
  if (!account) {
    console.error(`${RED}No account found: "${name}"${RESET}`);
    console.error(`${DIM}Save it first: totp ${name} <secret>${RESET}`);
    process.exit(1);
  }
  const code = generateTOTP(account.secret, account);
  printCode(name, account, code);
  console.log();
}

async function getCodeWatch(name) {
  const account = getAccount(name);
  if (!account) {
    console.error(`${RED}No account found: "${name}"${RESET}`);
    process.exit(1);
  }
  process.stdout.write('\x1b[?25l'); // hide cursor
  const render = () => {
    const code = generateTOTP(account.secret, account);
    const rem  = timeRemaining(account.period || 30);
    process.stdout.write(`\r  ${BOLD}${GREEN}${code.slice(0, 3)} ${code.slice(3)}${RESET}  ${bar(rem, account.period)}  ${DIM}${rem}s ${RESET}  `);
  };
  render();
  const t = setInterval(render, 1000);
  process.on('SIGINT', () => {
    clearInterval(t);
    process.stdout.write('\x1b[?25h\n');
    process.exit(0);
  });
}

function saveKey(name, entry) {
  saveAccount(name, entry);
  const code = generateTOTP(entry.secret, entry);
  console.log(`\n  ${GREEN}✓${RESET} Saved ${BOLD}${name}${RESET}`);
  printCode(name, entry, code);
  console.log();
}

async function importFromURI(name, uri) {
  const parsed = parseOtpauthURI(uri);
  if (!parsed || !parsed.secret) {
    console.error(`${RED}Invalid otpauth:// URI${RESET}`);
    process.exit(1);
  }
  const finalName = name || parsed.name;
  saveKey(finalName, parsed);
}

async function scanAndSave(name, source) {
  const { scanImageFile, scanClipboardImage, readClipboardText } = await import('../lib/qr.js');

  let qrData;
  try {
    if (source === '--clip' || source === 'clip') {
      // Try image first, fall back to text
      try {
        console.log(`${DIM}Reading image from clipboard...${RESET}`);
        qrData = await scanClipboardImage();
      } catch {
        console.log(`${DIM}No image in clipboard, trying text...${RESET}`);
        qrData = readClipboardText();
      }
    } else {
      console.log(`${DIM}Scanning ${source}...${RESET}`);
      qrData = await scanImageFile(source);
    }
  } catch (e) {
    console.error(`${RED}Scan failed: ${e.message}${RESET}`);
    process.exit(1);
  }

  if (qrData.startsWith('otpauth://')) {
    await importFromURI(name, qrData);
  } else {
    // Treat as raw secret
    if (!name) {
      console.error(`${RED}Provide an account name: totp <name> --scan <file>${RESET}`);
      process.exit(1);
    }
    saveKey(name, { secret: qrData.replace(/\s/g, '').toUpperCase() });
  }
}

async function listAll() {
  const accounts = listAccounts();
  const names    = Object.keys(accounts);
  if (names.length === 0) {
    console.log(`${DIM}\n  No accounts saved. Add one:\n  totp myapp JBSWY3DPEHPK3PXP\n${RESET}`);
    return;
  }
  console.log(`\n  ${DIM}${names.length} account${names.length > 1 ? 's' : ''}  ${GRAY}(${storagePath()})${RESET}\n`);
  for (const name of names) {
    const acc  = accounts[name];
    const code = generateTOTP(acc.secret, acc);
    const rem  = timeRemaining(acc.period || 30);
    const iss  = acc.issuer ? `${GRAY} · ${acc.issuer}${RESET}` : '';
    console.log(`  ${BOLD}${CYAN}${name.padEnd(24)}${RESET}${iss}`);
    console.log(`  ${BOLD}${GREEN}${code.slice(0, 3)} ${code.slice(3)}${RESET}   ${bar(rem, acc.period)}  ${DIM}${rem}s${RESET}\n`);
  }
}

function printHelp() {
  console.log(`
${BOLD}totp${RESET} — developer TOTP utility

${BOLD}USAGE${RESET}
  totp <name>                    Show current code
  totp <name> <secret>           Save/update a base32 secret key
  totp <name> --uri <uri>        Save from otpauth:// URI
  totp <name> --scan <file>      Save from QR code image file
  totp <name> --scan clip        Save from QR in clipboard image ${DIM}(macOS)${RESET}
  totp <name> --paste            Save from clipboard text (otpauth:// or secret)
  totp <name> --watch            Live countdown display
  totp --list                    List all saved accounts
  totp --delete <name>           Remove an account

${BOLD}EXAMPLES${RESET}
  totp github JBSWY3DPEHPK3PXP
  totp github
  totp github --scan ~/Downloads/qr.png
  totp github --scan clip
  totp github --paste
  totp --list

${BOLD}STORAGE${RESET}
  ${DIM}${storagePath()}${RESET}
`);
}

// ─── main ────────────────────────────────────────────────────────────────────

const args = process.argv.slice(2);

if (args.length === 0 || args[0] === '--help' || args[0] === '-h') {
  printHelp();
  process.exit(0);
}

if (args[0] === '--list' || args[0] === '-l') {
  await listAll();
  process.exit(0);
}

if (args[0] === '--delete' || args[0] === '--remove') {
  const name = args[1];
  if (!name) { console.error(`${RED}Provide an account name${RESET}`); process.exit(1); }
  if (deleteAccount(name)) console.log(`${GREEN}✓${RESET} Deleted ${BOLD}${name}${RESET}`);
  else console.error(`${RED}Account not found: ${name}${RESET}`);
  process.exit(0);
}

const [name, second, ...rest] = args;

// totp <name>  →  show code
if (!second) {
  await getCode(name);
  process.exit(0);
}

// totp <name> --watch
if (second === '--watch' || second === '-w') {
  await getCodeWatch(name);
  process.exit(0);
}

// totp <name> --scan <file|clip>
if (second === '--scan' || second === '-s') {
  const source = rest[0] || 'clip';
  await scanAndSave(name, source);
  process.exit(0);
}

// totp <name> --uri <uri>
if (second === '--uri' || second === '-u') {
  const uri = rest[0];
  if (!uri) { console.error(`${RED}Provide an otpauth:// URI${RESET}`); process.exit(1); }
  await importFromURI(name, uri);
  process.exit(0);
}

// totp <name> --paste  →  read clipboard text
if (second === '--paste' || second === '-p') {
  const { readClipboardText } = await import('../lib/qr.js');
  let text;
  try { text = readClipboardText(); }
  catch (e) { console.error(`${RED}${e.message}${RESET}`); process.exit(1); }
  if (text.startsWith('otpauth://')) await importFromURI(name, text);
  else saveKey(name, { secret: text.replace(/\s/g, '').toUpperCase() });
  process.exit(0);
}

// totp <name> <secret>  →  save key
const secret = second.replace(/\s/g, '').toUpperCase();
saveKey(name, { secret });
