import { getClient } from '../client';
import { printError, printInfo, printJson, printSuccess } from '../formatter';

export async function submitFeedbackCommand(
  message: string | undefined,
  opts: {
    url?: string;
    token?: string;
    workspace?: string;
    title?: string;
    details?: string;
    category?: string;
    module?: string;
    json?: boolean;
  }
) {
  const details = (opts.details || message || '').trim();
  if (!details) {
    printError('Describe the bug or request: `kylrix feedback submit "<details>"` (or --details).');
    process.exit(1);
  }

  const title = (opts.title || details.split('\n')[0]).replace(/\s+/g, ' ').slice(0, 120);

  try {
    // Feedback is intentionally open: this works without `kylrix login`.
    const client = getClient(opts);
    const result = await client.feedback.submit({
      details,
      title,
      category: opts.category,
      module: opts.module,
      source: 'cli',
      metadata: {
        surface: 'cli',
        cliVersion: process.env.KYLRIX_CLI_VERSION || undefined,
        platform: process.platform,
        arch: process.arch,
        node: process.version,
      },
    });

    if (opts.json) {
      printJson(result);
      return;
    }
    printSuccess(`Feedback submitted (${String(result.id).slice(-8)})`);
    printInfo('It landed in the same feedback form as Settings → General.');
  } catch (err: any) {
    printError('Failed to submit feedback', err);
    process.exit(1);
  }
}
