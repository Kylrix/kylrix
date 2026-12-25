import fs from 'node:fs';
import pc from 'picocolors';
import { requireAuthClient } from '../client';
import { printError, printJson, printSuccess, printTable } from '../formatter';

type AdminOpts = { url?: string; token?: string; json?: boolean };

function client(opts: AdminOpts) {
  return requireAuthClient(opts);
}

function parseIds(value: string | undefined): string[] {
  return String(value || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function writeIfRequested(content: string, filename: string, out: string | undefined): string | null {
  if (!out) return null;
  fs.writeFileSync(out, content, { encoding: 'utf8', mode: 0o600 });
  return out;
}

export async function adminStatusCommand(opts: AdminOpts) {
  try {
    const api = client(opts);
    const profile = await api.auth.me();
    const tokenInfo = await api.auth.tokenInfo();

    let authorized = false;
    let accessError: string | null = null;
    try {
      await api.admin.operation('seal.status');
      authorized = true;
    } catch (err: any) {
      accessError = err?.message || 'Admin access check failed';
    }

    if (opts.json) {
      printJson({
        isAdmin: authorized,
        accessError,
        userId: profile.id,
        email: profile.email,
        scopes: profile.scopes,
        tokenKind: (tokenInfo as any)?.kind,
        rateLimits: (tokenInfo as any)?.rateLimits,
      });
      return;
    }

    console.log('\n' + pc.bold('Kylrix Instance & Admin Verification:'));
    console.log(
      `  Admin Status:     ${
        authorized ? pc.green(pc.bold('AUTHORIZED ADMIN')) : pc.yellow('Not authorized')
      }`,
    );
    if (!authorized) {
      console.log(
        pc.dim('                    Requires a personal PAT/OAuth token, ADMINS allowlist, and security:write.'),
      );
      if (accessError) console.log(pc.dim(`                    ${accessError}`));
    }
    console.log(`  Actor User ID:    ${profile.id}`);
    console.log(`  Identity Email:   ${profile.email || 'N/A'}`);
    console.log(`  Account Tier:     ${profile.tier}`);
    console.log(`  Token Scopes:     ${profile.scopes?.join(', ') || '*'}`);
    console.log(`  Edge Shield:      ${pc.green('Active (Bot & Burst Protected)')}`);
    console.log();
  } catch (err: any) {
    printError('Failed to verify admin status', err);
    process.exit(1);
  }
}

export async function adminStatsCommand(opts: AdminOpts) {
  try {
    const stats = await client(opts).admin.operation('stats');
    if (opts.json) {
      printJson(stats);
      return;
    }
    const rows = [
      { metric: 'Users', value: stats.totalUsers },
      { metric: 'New users (7d)', value: stats.newUsers7d },
      { metric: 'Active sessions', value: stats.activeSessions },
      { metric: 'Pro users', value: stats.proUsers },
      { metric: 'Teams users', value: stats.teamsUsers },
      { metric: 'Workspaces', value: stats.workspaces },
      { metric: 'Ideas', value: stats.ideas },
      { metric: 'Goals', value: stats.goals },
      { metric: 'Events', value: stats.events },
      { metric: 'Forms', value: stats.forms },
      { metric: 'Flows', value: stats.workflows },
      { metric: 'Vault items', value: stats.vaultItems },
      { metric: 'Revenue USD', value: stats.revenueUsd },
      { metric: 'Revenue (30d)', value: stats.revenue30dUsd },
      { metric: 'Webhook failures (24h)', value: stats.webhookFailures24h },
      { metric: 'Audit events (24h)', value: stats.auditEvents24h },
      { metric: 'Generated at', value: stats.generatedAt },
    ];
    printTable(rows, ['metric', 'value']);
  } catch (err: any) {
    printError('Failed to load admin stats', err);
    process.exit(1);
  }
}

export async function adminUsersCommand(
  opts: AdminOpts & { search?: string; verified?: boolean; limit?: string },
) {
  try {
    const result = await client(opts).admin.operation('users.list', {
      search: opts.search || '',
      verifiedOnly: Boolean(opts.verified),
      limit: opts.limit ? parseInt(opts.limit, 10) : 100,
    });
    if (opts.json) {
      printJson(result);
      return;
    }
    const rows = (result.users || []).map((user: any) => ({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      verified: user.emailVerification ? 'yes' : 'no',
      joined: user.joinDate,
    }));
    printTable(rows, ['id', 'name', 'email', 'role', 'verified', 'joined']);
    if (result.hasMore) {
      console.log(pc.dim(`\nShowing ${rows.length} of ${result.rawTotal} users.`));
    }
  } catch (err: any) {
    printError('Failed to list admin users', err);
    process.exit(1);
  }
}

export async function adminCouponsListCommand(opts: AdminOpts) {
  try {
    const coupons = await client(opts).admin.operation('coupons.list');
    if (opts.json) {
      printJson(coupons);
      return;
    }
    const rows = (coupons || []).map((coupon: any) => ({
      id: coupon.id,
      status: coupon.status,
      discount: `${coupon.discountPercent}%`,
      used: `${coupon.redemptionCount}/${coupon.redemptionLimit}`,
      target: coupon.targetUserId || 'open',
      expires: coupon.expiresAt || 'never',
      title: coupon.title || '',
    }));
    printTable(rows, ['id', 'status', 'discount', 'used', 'target', 'expires', 'title']);
  } catch (err: any) {
    printError('Failed to list admin coupons', err);
    process.exit(1);
  }
}

export async function adminCouponCreateCommand(
  opts: AdminOpts & {
    discount?: string;
    users?: string;
    title?: string;
    note?: string;
    limit?: string;
    months?: string;
    plan?: string;
    expires?: string;
  },
) {
  try {
    const discount = Number(opts.discount);
    if (!Number.isFinite(discount)) throw new Error('Pass --discount <percent>');
    const input = {
      userIds: parseIds(opts.users),
      discountPercent: discount,
      title: opts.title,
      note: opts.note,
      redemptionLimit: opts.limit ? parseInt(opts.limit, 10) : 1,
      months: opts.months ? parseInt(opts.months, 10) : 1,
      planId: opts.plan || 'PRO_MONTH',
      expiresAt: opts.expires,
    };
    const result = await client(opts).admin.operation('coupons.create', input);
    if (opts.json) {
      printJson(result);
      return;
    }
    printSuccess(`Created ${result.count} coupon(s)`);
    printTable(
      (result.coupons || []).map((coupon: any) => ({
        id: coupon.id,
        discount: `${coupon.discountPercent}%`,
        target: coupon.targetUserId || 'open',
        expires: coupon.expiresAt || 'never',
      })),
      ['id', 'discount', 'target', 'expires'],
    );
  } catch (err: any) {
    printError('Failed to create admin coupon', err);
    process.exit(1);
  }
}

export async function adminCouponRevokeCommand(id: string, opts: AdminOpts) {
  try {
    const result = await client(opts).admin.operation('coupons.revoke', { couponId: id });
    if (opts.json) printJson(result);
    else printSuccess(`Revoked coupon "${id}"`);
  } catch (err: any) {
    printError(`Failed to revoke coupon "${id}"`, err);
    process.exit(1);
  }
}

export async function adminCouponDeleteCommand(id: string, opts: AdminOpts) {
  try {
    const result = await client(opts).admin.operation('coupons.delete', { couponId: id });
    if (opts.json) printJson(result);
    else printSuccess(`Deleted coupon "${id}"`);
  } catch (err: any) {
    printError(`Failed to delete coupon "${id}"`, err);
    process.exit(1);
  }
}

export async function adminEmailsCommand(
  opts: AdminOpts & { ids?: string; template?: string },
) {
  try {
    const recipientIds = parseIds(opts.ids);
    if (recipientIds.length === 0) throw new Error('Pass --ids <comma-separated user ids>');
    const result = await client(opts).admin.operation('emails.send', {
      recipientIds,
      templateId: opts.template || 'welcome',
    });
    if (opts.json) {
      printJson(result);
      return;
    }
    printSuccess(`Sent ${result.sent} admin email(s)`);
    printTable(result.results || [], ['email', 'status']);
  } catch (err: any) {
    printError('Failed to send admin emails', err);
    process.exit(1);
  }
}

type AdminEmailTemplateOpts = AdminOpts & {
  name?: string;
  subject?: string;
  body?: string;
  file?: string;
  description?: string;
  preview?: string;
  fromName?: string;
  fromEmail?: string;
  replyTo?: string;
  category?: string;
};

function adminEmailBodyFrom(opts: AdminEmailTemplateOpts): string | undefined {
  if (opts.file) return fs.readFileSync(opts.file, 'utf-8');
  return opts.body;
}

export async function adminEmailTemplatesCommand(opts: AdminOpts) {
  try {
    const templates = await client(opts).admin.operation('emails.templates.list');
    if (opts.json) {
      printJson(templates);
      return;
    }
    printTable(
      (templates || []).map((template: any) => ({
        id: template.id,
        name: template.name,
        subject: template.subject,
        category: template.category,
        draft: template.loopsCampaignId ? template.loopsSyncedAt || 'linked' : 'none',
        updated: template.updatedAt,
      })),
      ['id', 'name', 'subject', 'category', 'draft', 'updated'],
    );
  } catch (err: any) {
    printError('Failed to list email templates', err);
    process.exit(1);
  }
}

export async function adminEmailTemplateCreateCommand(opts: AdminEmailTemplateOpts) {
  try {
    const body = adminEmailBodyFrom(opts);
    if (!opts.name) throw new Error('Pass --name <template name>');
    if (!opts.subject) throw new Error('Pass --subject <subject>');
    if (!body) throw new Error('Pass --body <markdown> or --file <path>');
    const input: Record<string, unknown> = {
      name: opts.name,
      subject: opts.subject,
      body,
    };
    if (opts.description !== undefined) input.description = opts.description;
    if (opts.preview !== undefined) input.previewText = opts.preview;
    if (opts.fromName !== undefined) input.fromName = opts.fromName;
    if (opts.fromEmail !== undefined) input.fromEmail = opts.fromEmail;
    if (opts.replyTo !== undefined) input.replyToEmail = opts.replyTo;
    if (opts.category !== undefined) input.category = opts.category;
    const created = await client(opts).admin.operation('emails.templates.create', input);
    if (opts.json) {
      printJson(created);
      return;
    }
    printSuccess(`Created template "${created.name}" (${created.id})`);
  } catch (err: any) {
    printError('Failed to create email template', err);
    process.exit(1);
  }
}

export async function adminEmailTemplateUpdateCommand(
  id: string,
  opts: AdminEmailTemplateOpts,
) {
  try {
    const body = adminEmailBodyFrom(opts);
    const patch: Record<string, unknown> = { templateId: id };
    if (opts.name !== undefined) patch.name = opts.name;
    if (opts.subject !== undefined) patch.subject = opts.subject;
    if (body !== undefined) patch.body = body;
    if (opts.description !== undefined) patch.description = opts.description;
    if (opts.preview !== undefined) patch.previewText = opts.preview;
    if (opts.fromName !== undefined) patch.fromName = opts.fromName;
    if (opts.fromEmail !== undefined) patch.fromEmail = opts.fromEmail;
    if (opts.replyTo !== undefined) patch.replyToEmail = opts.replyTo;
    if (opts.category !== undefined) patch.category = opts.category;
    if (Object.keys(patch).length <= 1) throw new Error('Pass at least one field to update');
    const updated = await client(opts).admin.operation('emails.templates.update', patch);
    if (opts.json) {
      printJson(updated);
      return;
    }
    printSuccess(`Updated template "${updated.name}" (${updated.id})`);
  } catch (err: any) {
    printError(`Failed to update email template "${id}"`, err);
    process.exit(1);
  }
}

export async function adminEmailTemplateDeleteCommand(id: string, opts: AdminOpts) {
  try {
    const result = await client(opts).admin.operation('emails.templates.delete', {
      templateId: id,
    });
    if (opts.json) {
      printJson(result);
      return;
    }
    printSuccess(`Deleted email template "${id}"`);
    if (result.loopsDraftDeleted) console.log(pc.dim('Deleted the linked Loops draft campaign.'));
    if (result.warning) console.log(pc.yellow(result.warning));
  } catch (err: any) {
    printError(`Failed to delete email template "${id}"`, err);
    process.exit(1);
  }
}

export async function adminEmailRecipientsCommand(
  opts: AdminOpts & {
    search?: string;
    limit?: string;
    offset?: string;
    includeUnverified?: boolean;
  },
) {
  try {
    const result = await client(opts).admin.operation('emails.recipients.list', {
      search: opts.search || '',
      verifiedOnly: !opts.includeUnverified,
      limit: opts.limit ? parseInt(opts.limit, 10) : 100,
      offset: opts.offset ? parseInt(opts.offset, 10) : 0,
    });
    if (opts.json) {
      printJson(result);
      return;
    }
    printTable(
      (result.recipients || []).map((recipient: any) => ({
        id: recipient.id,
        username: recipient.username,
        source: recipient.usernameSource,
        name: recipient.name,
        email: recipient.email,
        verified: recipient.emailVerified ? 'yes' : 'no',
      })),
      ['id', 'username', 'source', 'name', 'email', 'verified'],
    );
    console.log(
      pc.dim(
        `\nShowing ${result.total || 0} of ${result.rawTotal || 0} matching emails · ${result.verifiedCount || 0} verified.`,
      ),
    );
  } catch (err: any) {
    printError('Failed to list email recipients', err);
    process.exit(1);
  }
}

export async function adminEmailLoopsCommand(opts: AdminOpts) {
  try {
    const status = await client(opts).admin.operation('emails.loops.status');
    if (opts.json) {
      printJson(status);
      return;
    }
    console.log(
      status.configured
        ? pc.green(pc.bold('Loops API configured'))
        : pc.yellow(pc.bold('Loops API not configured (LOOPS_API)')),
    );
    if (status.error) console.log(pc.yellow(status.error));
    printTable(
      (status.lists || []).map((list: any) => ({
        id: list.id,
        name: list.name,
        public: list.isPublic ? 'yes' : 'no',
        description: list.description || '',
      })),
      ['id', 'name', 'public', 'description'],
    );
    console.log(pc.dim(`Custom properties: ${(status.contactProperties || []).map((p: any) => p.name).join(', ') || 'none'}`));
  } catch (err: any) {
    printError('Failed to load Loops email status', err);
    process.exit(1);
  }
}

export async function adminEmailListCreateCommand(
  name: string,
  opts: AdminOpts & { description?: string; public?: boolean },
) {
  try {
    const created = await client(opts).admin.operation('emails.lists.create', {
      name,
      description: opts.description || '',
      isPublic: Boolean(opts.public),
    });
    if (opts.json) {
      printJson(created);
      return;
    }
    printSuccess(`Created mailing list "${created.name}" (${created.id})`);
  } catch (err: any) {
    printError('Failed to create mailing list', err);
    process.exit(1);
  }
}

export async function adminEmailContactsSyncCommand(
  opts: AdminOpts & {
    ids?: string;
    all?: boolean;
    exclude?: string;
    list?: string;
    search?: string;
    limit?: string;
    includeUnverified?: boolean;
  },
) {
  try {
    const input: Record<string, unknown> = {
      recipientIds: opts.all ? [] : parseIds(opts.ids),
      selectAllMatching: Boolean(opts.all),
      excludedRecipientIds: parseIds(opts.exclude),
      search: opts.search || '',
      verifiedOnly: !opts.includeUnverified,
      limit: opts.limit ? parseInt(opts.limit, 10) : 100,
    };
    if (opts.list) input.mailingListId = opts.list;
    const result = await client(opts).admin.operation('emails.contacts.sync', input);
    if (opts.json) {
      printJson(result);
      return;
    }
    printSuccess(`Synced ${result.synced} of ${result.total} contact(s) to Loops`);
    printTable(
      (result.results || []).map((entry: any) => ({
        email: entry.email,
        username: entry.username,
        source: entry.usernameSource,
        status: entry.status,
        error: entry.error || '',
      })),
      ['email', 'username', 'source', 'status', 'error'],
    );
  } catch (err: any) {
    printError('Failed to sync contacts to Loops', err);
    process.exit(1);
  }
}

export async function adminEmailCampaignPrepareCommand(
  templateId: string,
  opts: AdminOpts & {
    ids?: string;
    all?: boolean;
    exclude?: string;
    list?: string;
    name?: string;
    search?: string;
    limit?: string;
    includeUnverified?: boolean;
  },
) {
  try {
    if (!opts.list) throw new Error('Pass --list <mailing-list-id> for the campaign audience');
    const input: Record<string, unknown> = {
      templateId,
      recipientIds: opts.all ? [] : parseIds(opts.ids),
      selectAllMatching: Boolean(opts.all),
      excludedRecipientIds: parseIds(opts.exclude),
      mailingListId: opts.list,
      search: opts.search || '',
      verifiedOnly: !opts.includeUnverified,
      limit: opts.limit ? parseInt(opts.limit, 10) : 100,
    };
    if (opts.name) input.campaignName = opts.name;
    const result = await client(opts).admin.operation('emails.campaign.prepare', input);
    if (opts.json) {
      printJson(result);
      return;
    }
    printSuccess(
      `Prepared Loops draft "${result.templateName || templateId}" (${result.campaign?.status || 'Draft'}) for ${result.total} recipient(s) — nothing was sent`,
    );
    console.log(
      pc.dim(
        `Contacts synced: ${result.contactsSynced}; failed: ${result.contactsFailed}`,
      ),
    );
    if (result.campaign?.url) {
      console.log(pc.dim(`Open in Loops to send: ${result.campaign.url}`));
    }
    const failedContacts = (result.contactResults || []).filter(
      (entry: any) => entry.status === 'failed',
    );
    if (failedContacts.length > 0) {
      printTable(
        failedContacts.map((entry: any) => ({
          email: entry.email,
          username: entry.username,
          status: entry.status,
          error: entry.error || '',
        })),
        ['email', 'username', 'status', 'error'],
      );
    }
  } catch (err: any) {
    printError(`Failed to prepare campaign for "${templateId}"`, err);
    process.exit(1);
  }
}

export async function adminEmailCampaignSyncCommand(
  templateId: string,
  opts: AdminOpts & { list?: string; name?: string },
) {
  try {
    const input: Record<string, unknown> = { templateId };
    if (opts.list !== undefined) input.mailingListId = opts.list || null;
    if (opts.name) input.campaignName = opts.name;
    const result = await client(opts).admin.operation('emails.campaign.sync', input);
    if (opts.json) {
      printJson(result);
      return;
    }
    printSuccess(
      `Synced Loops draft "${result.template?.name || templateId}" (${result.campaign?.status || 'Draft'}) — nothing was sent`,
    );
    if (result.campaign?.url) console.log(pc.dim(`Review in Loops: ${result.campaign.url}`));
  } catch (err: any) {
    printError('Failed to sync Loops draft campaign', err);
    process.exit(1);
  }
}

export async function adminEmailCampaignRenderCommand(
  templateId: string,
  opts: AdminOpts & { username?: string },
) {
  try {
    const result = await client(opts).admin.operation('emails.campaign.render', {
      templateId,
      username: opts.username || 'there',
    });
    if (opts.json) {
      printJson(result);
      return;
    }
    console.log(result.html);
  } catch (err: any) {
    printError(`Failed to render email campaign "${templateId}"`, err);
    process.exit(1);
  }
}

export async function adminEmailCampaignPreviewCommand(
  templateId: string,
  opts: AdminOpts & { emails?: string; username?: string },
) {
  try {
    const emails = parseIds(opts.emails);
    if (emails.length === 0) throw new Error('Pass --emails with at least one address');
    const result = await client(opts).admin.operation('emails.campaign.preview', {
      templateId,
      emails,
      username: opts.username || 'there',
    });
    if (opts.json) {
      printJson(result);
      return;
    }
    printSuccess(
      `Sent Loops test preview for "${templateId}" to ${result.emails?.join(', ') || emails.join(', ')}`,
    );
  } catch (err: any) {
    printError(`Failed to send preview for email campaign "${templateId}"`, err);
    process.exit(1);
  }
}

export async function adminBillingCommand(
  opts: AdminOpts & { search?: string; provider?: string; status?: string; limit?: string },
) {
  try {
    const result = await client(opts).admin.operation('billing.overview', {
      search: opts.search,
      provider: opts.provider,
      status: opts.status,
      limit: opts.limit ? parseInt(opts.limit, 10) : 100,
    });
    if (opts.json) {
      printJson(result);
      return;
    }
    const summary = result.summary || {};
    printTable(
      [
        { metric: 'Transactions', value: summary.totalTransactions },
        { metric: 'Completed', value: summary.completedTransactions },
        { metric: 'Pending', value: summary.pendingTransactions },
        { metric: 'Failed', value: summary.failedTransactions },
        { metric: 'Revenue USD', value: summary.revenueUsd },
        { metric: 'Revenue (30d)', value: summary.revenue30dUsd },
        { metric: 'Active subscriptions', value: summary.activeSubscriptions },
        { metric: 'Webhook failures (24h)', value: summary.webhookFailures24h },
      ],
      ['metric', 'value'],
    );
    const rows = (result.transactions || []).map((tx: any) => ({
      id: tx.id,
      user: tx.userEmail || tx.userName || tx.userId,
      plan: tx.plan,
      amount: tx.amountUsd,
      status: tx.status,
      provider: tx.provider,
      created: tx.createdAt,
    }));
    printTable(rows, ['id', 'user', 'plan', 'amount', 'status', 'provider', 'created']);
    if (result.hasMore) console.log(pc.dim(`\nMore transactions available (${result.filteredTotal} total).`));
  } catch (err: any) {
    printError('Failed to load admin billing overview', err);
    process.exit(1);
  }
}

export async function adminSealCommand(opts: AdminOpts) {
  try {
    const result = await client(opts).admin.operation('seal.status');
    if (opts.json) {
      printJson(result);
      return;
    }
    printTable(
      [
        { metric: 'Active version', value: result.version ?? 'none' },
        { metric: 'Status', value: result.status ?? 'unknown' },
        { metric: 'Origin', value: result.origin ?? 'unknown' },
        { metric: 'Rotated at', value: result.rotatedAt ?? 'never' },
        { metric: 'Superseded roots', value: result.supersededRoots },
        { metric: 'Seal-key users', value: result.sealKeyUsers },
        { metric: 'Managed users', value: result.managedUsers },
      ],
      ['metric', 'value'],
    );
  } catch (err: any) {
    printError('Failed to load seal key status', err);
    process.exit(1);
  }
}

export async function adminExportCommand(
  opts: AdminOpts & { kind?: string; format?: string; out?: string },
) {
  try {
    const result = await client(opts).admin.operation('exports.generate', {
      kind: opts.kind || 'platform',
      format: opts.format === 'json' ? 'json' : 'csv',
    });
    const written = writeIfRequested(result.content, result.filename, opts.out);
    if (opts.json) {
      printJson({ ...result, content: written ? undefined : result.content, written });
      return;
    }
    printSuccess(
      `Generated ${result.filename} (${result.recordCount} record(s), ${result.format.toUpperCase()})`,
    );
    if (written) {
      console.log(pc.dim(`Wrote ${written} with mode 0600.`));
    } else {
      console.log(pc.dim('Pass --out <path> to save the file.'));
      const preview = String(result.content || '').slice(0, 2000);
      if (preview) console.log('\n' + preview + (result.content.length > preview.length ? '\n…' : ''));
    }
  } catch (err: any) {
    printError('Failed to generate admin export', err);
    process.exit(1);
  }
}

export async function adminDocumentCommand(
  opts: AdminOpts & { kind?: string; transaction?: string; out?: string },
) {
  try {
    const result = await client(opts).admin.operation('documents.generate', {
      kind: opts.kind === 'transaction' ? 'transaction' : 'platform',
      transactionId: opts.transaction,
    });
    const written = writeIfRequested(result.content, result.filename, opts.out);
    if (opts.json) {
      printJson({ ...result, content: written ? undefined : result.content, written });
      return;
    }
    printSuccess(`Generated ${result.filename}`);
    if (written) console.log(pc.dim(`Wrote ${written} with mode 0600.`));
    else console.log(pc.dim('Pass --out <path> to save the document.'));
  } catch (err: any) {
    printError('Failed to generate admin document', err);
    process.exit(1);
  }
}

export async function adminAiCommand(
  question: string | undefined,
  opts: AdminOpts,
) {
  try {
    const result = await client(opts).admin.operation('ai.analyze', {
      question: question || '',
    });
    if (opts.json) {
      printJson(result);
      return;
    }
    console.log('\n' + pc.bold('Admin AI briefing'));
    console.log(pc.dim('─'.repeat(40)));
    console.log(result.analysis);
    console.log(pc.dim(`\nSource: ${result.provider}${result.configured ? '' : ' (deterministic rules)'}`));
    if (result.note) console.log(pc.dim(result.note));
  } catch (err: any) {
    printError('Failed to run admin AI analysis', err);
    process.exit(1);
  }
}

export async function adminAuditCommand(
  opts: AdminOpts & {
    action?: string;
    prefix?: string;
    status?: string;
    source?: string;
    actor?: string;
    resource?: string;
    limit?: string;
    before?: string;
  },
) {
  try {
    const result = await client(opts).admin.audit({
      action: opts.action,
      actionPrefix: opts.prefix,
      status: opts.status,
      source: opts.source,
      actorUserId: opts.actor,
      resourceType: opts.resource,
      limit: opts.limit ? parseInt(opts.limit, 10) : 50,
      before: opts.before,
    });
    if (opts.json) {
      printJson(result);
      return;
    }
    const rows = (result.entries || []).map((entry: any) => ({
      at: entry.createdAt,
      action: entry.action,
      status: entry.status,
      actor: entry.actorEmail || entry.actorUserId || '',
      resource: `${entry.resourceType || ''}${entry.resourceId ? ':' + entry.resourceId : ''}`,
      source: entry.source,
    }));
    printTable(rows, ['at', 'action', 'status', 'actor', 'resource', 'source']);
    if (result.nextCursor) console.log(pc.dim(`\nNext cursor: ${result.nextCursor}`));
  } catch (err: any) {
    printError('Failed to load admin audit logs', err);
    process.exit(1);
  }
}
