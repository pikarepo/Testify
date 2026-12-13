# Safe files for assignments

This list is the source of truth for file uploads on assignments. The code that
enforces it is `apps/api/modules/catalog/infrastructure/storage/local-content-storage.ts`
(`SAFE_ASSIGNMENT_TYPES`). If you change the code, change this list in the same
commit.

Applies to:

- the teacher file on a file assignment (`POST /catalog/assignments/:id/pdf`)
- the student submission file (`POST /submissions/assignments/:id/file`)

## Allowed files

| Extension       | File kind                        | Declared MIME types accepted                                                                                                             |
| --------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `.pdf`          | PDF                              | `application/pdf`                                                                                                                        |
| `.png`          | PNG image                        | `image/png`                                                                                                                              |
| `.jpg`, `.jpeg` | JPEG image                       | `image/jpeg`                                                                                                                             |
| `.webp`         | WebP image                       | `image/webp`                                                                                                                             |
| `.gif`          | GIF image                        | `image/gif`                                                                                                                              |
| `.docx`         | Word document                    | `application/vnd.openxmlformats-officedocument.wordprocessingml.document`                                                                |
| `.xlsx`         | Excel spreadsheet                | `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `application/vnd.ms-excel`, `application/octet-stream`              |
| `.pptx`         | PowerPoint presentation          | `application/vnd.openxmlformats-officedocument.presentationml.presentation`, `application/vnd.ms-powerpoint`, `application/octet-stream` |
| `.doc`          | Word document (legacy)           | `application/msword`, `application/octet-stream`                                                                                         |
| `.xls`          | Excel spreadsheet (legacy)       | `application/vnd.ms-excel`, `application/octet-stream`                                                                                   |
| `.ppt`          | PowerPoint presentation (legacy) | `application/vnd.ms-powerpoint`, `application/octet-stream`                                                                              |
| `.odt`          | OpenDocument text                | `application/vnd.oasis.opendocument.text`, `application/octet-stream`                                                                    |
| `.csv`          | CSV file                         | `text/csv`, `text/plain`, `application/octet-stream`, empty                                                                              |
| `.txt`          | Text file                        | `text/plain`, `application/octet-stream`, empty                                                                                          |
| `.rtf`          | RTF file                         | `application/rtf`, `text/rtf`, `application/octet-stream`                                                                                |
| `.mp3`          | MP3 audio                        | `audio/mpeg`, `audio/mp3`, `audio/x-mpeg`, `application/octet-stream`                                                                    |
| `.wav`          | WAV audio                        | `audio/wav`, `audio/x-wav`, `audio/wave`, `application/octet-stream`                                                                     |
| `.mp4`          | MP4 video                        | `video/mp4`, `application/octet-stream`, empty                                                                                           |
| `.mov`          | MOV video                        | `video/quicktime`, `application/octet-stream`, empty                                                                                     |
| `.webm`         | WebM video                       | `video/webm`, `application/octet-stream`, empty                                                                                          |
| `.zip`          | ZIP archive                      | `application/zip`, `application/x-zip-compressed`, `application/octet-stream`, empty                                                     |

The extension is read from the file name. The declared MIME type must be in that
row. The bytes must then match the real format:

- PDF starts with `%PDF`.
- PNG, JPEG, GIF, and WebP start with their normal header.
- Word, Excel, PowerPoint (new formats), ODT, and ZIP start with a ZIP header.
- Legacy DOC, XLS, and PPT start with the OLE header `D0 CF 11 E0`.
- MP3 starts with `ID3` or a frame sync byte.
- WAV is a `RIFF` file with `WAVE` at byte 8.
- MP4 and MOV contain the `ftyp` box at byte 4.
- WebM starts with the EBML header `1A 45 DF A3`.
- TXT and CSV must be non-empty and must contain no NUL byte.

## ZIP rules

Every file inside a ZIP is checked too:

- only the extensions in the table above are allowed
- no absolute paths, drive letters, `..` segments, or NUL bytes
- no hidden files, and no files without an extension
- names up to 512 characters
- up to 200 files

## Blocked files

Every extension not in the table is blocked. This includes files that can run
code or open a web page, even when they sit inside a ZIP:

- programs and installers: `.exe`, `.msi`, `.scr`, `.com`, `.pif`, `.app`, `.apk`, `.ipa`, `.dmg`, `.pkg`, `.deb`, `.rpm`, `.jar`, `.war`
- scripts: `.bat`, `.cmd`, `.sh`, `.ps1`, `.vbs`, `.js`, `.mjs`, `.php`, `.asp`, `.aspx`, `.jsp`
- web pages and vector images: `.html`, `.htm`, `.xhtml`, `.svg`
- libraries and shortcuts: `.dll`, `.so`, `.dylib`, `.lnk`, `.reg`
- disk images and databases: `.iso`, `.img`

A file with no extension is blocked. A file with an unknown extension is blocked.

## Limits

- Maximum size: 50 MB for the teacher file and for the student file.
- The HTTP upload route accepts a 60 MB body, so multipart overhead fits.
- Signed download links expire after 1 hour.

## Download safety

The signed-content route sends `X-Content-Type-Options: nosniff` for every file.
It sends `Content-Disposition: inline` only for PDF, images, TXT, CSV, MP3, WAV,
MP4, and WebM. All other types download as an attachment.

## Rejection message

> This file type is not allowed. Use a safe file such as PDF, Word, Excel,
> PowerPoint, image, text, CSV, audio, video, or ZIP, up to 50 MB.
