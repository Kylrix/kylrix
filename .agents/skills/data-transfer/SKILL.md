# Data Transfer (Export / Import)

Owner surfaces: Settings → General → **Export or Import Your Data**, plus `POST /api/v1/export` and the `export_user_data` MCP tool.

## Canonical exchange format

`lib/data-transfer/format.ts` defines the single format:

```json
{
  "format": "kylrix-export",
  "version": 1,
  "exportedAt": "ISO",
  "userId": "...",
  "plaintext": false,
  "encrypted": true,
  "categories": ["notes", "goals", "forms", "events", "secrets", "codes", "workspaces", "profile"],
  "counts": { "...": 0 },
  "data": {
    "notes": [], "goals": [], "forms": [], "events": [],
    "vault": { "credentials": [], "totpSecrets": [], "workspaces": [] },
    "profile": {}
  }
}
```

- Categories: `notes | goals | forms | events | secrets | codes | workspaces | profile`.
- `data.vault` mirrors the legacy `kylrix-vault` v2 block so old importers keep working.
- **Never rename these keys**; API consumers and the import normalizer depend on them.

## Where the logic lives

| Layer | File |
|---|---|
| Bundle builder (server) | `lib/data-transfer/export.ts` (`buildUserExport`) |
| Server action | `lib/actions/data-transfer.ts` (`exportUserDataAction`) |
| API | `ApiResources.exportUserData` + `GET/POST /api/v1/export` |
| MCP | `export_user_data` in `lib/mcp/dispatch.ts` + `lib/mcp/tool-catalog.ts` |
| Drawer UI | `components/transfer/DataTransferDrawer.tsx` (mobile overlay / desktop right sidebar via settings) |
| Opportunistic decrypt + re-seal | `lib/data-transfer/client-crypto.ts` |
| ZIP unzip (dependency-free) | `lib/data-transfer/zip.ts` |
| Markdown sectioning | `lib/data-transfer/markdown.ts` |
| Import orchestration | `lib/data-transfer/import.ts` |

## Non-obvious rules (do not regress)

1. **Export is raw by default.** Server never decrypts; ciphertext and `dek` wrappers stay intact. Programmatic (API/MCP) callers therefore receive exactly what is stored.
2. **Decryption is client-only.** `decryptBundleSecrets` unwraps each row `dek` with `masterPassCrypto.getMasterKey()` (IV16 + AES-GCM where plaintext is the base64 raw DEK) and decrypts fields encrypted with IV16 + DEK. It deletes `dek` after success.
3. **Refusal still exports.** If the user declines MasterPass on a vault-bearing export, the file is downloaded unchanged and the filename gets `_encrypted` — even when no value happened to be encrypted.
4. **Plaintext import must be re-sealed client-side.** `upsertVaultItemTurso` and `normalizeVaultItemData` throw on plaintext sensitive fields without a wrapped DEK. `sealPlaintextBundleSecrets` creates a fresh DEK per row, wraps it with the MEK (same wire format), and encrypts `name/url/username/password/notes/customFields/card*` (credentials) or `issuer/accountName/secretKey/url` (codes).
5. **Raw encrypted round-trip needs no MEK.** Same-user ciphertext can be inserted as-is; IDs are regenerated but DEKs are not id-bound.
6. **ZIP parsing is hand-rolled** (`DecompressionStream('deflate-raw')`, stored + deflate only) to avoid adding a dependency. The Reader handles files, not folders.
7. **Markdown boundary rule:** H1–H3 split sections; headings matching goal/task words or containing `- [ ]` items suggest `goal`; empty sections suggest `skip`. Low-confidence sections must be confirmed in the drawer.
8. **Import uses existing client paths** (`createNote`, `createGoal`, `createForm`, `createEvent`, `createCredential`, `createTotpSecret`) so workspace stamping, secure ops, and LocalEngine caches keep working.
