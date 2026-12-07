---
name: storage
description: Kylrix does not offer file uploads, attachments, voice notes, avatars, or storage buckets. Guidance for keeping that surface removed.
---

# No File Storage (Removed)

Kylrix offers zero file-storage product surfaces. Appwrite Buckets, `StorageService`, the unified file drawer, and the `secureUploadFile` action were removed. Do not reintroduce them.

## 1. What must not exist
- No file inputs (`type="file"`) for note/chat/profile/form attachments or avatars.
- No upload buttons, paperclips that open a file picker, voice/audio recorders, or "choose file" affordances.
- No `secureUploadFile`, `StorageService`, `uploadFile`, `getFileView`, or bucket URL construction.
- No storage-backed object widget branches in the editor or chat previews.

## 2. What replaces attachments
- Object linking only: `ProjectAddObjectModal` / `attachPickedObject` for ideas, goals, secrets, and other ecosystem rows.
- Chat and editor object payloads carry inline text/data-URI URLs when present; never synthesize `/storage/buckets/...` URLs.

## 3. Allowed exceptions (not attachments)
- Data import/export (JSON backup, `.env` credential paste/import) — client-side parsing, no bucket writes.
- OAuth app logos — compressed client-side to an inline data URI stored on the app record.

## 4. Cleanup rules
- Deleting rows must tolerate legacy `storage` shims (`createSystemClient().storage.deleteFile` is a no-op stub).
- Legacy voice-note tags (`[voice:...]`, `__voice_note__:`) may still exist in old content; render/hydrate them defensively but never offer creating new ones.
