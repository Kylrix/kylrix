import * as clack from '@clack/prompts';
import * as fs from 'node:fs';
import pc from 'picocolors';
import { getClient, hasAuth } from '../client';
import { printError, printJson, printSuccess, printTable, printWarning } from '../formatter';
import { getVaultSession, setVaultSession, clearVaultSession } from '../crypto/session';
import { bytesToHex, deriveMekFromMasterPassword } from '../crypto/mek';
import { LocalStore } from '../local/store';
import { formatEnvNamesLines, namesOnlyVariables, parseEnvContent } from './envs';
import { formatEnvCustomFields } from './env-sync';

export async function unlockVaultCommand(opts: {
  url?: string;
  token?: string;
  expiryMinutes?: string;
  json?: boolean;
}) {
  try {
    const isAuthed = hasAuth(opts);
    const passAnswer = await clack.password({
      message: 'Enter your Master Password:',
      validate: (val) => (!val ? 'Master Password cannot be empty' : undefined),
    });

    if (clack.isCancel(passAnswer)) {
      clack.cancel('Unlock cancelled.');
      process.exit(0);
    }
    const masterPassword = String(passAnswer);

    const spinner = clack.spinner();
    spinner.start('Deriving and unlocking Master Encryption Key (MEK)...');

    let mek = 'local_mek_active';
    if (isAuthed) {
      const res = await getClient(opts).vault.unlockUserMek();
      const keychain = res.keychain;
      if (!keychain?.wrappedKey || !keychain.salt) {
        spinner.stop(pc.red('Unlock failed.'));
        throw new Error('Set up a master password in the Kylrix app first.');
      }
      const derived = await deriveMekFromMasterPassword({
        password: masterPassword,
        salt: keychain.salt,
        wrappedKey: keychain.wrappedKey,
        params: keychain.params,
        isArgon: keychain.isArgon,
      });
      if (!derived) {
        spinner.stop(pc.red('Unlock failed.'));
        throw new Error('Could not unwrap Master Encryption Key. Verify your Master Password.');
      }
      mek = bytesToHex(derived);
      derived.fill(0);
    }

    const expiry = opts.expiryMinutes ? parseInt(opts.expiryMinutes, 10) : 60;
    const session = setVaultSession(mek, expiry);
    spinner.stop(pc.green('Vault unlocked successfully!'));

    if (opts.json) {
      printJson({ unlocked: true, unlockedAt: session.unlockedAt, expiresAt: session.expiresAt });
      return;
    }

    printSuccess(`Vault unlocked for the next ${expiry} minutes.`);
    console.log(pc.dim('Tip: Use `kylrix vault lock` anytime to immediately seal your secrets.'));
  } catch (err: any) {
    printError('Failed to unlock vault', err);
    process.exit(1);
  }
}

export function lockVaultCommand(opts: { json?: boolean } = {}) {
  clearVaultSession();
  if (opts.json) {
    printJson({ locked: true });
    return;
  }
  printSuccess('Vault locked. Unlocked session key wiped from memory.');
}

export async function statusVaultCommand(opts: { url?: string; token?: string; json?: boolean } = {}) {
  const session = getVaultSession();
  const unlocked = session !== null;

  let keychain: {
    managedEnabled?: boolean;
    managedAvailable?: boolean;
    personalKeychain?: boolean;
    mode?: 'managed' | 'personal' | 'none' | string;
  } | null = null;
  if (hasAuth(opts)) {
    try {
      keychain = await getClient(opts).vault.keychainStatus();
    } catch {
      // Offline or older server: fall back to local session info only.
    }
  }

  if (opts.json) {
    printJson({
      unlocked,
      expiresAt: session?.expiresAt ? new Date(session.expiresAt).toISOString() : null,
      remainingMinutes: session ? Math.max(0, Math.round((session.expiresAt - Date.now()) / 60000)) : 0,
      keychain,
    });
    return;
  }

  const keychainLabel =
    keychain?.mode === 'managed'
      ? 'managed (unwrapped server-side; no unlock needed)'
      : keychain?.mode === 'personal'
        ? 'personal (unlock with your master password)'
        : keychain
          ? 'none yet'
          : null;

  console.log('\n' + pc.bold('Vault Security Status:'));
  if (unlocked && session) {
    const remaining = Math.max(0, Math.round((session.expiresAt - Date.now()) / 60000));
    console.log(`  Status:    ${pc.green(pc.bold('UNLOCKED'))}`);
    console.log(`  Expires:   In ${remaining} minute(s)`);
  } else {
    console.log(`  Status:    ${pc.yellow(pc.bold('LOCKED'))}`);
    if (keychain?.mode === 'managed') {
      console.log(pc.dim('  Managed keychain handles reads/writes automatically; unlock only if you use your own master password.'));
    } else {
      console.log(pc.dim('  Run `kylrix vault unlock` to decrypt credentials and environment variables.'));
    }
  }
  if (keychainLabel) {
    console.log(`  Keychain:  ${pc.cyan(keychainLabel)}`);
  }
  console.log();
}

export async function listVaultCommand(opts: {
  url?: string;
  token?: string;
  workspace?: string;
  decrypt?: boolean;
  json?: boolean;
  limit?: string;
  all?: boolean;
  page?: string;
}) {
  try {
    const isAuthed = hasAuth(opts);
    const limit = (opts as any).all || opts.limit === '0' ? 0 : (opts.limit ? parseInt(opts.limit, 10) : 50);
    const page = opts.page ? Math.max(1, parseInt(opts.page, 10)) : 1;
    const session = opts.decrypt ? getVaultSession() : null;

    if (opts.decrypt && !session && isAuthed) {
      printWarning('Vault is locked. Run `kylrix vault unlock` first or run without `--decrypt`.');
    }

    const fetchLimit = limit > 0 ? Math.max(100, limit * page) : 100;
    const items = isAuthed
      ? await getClient(opts).vault.list({
          limit: fetchLimit,
          workspaceId: opts.workspace,
          mek: session?.mekHex,
        })
      : LocalStore.listVault();

    const allItems = items || [];
    const total = allItems.length;

    let sliced = allItems;
    if (limit > 0) {
      const offset = (page - 1) * limit;
      sliced = allItems.slice(offset, offset + limit);
    }

    if (opts.json) {
      printJson({ items: sliced, total, count: sliced.length, page, limit });
      return;
    }

    const rows = sliced.map((v: any) => ({
      id: v.id,
      name: v.name,
      type: v.itemType || (v.isEnv ? 'env' : 'login'),
      username: v.username || v.identity || (v.isEnv ? '(env-vars)' : ''),
      mode: isAuthed ? (v.workspaceId || 'cloud') : pc.dim('local'),
      updatedAt: v.updatedAt?.substring(0, 10) || '',
    }));

    printTable(rows, ['id', 'name', 'type', 'username', 'mode', 'updatedAt']);
    if (total > sliced.length) {
      const start = limit > 0 ? (page - 1) * limit + 1 : 1;
      const end = limit > 0 ? Math.min(page * limit, total) : total;
      console.log(pc.dim(`\nShowing ${start}–${end} of ${total} vault items. Use --page <N> or --all to view more.`));
    }
    if (!isAuthed) {
      console.log(pc.dim('💡 Local-first mode. Run `kylrix login` to sync secrets with cloud.'));
    }
  } catch (err: any) {
    printError('Failed to list vault items', err);
    process.exit(1);
  }
}

export async function getVaultCommand(
  id: string,
  opts: {
    url?: string;
    token?: string;
    decrypt?: boolean;
    format?: string;
    pure?: boolean;
    json?: boolean;
    namesOnly?: boolean;
  }
) {
  try {
    const isAuthed = hasAuth(opts);
    const session = opts.decrypt ? getVaultSession() : null;
    const format = opts.namesOnly ? 'names' : opts.format;

    let item: any = isAuthed
      ? await getClient(opts).vault.get(id, {
          mek: session?.mekHex,
          format,
          pure: opts.pure,
        })
      : LocalStore.getVault(id);

    if (!isAuthed && item && opts.namesOnly) {
      const rawText = item.customFields
        ? typeof item.customFields === 'string'
          ? item.customFields
          : JSON.stringify(item.customFields)
        : item.password || item.notes || '';
      const names = Object.keys(namesOnlyVariables(parseEnvContent(rawText)));
      item = {
        id: item.id,
        name: item.name,
        isEnv: true,
        format: 'names',
        names,
        keys: names,
        envText: formatEnvNamesLines(names),
      };
    }

    if (opts.json) {
      printJson(item);
      return;
    }

    if (opts.namesOnly) {
      const names = Array.isArray(item.names)
        ? item.names.map(String)
        : Object.keys(namesOnlyVariables(parseEnvContent(item.envText || '')));
      console.log(names.length ? formatEnvNamesLines(names) : '');
      return;
    }

    if (format === 'env' && item.envText) {
      console.log(item.envText);
      return;
    }

    console.log('\n' + pc.bold(item.name || '(Untitled Secret)'));
    console.log(pc.dim('─'.repeat(40)));
    console.log(`ID:        ${item.id}`);
    console.log(`Type:      ${item.itemType || (item.isEnv ? 'env' : 'login')}`);
    console.log(`Mode:      ${isAuthed ? 'Cloud' : 'Local-First'}`);
    if (item.username) console.log(`Username:  ${item.username}`);
    if (item.password) console.log(`Password:  ${item.password}`);
    if (item.url) console.log(`URL:       ${item.url}`);
    if (item.notes) {
      console.log(pc.dim('─'.repeat(40)));
      console.log(item.notes);
    }
    if (item.customFields) {
      console.log(pc.dim('─'.repeat(40)));
      console.log(pc.bold('Custom Fields / Environment Variables:'));
      console.log(typeof item.customFields === 'string' ? item.customFields : JSON.stringify(item.customFields, null, 2));
    }
    console.log();
  } catch (err: any) {
    printError(`Failed to get secret "${id}"`, err);
    process.exit(1);
  }
}

export async function createVaultCommand(
  name: string,
  opts: {
    url?: string;
    token?: string;
    workspace?: string;
    username?: string;
    password?: string;
    serviceUrl?: string;
    notes?: string;
    isEnv?: boolean;
    envFile?: string;
    itemType?: string;
    json?: boolean;
  }
) {
  try {
    const isAuthed = hasAuth(opts);
    const session = getVaultSession();

    let customFields: any = undefined;
    if (opts.envFile) {
      if (!fs.existsSync(opts.envFile)) {
        throw new Error(`File not found: ${opts.envFile}`);
      }
      const raw = fs.readFileSync(opts.envFile, 'utf-8');
      const content = raw
        .split(/\r?\n/)
        .filter((line) => !/^\s*(?:export\s+)?SECRETS_ID\s*=/.test(line))
        .join('\n');
      const vars = parseEnvContent(content);
      if (Object.keys(vars).length === 0) {
        throw new Error(`${opts.envFile} contains no environment variables.`);
      }
      customFields = formatEnvCustomFields(vars);
    }

    const payload = {
      name,
      username: opts.username,
      password: opts.password,
      url: opts.serviceUrl,
      notes: opts.notes,
      isEnv: opts.isEnv || Boolean(opts.envFile),
      itemType: opts.itemType || (opts.isEnv || opts.envFile ? 'env' : 'login'),
      customFields,
    };

    const item = isAuthed
      ? await getClient(opts).vault.create(payload, {
          mek: session?.mekHex,
          workspaceId: opts.workspace,
        })
      : LocalStore.createVault(payload);

    if (opts.json) {
      printJson(item);
      return;
    }

    printSuccess(`Created secret "${pc.bold(item.name || item.id)}" (ID: ${item.id}) [${isAuthed ? 'Cloud' : 'Local'}]`);
  } catch (err: any) {
    printError('Failed to create vault secret', err);
    process.exit(1);
  }
}

export async function deleteVaultCommand(id: string, opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const isAuthed = hasAuth(opts);
    if (isAuthed) {
      await getClient(opts).vault.delete(id);
    } else {
      LocalStore.deleteVault(id);
    }

    if (opts.json) {
      printJson({ success: true, id });
      return;
    }

    printSuccess(`Deleted vault secret "${id}"`);
  } catch (err: any) {
    printError(`Failed to delete secret "${id}"`, err);
    process.exit(1);
  }
}
