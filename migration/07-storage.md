# 07 — Supabase Storage Inventory

## Bucket

One private bucket:

```text
id:     chapter-content
name:   chapter-content
public: false
```

Created at `supabase/migrations/0004_catalog_and_classes.sql:120-124`.

There are no other buckets in migrations or code. Question images/PDFs share this bucket; there is no separate `question-assets` bucket.

## Object layout

`ContentStorage` (`apps/api/modules/catalog/infrastructure/content-storage.ts`) generates paths:

```text
{folder}/pdf/{uuid}.{ext}          PDF chapter content and question PDFs
{folder}/images/{uuid}.{ext}       image content and question images
{folder}/archives/{uuid}.zip       ZIP archives
```

`folder` is normalized to strip leading/trailing slashes and defaults to `misc` (`:28-30`). Callers use:

- chapter content: `chapterId` (`catalog.app.service.ts:421-520`)
- question assets: `questions/{questionId}` (`catalog.app.service.ts:354-369`)

## Limits and MIME rules

| Kind | Max | Accepted MIME |
|---|---:|---|
| PDF | 15 MB | `application/pdf` or empty type |
| Image | 10 MB | `image/*` |
| ZIP | 50 MB | `application/zip`, `application/x-zip-compressed`, or empty |

Defined at `content-storage.ts:6-9, 37-93`. The ZIP path is stored as DB `kind = 'pdf'` with `mime_type = application/zip` because of the legacy `chapter_contents.kind` check; `toContent()` exposes it as `zip`. Do not “fix” this during storage migration without checking the repository mapping.

## API surface

| Operation | Path:line | Returns |
|---|---|---|
| Upload PDF | `content-storage.ts:38-59` | `{path,mimeType,sizeBytes}` |
| Upload image | `content-storage.ts:61-80` | same |
| Upload ZIP | `content-storage.ts:82-97` | same |
| Download bytes | `content-storage.ts:99-108` | `ArrayBuffer` for the authenticated proxy |
| Signed URL | `content-storage.ts:110-115` | 1-hour URL, or null |
| Remove | `content-storage.ts:117-121` | void; logs failures |

The browser does not upload directly to Supabase. The API receives `File`, uploads with the service-role key, and returns either a signed URL (`listContents`, `decorateQuestions`) or a proxied download (`GET /catalog/content/:id/download`).

## Database references

| Column | Table | Meaning |
|---|---|---|
| `storage_path` | `chapter_contents` | Bucket object key |
| `image_path` | `question_assets` | Bucket object key |
| `pdf_path` | `question_assets` | Bucket object key |
| `url` | `chapter_contents` | External link/note URL; not storage |

Deleting a chapter/question collects storage paths first, deletes the DB row, then removes objects (`catalog.app.service.ts:130-150, 208-220, 330-345, 1120-1125`). If storage removal fails, the DB delete still succeeds and the object is orphaned. The adapter logs but does not throw (`content-storage.ts:117-121`).

## Known unknown: object inventory

The database has **1** `chapter_contents` row and **0** `question_assets` rows live, but the bucket may contain orphaned objects from prior uploads/tests. The audit cannot count or size objects through the database. Before cutover, the execution agent must list the bucket with the Supabase Storage API or dashboard and record:

- object count,
- total bytes,
- path prefixes,
- content types,
- last-modified range.

This is a **hard prerequisite** for choosing local disk vs external object storage.

## Replacement options

### A. Local filesystem on the API host

- Implement `ContentStorage` against a configured root, e.g. `STORAGE_ROOT=/var/lib/testify/content`.
- Keep the same object keys under the root.
- Serve downloads through the existing authenticated API proxy.
- Signed URLs become short-lived API-signed tokens or are replaced by the proxy.
- Pros: no new service, no egress cost, simple backup with the VPS.
- Cons: no horizontal scaling, backup/restore is the operator’s job, disk full is a hard failure.
- Recommended for the current single-VPS, class-scale deployment.

### B. S3-compatible object storage

- Keep the bucket/key model; use an S3 SDK in a new `S3ContentStorage` adapter.
- Presigned URLs can preserve the signed-URL contract.
- Pros: durable, scalable, off-host backups.
- Cons: new credentials, endpoint, region, CORS, lifecycle rules, egress cost.
- Recommended if the deployment will run multiple API instances or needs off-host durability.

### C. Keep Supabase Storage temporarily

- Allowed only as a transitional state; it is not self-hosted and keeps a Supabase dependency.
- Not recommended for the stated goal.

## Migration steps (after the decision)

1. Inventory the bucket (count/bytes/paths).
2. Create the target adapter and a copy script that reads each object and writes it byte-for-byte, preserving the key.
3. Verify checksums for every object.
4. Point the adapter at the new backend; keep the DB paths unchanged.
5. Test upload, signed URL, download proxy, replace, and delete for PDF/image/ZIP.
6. Remove the old objects only after a successful rollback window.

## Risks

- Path rewriting is avoidable; preserve exact keys.
- MIME types must be preserved, especially the ZIP-as-`pdf` compatibility case.
- Signed URL expiry must remain ≤ 1 hour unless the frontend is changed.
- Orphan cleanup is not transactional; do not delete source objects until the new backend is verified.
