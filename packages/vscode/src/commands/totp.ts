import * as vscode from 'vscode';
import { LocalStore } from '@/packages/cli/src/local/store';
import { generateTotp } from '@/packages/cli/src/crypto/totp';

export async function copyTotpCodeCommand(totpId?: string) {
  try {
    if (!totpId) {
      const items = LocalStore.listTotp();
      if (items.length === 0) {
        vscode.window.showInformationMessage('No TOTP accounts available.');
        return;
      }
      const selected = await vscode.window.showQuickPick(
        items.map((t) => ({ label: t.name, description: t.account || t.issuer, totpId: t.id })),
        { placeHolder: 'Select 2FA account to generate & copy code' }
      );
      if (!selected) return;
      totpId = selected.totpId;
    }

    const item = LocalStore.getTotp(totpId!);
    const { code, remainingSeconds } = generateTotp(item.secret);

    await vscode.env.clipboard.writeText(code);
    vscode.window.showInformationMessage(`Copied 2FA Code [ ${code} ] for "${item.name}" (${remainingSeconds}s remaining).`);
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to copy TOTP code: ${err.message}`);
  }
}

export async function addTotpCommand(refreshCb?: () => void) {
  try {
    const name = await vscode.window.showInputBox({
      prompt: 'Enter 2FA Account Name / Service',
      placeHolder: 'e.g. GitHub - myaccount',
    });

    if (!name) return;

    const secret = await vscode.window.showInputBox({
      prompt: 'Enter Base32 TOTP Secret Seed',
      placeHolder: 'JBSWY3DPEHPK3PXP',
      password: true,
    });

    if (!secret) return;

    const issuer = await vscode.window.showInputBox({
      prompt: 'Issuer (optional)',
      placeHolder: 'e.g. GitHub, Google',
    });

    LocalStore.createTotp({
      name,
      secret,
      issuer,
    });

    vscode.window.showInformationMessage(`Added 2FA TOTP account "${name}"`);
    if (refreshCb) refreshCb();
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to add TOTP: ${err.message}`);
  }
}
