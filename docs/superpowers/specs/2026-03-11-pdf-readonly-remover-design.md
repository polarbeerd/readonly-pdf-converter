# PDF Read-Only Remover — Design Spec

## Problem
Visa application PDFs from embassies contain form fields marked as read-only. Users need to remove the read-only flag so they can fill in these fields using Adobe Reader. The visual appearance of the PDF must not change.

## Solution
A simple web app that processes PDFs entirely in the browser, removing the read-only flag from all AcroForm fields and allowing the user to download the unlocked version.

## Architecture

- **Framework:** Next.js 15 (App Router), deployed on Vercel
- **Processing:** 100% client-side using `pdf-lib`
- **Styling:** Tailwind CSS
- **Batch support:** Multiple files, ZIP download via `JSZip`
- **No backend:** No API routes, no file uploads to any server

## Core Logic

```
User drops/selects PDF files
  → Read each as ArrayBuffer
  → PDFDocument.load(bytes)
  → pdf.getForm() → iterate all fields → remove read-only flag
  → pdf.save() → store Uint8Array
  → User downloads individually or as ZIP
```

## UI Components

### Page Layout
- Single page, centered content, max-width container
- Light/white background, minimal aesthetic

### Header
- App title: "PDF Read-Only Remover"
- Subtitle: "Remove read-only restrictions from PDF form fields"

### Drop Zone
- Large dashed-border area, centered
- Accepts `.pdf` files only
- Icon + text: "Drag PDFs here or click to upload"
- Highlights on drag-over

### File List
- Appears after files are added
- Columns: file name, file size, status badge, download button
- Status states: pending, processing (spinner), done (green), error (red + message)

### Actions
- Files are processed automatically upon upload (no manual "Process" button needed)
- "Download All as ZIP" button — appears when 1+ files are done (convenient even for single files)

### Footer
- Privacy note: "Your files never leave your browser. All processing happens locally."

## Error Handling

| Scenario | Behavior |
|----------|----------|
| Non-PDF file | Reject with "Only PDF files are accepted" |
| PDF with no form fields | Warn "No form fields found in this file" |
| Corrupted/unreadable PDF | Show error on that file, continue processing others |
| Password-protected PDF | Show "Password-protected PDFs are not supported" |
| XFA-based PDF (no AcroForm fields) | Show "XFA-based forms are not supported" |

## Tech Stack

| Dependency | Purpose |
|------------|---------|
| Next.js 15 | Framework, Vercel deployment |
| Tailwind CSS | Styling |
| pdf-lib | PDF form field manipulation (client-side) |
| JSZip | Batch ZIP download |
| file-saver | Cross-browser file download triggering |

## Constraints

- AcroForm fields only (XFA forms not supported by pdf-lib)
- No server-side processing — everything runs in the browser
- No file size limit (browser memory is the only constraint)
- Visual appearance of PDFs must not change — only the read-only flag is modified

## Non-Goals

- PDF password removal
- PDF editing/annotation
- PDF viewing/preview
- User accounts or file storage
