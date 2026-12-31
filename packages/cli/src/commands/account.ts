import pc from 'picocolors';
import { toBearerCredential } from '@/lib/security/zero-exposure';
import { getClient, requireAuthClient } from '../client';
import { resolveEnvironment, saveConfig } from '../config';
import { printError, printInfo, printJson, printSuccess, printTable } from '../formatter';
import { handlePostLoginAutoSync } from '../local/sync-resolver';
import { parseJsonObject } from './_helpers';

type BaseOpts = { url?: string; token?: string; workspace?: string; json?: boolean };

async function saveOtpSession(
  res: Record<string, any>,
  opts: BaseOpts,
  apiUrl: string,
  partitionEnv: ReturnType<typeof resolveEnvironment>,
) {
  const rawToken = res.token || res.pat?.token || (typeof res.pat === 'string' ? res.pat : undefined);
  if (!rawToken) return null;
  const token = toBearerCredential(String(rawToken));
  let profile: any = {};
  try {
    profile = await getClient({ url: apiUrl, token }).auth.me();
  } catch {}
  saveConfig(
    {
      apiUrl,
      token,
      userId: profile.id || res.accountId || res.user?.id || res.userId,
      email: profile.email || res.email || res.user?.email,
      name: profile.name || res.name || res.user?.name,
      username: profile.username || res.username || res.user?.username,
      tier: profile.tier || res.tier,
      scopes: profile.scopes || res.scopes,
      profileCachedAt: new Date().toISOString(),
      workspaceId: opts.workspace,
    },
    apiUrl,
  );
  await handlePostLoginAutoSync(apiUrl, profile.id || res.accountId || res.userId, token);
  if (!opts.json) {
    printSuccess(`Signed in as ${pc.bold(profile.email || res.email || profile.username || res.accountId || 'account')}`);
    printInfo(`Server:    ${pc.cyan(apiUrl)}`);
    printInfo(`Partition: ${pc.yellow(partitionEnv.partitionKey)}`);
    printInfo(`Data Silo: ${pc.dim(partitionEnv.siloDir)}`);
  }
  return token;
}

export async function authStatusCommand(email: string | undefined, opts: BaseOpts) {
  try {
    const res = await getClient(opts).auth.status(email);
    if (opts.json) return printJson(res);
    console.log('\n' + pc.bold('Authentication methods:'));
    console.log(JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError('Failed to fetch auth status', err);
    process.exit(1);
  }
}

export async function authSigninCommand(
  opts: BaseOpts & { email?: string; password?: string; identifier?: string },
) {
  try {
    const res = await getClient(opts).auth.signin({
      email: opts.email,
      password: opts.password,
      identifier: opts.identifier,
    });
    if (opts.json && !res?.token) return printJson(res);
    if (res?.token) {
      const env = resolveEnvironment(opts);
      await saveOtpSession(res, { ...opts, json: opts.json || undefined }, env.apiUrl, env);
      if (opts.json) printJson({ ...res, token: '[saved]' });
      return;
    }
    printJson(res);
  } catch (err: any) {
    printError('Sign-in failed', err);
    process.exit(1);
  }
}

export async function authOtpSendCommand(email: string, opts: BaseOpts) {
  try {
    const res = await getClient(opts).auth.sendEmailOtp(email);
    if (opts.json) return printJson(res);
    printSuccess(`Verification code sent to ${pc.bold(email)}`);
  } catch (err: any) {
    printError('Failed to send email OTP', err);
    process.exit(1);
  }
}

export async function authOtpVerifyCommand(
  email: string,
  code: string,
  opts: BaseOpts & { name?: string },
) {
  try {
    const res = await getClient(opts).auth.verifyEmailOtp({ email, code, name: opts.name });
    if (res?.token) {
      const env = resolveEnvironment(opts);
      const saved = await saveOtpSession(res, opts, env.apiUrl, env);
      if (opts.json) return printJson({ ...res, token: saved ? '[saved]' : undefined });
      return;
    }
    if (opts.json) return printJson(res);
    printSuccess('OTP verified');
  } catch (err: any) {
    printError('Failed to verify email OTP', err);
    process.exit(1);
  }
}

export async function authTelegramSendCommand(email: string, opts: BaseOpts) {
  try {
    const res = await getClient(opts).auth.sendTelegramOtp(email);
    if (opts.json) return printJson(res);
    printSuccess(`Telegram sign-in code sent for ${pc.bold(email)}`);
  } catch (err: any) {
    printError('Failed to send Telegram OTP', err);
    process.exit(1);
  }
}

export async function authTelegramVerifyCommand(email: string, code: string, opts: BaseOpts) {
  try {
    const res = await getClient(opts).auth.verifyTelegramOtp({ email, code });
    if (res?.token) {
      const env = resolveEnvironment(opts);
      const saved = await saveOtpSession(res, opts, env.apiUrl, env);
      if (opts.json) return printJson({ ...res, token: saved ? '[saved]' : undefined });
      return;
    }
    if (opts.json) return printJson(res);
    printSuccess('Telegram OTP verified');
  } catch (err: any) {
    printError('Failed to verify Telegram OTP', err);
    process.exit(1);
  }
}

export async function authEmailSendCommand(email: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).auth.sendEmailVerification(email);
    if (opts.json) return printJson(res);
    printSuccess(`Verification code sent to ${pc.bold(email)}`);
  } catch (err: any) {
    printError('Failed to send email verification', err);
    process.exit(1);
  }
}

export async function authEmailVerifyCommand(code: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).auth.verifyEmail(code);
    if (opts.json) return printJson(res);
    printSuccess('Email verified');
  } catch (err: any) {
    printError('Failed to verify email', err);
    process.exit(1);
  }
}

export async function authUsernameCommand(username: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).auth.claimUsername(username);
    if (opts.json) return printJson(res);
    printSuccess(`Username set to ${pc.bold(username)}`);
  } catch (err: any) {
    printError('Failed to claim username', err);
    process.exit(1);
  }
}

export async function authPasswordCommand(
  opts: BaseOpts & { masterPass?: string; currentMasterPass?: string; disableManaged?: boolean },
) {
  try {
    const masterPass = opts.masterPass || process.env.KYLRIX_MASTER_PASSWORD;
    if (!masterPass) throw new Error('Provide --master-pass <pass> or set KYLRIX_MASTER_PASSWORD');
    const res = await requireAuthClient(opts).auth.setMasterPassword({
      masterPass,
      currentMasterPass: opts.currentMasterPass,
      disableManaged: opts.disableManaged,
    });
    if (opts.json) return printJson(res);
    printSuccess('Keychain master passphrase configured');
  } catch (err: any) {
    printError('Failed to configure keychain master passphrase', err);
    process.exit(1);
  }
}

export async function profileGetCommand(opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).auth.me();
    if (opts.json) return printJson(res);
    console.log('\n' + pc.bold('Profile:'));
    console.log(`  ID:       ${res.id || ''}`);
    console.log(`  Name:     ${res.name || ''}`);
    console.log(`  Email:    ${res.email || ''}`);
    console.log(`  Username: ${res.username || ''}`);
    console.log(`  Tier:     ${res.tier || 'FREE'}`);
    console.log();
  } catch (err: any) {
    printError('Failed to fetch profile', err);
    process.exit(1);
  }
}

export async function profileUpdateCommand(dataArg: string | undefined, opts: BaseOpts & {
  displayName?: string;
  bio?: string;
  website?: string;
}) {
  try {
    const data: Record<string, unknown> = dataArg ? parseJsonObject(dataArg, 'profile') : {};
    if (opts.displayName !== undefined) data.displayName = opts.displayName;
    if (opts.bio !== undefined) data.bio = opts.bio;
    if (opts.website !== undefined) data.website = opts.website;
    if (Object.keys(data).length === 0) throw new Error('Provide --display-name, --bio, --website, or a JSON payload');
    const res = await requireAuthClient(opts).auth.updateProfile(data);
    if (opts.json) return printJson(res);
    printSuccess('Profile updated');
  } catch (err: any) {
    printError('Failed to update profile', err);
    process.exit(1);
  }
}

export async function preferencesGetCommand(opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).auth.preferences();
    if (opts.json) return printJson(res);
    console.log(JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError('Failed to fetch preferences', err);
    process.exit(1);
  }
}

export async function preferencesUpdateCommand(dataArg: string, opts: BaseOpts) {
  try {
    const data = parseJsonObject(dataArg, 'preferences');
    const res = await requireAuthClient(opts).auth.updatePreferences(data);
    if (opts.json) return printJson(res);
    printSuccess('Preferences updated');
  } catch (err: any) {
    printError('Failed to update preferences', err);
    process.exit(1);
  }
}

export async function notificationsListCommand(opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).auth.notifications();
    if (opts.json) return printJson(res);
    const rows = (res.notifications || []).map((n: any) => ({
      id: n.id,
      type: n.type || '',
      title: n.title || '',
      read: n.readAt || n.isRead ? 'yes' : 'no',
      createdAt: n.createdAt || '',
    }));
    printTable(rows, ['id', 'type', 'title', 'read', 'createdAt']);
    printInfo(`${res.unreadCount ?? 0} unread`);
  } catch (err: any) {
    printError('Failed to list notifications', err);
    process.exit(1);
  }
}

export async function notificationsCountCommand(opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).auth.unreadNotificationCount();
    if (opts.json) return printJson(res);
    console.log(String(res.unreadCount ?? 0));
  } catch (err: any) {
    printError('Failed to count notifications', err);
    process.exit(1);
  }
}

export async function notificationsReadAllCommand(opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).auth.markAllNotificationsRead();
    if (opts.json) return printJson(res);
    printSuccess('All notifications marked as read');
  } catch (err: any) {
    printError('Failed to mark notifications read', err);
    process.exit(1);
  }
}

export async function notificationsReadCommand(id: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).auth.markNotificationRead(id);
    if (opts.json) return printJson(res);
    printSuccess(`Marked notification ${id} as read`);
  } catch (err: any) {
    printError('Failed to mark notification read', err);
    process.exit(1);
  }
}

export async function tokenInfoCommand(opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).auth.tokenInfo();
    if (opts.json) return printJson(res);
    console.log('\n' + pc.bold('Current token:'));
    console.log(JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError('Failed to fetch token info', err);
    process.exit(1);
  }
}

export async function tokenEnclaveCommand(opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).auth.enclave();
    if (opts.json) return printJson(res);
    console.log(JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError('Failed to fetch token enclave', err);
    process.exit(1);
  }
}

export async function tokenScopesCommand(opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).auth.scopes();
    if (opts.json) return printJson(res);
    console.log(JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError('Failed to list scopes', err);
    process.exit(1);
  }
}

export async function tokenScopesUpdateCommand(scopesJson: string, opts: BaseOpts & { mode?: 'grant' | 'replace' }) {
  try {
    let parsed: unknown = scopesJson;
    try {
      parsed = JSON.parse(scopesJson);
    } catch {}
    const scopes = Array.isArray(parsed) ? parsed.map(String) : String(parsed).split(',').map((s) => s.trim()).filter(Boolean);
    const res = await requireAuthClient(opts).auth.updateScopes(scopes, opts.mode === 'replace' ? 'replace' : 'grant');
    if (opts.json) return printJson(res);
    printSuccess(`Token scopes updated (${opts.mode || 'grant'})`);
  } catch (err: any) {
    printError('Failed to update token scopes', err);
    process.exit(1);
  }
}

export async function tokenRevokeCurrentCommand(opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).auth.revokeCurrentToken();
    if (opts.json) return printJson(res);
    printSuccess('Current token revoked');
  } catch (err: any) {
    printError('Failed to revoke current token', err);
    process.exit(1);
  }
}

export async function patListCommand(opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).auth.listPats();
    const items = Array.isArray(res) ? res : Array.isArray((res as any)?.tokens) ? (res as any).tokens : [];
    if (opts.json) return printJson(items);
    printTable(items.map((t: any) => ({
      id: t.id,
      name: t.name || '',
      scopes: Array.isArray(t.scopes) ? t.scopes.join(',') : '',
      expiresAt: t.expiresAt || '',
    })), ['id', 'name', 'scopes', 'expiresAt']);
  } catch (err: any) {
    printError('Failed to list personal access tokens', err);
    process.exit(1);
  }
}

export async function patCreateCommand(
  name: string,
  opts: BaseOpts & { scopes?: string; expiresInDays?: string },
) {
  try {
    const scopes = opts.scopes ? opts.scopes.split(',').map((s) => s.trim()).filter(Boolean) : undefined;
    const res = await requireAuthClient(opts).auth.createPat({
      name,
      scopes,
      expiresInDays: opts.expiresInDays ? parseInt(opts.expiresInDays, 10) : undefined,
    });
    if (opts.json) return printJson(res);
    printSuccess(`Created token "${pc.bold(name)}"`);
    if ((res as any)?.token) printInfo(`Token: ${pc.cyan(String((res as any).token))}`);
  } catch (err: any) {
    printError('Failed to create personal access token', err);
    process.exit(1);
  }
}

export async function patRevokeCommand(patId: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).auth.revokePat(patId);
    if (opts.json) return printJson(res);
    printSuccess(`Revoked token ${patId}`);
  } catch (err: any) {
    printError('Failed to revoke token', err);
    process.exit(1);
  }
}

export async function agentGuideCommand(opts: BaseOpts & { repo?: string; existingVersion?: string }) {
  try {
    const res = await requireAuthClient(opts).auth.guide({
      workspaceId: opts.workspace,
      repo: opts.repo,
      existingVersion: opts.existingVersion,
    });
    if (opts.json) return printJson(res);
    console.log(res.instructionsBlock || res.instructions || JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError('Failed to fetch agent guide', err);
    process.exit(1);
  }
}
