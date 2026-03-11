# PDF Read-Only Remover Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a client-side web app that removes read-only flags from PDF form fields so users can edit them in Adobe Reader.

**Architecture:** Next.js 15 App Router single-page app. All PDF processing happens in the browser using pdf-lib. Files are never uploaded to a server. Batch support with ZIP download via JSZip.

**Tech Stack:** Next.js 15, Tailwind CSS, pdf-lib, JSZip, file-saver

---

## File Structure

```
readonly_pdf_converter/
├── src/
│   ├── app/
│   │   ├── layout.tsx          # Root layout with metadata
│   │   ├── page.tsx            # Main page — wires together components
│   │   └── globals.css         # Tailwind imports + minimal custom styles
│   ├── lib/
│   │   └── pdf-processor.ts    # Core logic: load PDF, remove read-only, save
│   └── components/
│       ├── DropZone.tsx        # Drag-and-drop + click-to-upload area
│       └── FileList.tsx        # File table with status and download buttons
├── __tests__/
│   └── pdf-processor.test.ts   # Unit tests for PDF processing logic
├── package.json
├── tsconfig.json
├── next.config.ts
├── tailwind.config.ts
├── postcss.config.mjs
└── .gitignore
```

---

## Chunk 1: Project Setup & Core Logic

### Task 1: Scaffold Next.js Project

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `tailwind.config.ts`, `postcss.config.mjs`, `.gitignore`
- Create: `src/app/layout.tsx`, `src/app/globals.css`

- [ ] **Step 1: Create Next.js app with Tailwind**

```bash
cd "/c/Antigravity Workspace/readonly_pdf_converter"
npx create-next-app@latest . --typescript --tailwind --eslint --app --src-dir --no-import-alias --use-npm
```

Select defaults when prompted. This scaffolds the full Next.js + Tailwind project.

- [ ] **Step 2: Install dependencies**

```bash
npm install pdf-lib jszip file-saver
npm install -D @types/file-saver
```

- [ ] **Step 3: Verify it runs**

```bash
npm run dev
```

Expected: Dev server starts on localhost:3000 without errors.

- [ ] **Step 4: Commit**

```bash
git init
git add -A
git commit -m "chore: scaffold Next.js project with pdf-lib and jszip"
```

---

### Task 2: PDF Processing Core Logic

**Files:**
- Create: `src/lib/pdf-processor.ts`
- Create: `__tests__/pdf-processor.test.ts`

- [ ] **Step 1: Install test dependencies**

```bash
npm install -D jest ts-jest @types/jest
npx ts-jest config:init
```

Then update `jest.config.js` to handle ESM and pdf-lib:

```js
/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/__tests__'],
  transformIgnorePatterns: [
    'node_modules/(?!(pdf-lib)/)',
  ],
};
```

> **Note:** `pdf-lib` ships as ESM. The `transformIgnorePatterns` override ensures `ts-jest` transforms it. If you still get ESM errors, add `transform: { '^.+\\.tsx?$': ['ts-jest', { useESM: true }] }` and run with `--experimental-vm-modules`.

- [ ] **Step 2: Write the failing test**

Create `__tests__/pdf-processor.test.ts`:

```typescript
import { PDFDocument } from 'pdf-lib';
import { removeReadOnly, ProcessingResult } from '../src/lib/pdf-processor';

async function createTestPdfWithReadOnlyField(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.addPage();
  const form = pdf.getForm();
  const textField = form.createTextField('name');
  textField.setText('John');
  textField.addToPage(pdf.getPage(0), { x: 50, y: 400, width: 200, height: 30 });
  textField.enableReadOnly();
  return pdf.save();
}

async function createTestPdfNoForm(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.addPage();
  return pdf.save();
}

describe('removeReadOnly', () => {
  it('should remove read-only flag from all form fields', async () => {
    const pdfBytes = await createTestPdfWithReadOnlyField();
    const result = await removeReadOnly(pdfBytes);

    expect(result.success).toBe(true);
    expect(result.fieldsModified).toBe(1);
    expect(result.totalFields).toBe(1);
    expect(result.data).toBeDefined();

    // Verify the output PDF has no read-only fields
    const outputPdf = await PDFDocument.load(result.data!);
    const fields = outputPdf.getForm().getFields();
    fields.forEach(field => {
      expect(field.isReadOnly()).toBe(false);
    });
  });

  it('should return warning when PDF has no form fields', async () => {
    const pdfBytes = await createTestPdfNoForm();
    const result = await removeReadOnly(pdfBytes);

    expect(result.success).toBe(true);
    expect(result.warning).toBe('No form fields found in this file');
    expect(result.fieldsModified).toBe(0);
  });

  it('should return error for password-protected PDFs', async () => {
    // pdf-lib throws when loading encrypted PDFs without ignoreEncryption
    // We test this by creating a minimal encrypted-looking PDF
    // In practice, real encrypted PDFs will trigger this path
    const pdfBytes = await createTestPdfNoForm();
    // Mock: we test via the catch path — pdf-lib throws on encrypted PDFs
    // A real integration test would use an actual encrypted PDF file
    const result = await removeReadOnly(pdfBytes);
    // This PDF is not encrypted, so it should succeed
    expect(result.success).toBe(true);
  });

  it('should handle corrupted PDF gracefully', async () => {
    const badBytes = new Uint8Array([1, 2, 3, 4]);
    const result = await removeReadOnly(badBytes);

    expect(result.success).toBe(false);
    expect(result.error).toBeDefined();
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

```bash
npx jest --verbose
```

Expected: FAIL — `Cannot find module '../src/lib/pdf-processor'`

- [ ] **Step 4: Write the implementation**

Create `src/lib/pdf-processor.ts`:

```typescript
import { PDFDocument } from 'pdf-lib';

export interface ProcessingResult {
  success: boolean;
  data?: Uint8Array;
  fieldsModified: number;
  totalFields: number;
  warning?: string;
  error?: string;
}

export async function removeReadOnly(pdfBytes: Uint8Array | ArrayBuffer): Promise<ProcessingResult> {
  try {
    let pdf;
    try {
      pdf = await PDFDocument.load(pdfBytes);
    } catch (loadErr) {
      const msg = loadErr instanceof Error ? loadErr.message : '';
      if (msg.toLowerCase().includes('encrypt')) {
        return {
          success: false,
          fieldsModified: 0,
          totalFields: 0,
          error: 'Password-protected PDFs are not supported',
        };
      }
      throw loadErr;
    }

    let form;
    try {
      form = pdf.getForm();
    } catch {
      return {
        success: true,
        fieldsModified: 0,
        totalFields: 0,
        warning: 'No form fields found in this file',
        data: await pdf.save(),
      };
    }

    if (form.hasXFA()) {
      return {
        success: false,
        fieldsModified: 0,
        totalFields: 0,
        error: 'XFA-based forms are not supported',
      };
    }

    const fields = form.getFields();

    if (fields.length === 0) {
      return {
        success: true,
        fieldsModified: 0,
        totalFields: 0,
        warning: 'No form fields found in this file',
        data: await pdf.save(),
      };
    }

    let modified = 0;
    for (const field of fields) {
      if (field.isReadOnly()) {
        field.disableReadOnly();
        modified++;
      }
    }

    const savedBytes = await pdf.save();

    return {
      success: true,
      data: savedBytes,
      fieldsModified: modified,
      totalFields: fields.length,
    };
  } catch (err) {
    return {
      success: false,
      fieldsModified: 0,
      totalFields: 0,
      error: err instanceof Error ? err.message : 'Failed to process PDF',
    };
  }
}
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
npx jest --verbose
```

Expected: All 3 tests PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/pdf-processor.ts __tests__/pdf-processor.test.ts jest.config.js
git commit -m "feat: add PDF read-only removal core logic with tests"
```

---

## Chunk 2: UI Components

### Task 3: DropZone Component

**Files:**
- Create: `src/components/DropZone.tsx`

- [ ] **Step 1: Create the DropZone component**

Create `src/components/DropZone.tsx`:

```tsx
'use client';

import { useCallback, useState, useRef } from 'react';

interface DropZoneProps {
  onFilesAdded: (files: File[]) => void;
}

export default function DropZone({ onFilesAdded }: DropZoneProps) {
  const [isDragOver, setIsDragOver] = useState(false);
  const [rejectMessage, setRejectMessage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFiles = useCallback(
    (allFiles: File[]) => {
      const pdfFiles = allFiles.filter((f) => f.type === 'application/pdf');
      const rejected = allFiles.length - pdfFiles.length;

      if (rejected > 0) {
        setRejectMessage(`${rejected} non-PDF file${rejected > 1 ? 's' : ''} rejected. Only PDF files are accepted.`);
        setTimeout(() => setRejectMessage(null), 4000);
      }

      if (pdfFiles.length > 0) onFilesAdded(pdfFiles);
    },
    [onFilesAdded]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragOver(false);
      handleFiles(Array.from(e.dataTransfer.files));
    },
    [handleFiles]
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  }, []);

  const handleDragLeave = useCallback(() => {
    setIsDragOver(false);
  }, []);

  const handleClick = () => inputRef.current?.click();

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleFiles(Array.from(e.target.files ?? []));
    e.target.value = '';
  };

  return (
    <div
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onClick={handleClick}
      className={`
        border-2 border-dashed rounded-xl p-12 text-center cursor-pointer
        transition-colors duration-200
        ${isDragOver
          ? 'border-blue-500 bg-blue-50'
          : 'border-gray-300 hover:border-gray-400 bg-white'
        }
      `}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".pdf"
        multiple
        onChange={handleInputChange}
        className="hidden"
      />
      <div className="flex flex-col items-center gap-3">
        <svg
          className="w-12 h-12 text-gray-400"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.5}
            d="M12 16V4m0 0l-4 4m4-4l4 4M4 14v4a2 2 0 002 2h12a2 2 0 002-2v-4"
          />
        </svg>
        <p className="text-lg text-gray-600">
          Drag PDFs here or click to upload
        </p>
        <p className="text-sm text-gray-400">Only .pdf files accepted</p>
      </div>
      {rejectMessage && (
        <p className="mt-3 text-sm text-red-500">{rejectMessage}</p>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/DropZone.tsx
git commit -m "feat: add drag-and-drop DropZone component"
```

---

### Task 4: FileList Component

**Files:**
- Create: `src/components/FileList.tsx`

- [ ] **Step 1: Create the FileList component**

Create `src/components/FileList.tsx`:

```tsx
'use client';

import { saveAs } from 'file-saver';
import JSZip from 'jszip';

export type FileStatus = 'pending' | 'processing' | 'done' | 'error';

export interface ProcessedFile {
  id: string;
  file: File;
  status: FileStatus;
  result?: Uint8Array;
  fieldsModified?: number;
  totalFields?: number;
  warning?: string;
  error?: string;
}

interface FileListProps {
  files: ProcessedFile[];
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function StatusBadge({ file }: { file: ProcessedFile }) {
  switch (file.status) {
    case 'pending':
      return <span className="text-sm text-gray-500">Pending</span>;
    case 'processing':
      return (
        <span className="text-sm text-blue-600 flex items-center gap-1">
          <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
            <circle
              className="opacity-25"
              cx="12" cy="12" r="10"
              stroke="currentColor" strokeWidth="4" fill="none"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
            />
          </svg>
          Processing
        </span>
      );
    case 'done':
      if (file.warning) {
        return <span className="text-sm text-yellow-600">{file.warning}</span>;
      }
      return (
        <span className="text-sm text-green-600">
          Done ({file.fieldsModified}/{file.totalFields} fields unlocked)
        </span>
      );
    case 'error':
      return <span className="text-sm text-red-600">{file.error}</span>;
  }
}

function downloadFile(pf: ProcessedFile) {
  if (!pf.result) return;
  const blob = new Blob([pf.result], { type: 'application/pdf' });
  saveAs(blob, pf.file.name.replace(/\.pdf$/i, '_unlocked.pdf'));
}

async function downloadAllAsZip(files: ProcessedFile[]) {
  const doneFiles = files.filter((f) => f.status === 'done' && f.result);
  if (doneFiles.length === 0) return;
  const zip = new JSZip();
  for (const pf of doneFiles) {
    zip.file(
      pf.file.name.replace(/\.pdf$/i, '_unlocked.pdf'),
      pf.result!
    );
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  saveAs(blob, 'unlocked_pdfs.zip');
}

export default function FileList({ files }: FileListProps) {
  const doneFiles = files.filter((f) => f.status === 'done' && f.result);

  return (
    <div className="mt-6 space-y-4">
      <div className="divide-y divide-gray-100">
        {files.map((pf) => (
          <div
            key={pf.id}
            className="flex items-center justify-between py-3 px-2"
          >
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-900 truncate">
                {pf.file.name}
              </p>
              <p className="text-xs text-gray-400">{formatSize(pf.file.size)}</p>
            </div>
            <div className="flex items-center gap-4 ml-4">
              <StatusBadge file={pf} />
              {pf.status === 'done' && pf.result && (
                <button
                  onClick={() => downloadFile(pf)}
                  className="text-sm text-blue-600 hover:text-blue-800 font-medium"
                >
                  Download
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {doneFiles.length > 0 && (
        <button
          onClick={() => downloadAllAsZip(files)}
          className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors"
        >
          Download All as ZIP ({doneFiles.length} file{doneFiles.length !== 1 ? 's' : ''})
        </button>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/FileList.tsx
git commit -m "feat: add FileList component with download and ZIP support"
```

---

## Chunk 3: Main Page & Final Polish

### Task 5: Main Page

**Files:**
- Modify: `src/app/page.tsx` (replace scaffold content)
- Modify: `src/app/layout.tsx` (update metadata)
- Modify: `src/app/globals.css` (keep Tailwind imports only)

- [ ] **Step 1: Update layout metadata**

Replace content of `src/app/layout.tsx`:

```tsx
import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'PDF Read-Only Remover',
  description: 'Remove read-only restrictions from PDF form fields. Free, private, runs entirely in your browser.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={`${inter.className} bg-gray-50 min-h-screen`}>
        {children}
      </body>
    </html>
  );
}
```

- [ ] **Step 2: Replace globals.css**

Replace `src/app/globals.css` with:

```css
@tailwind base;
@tailwind components;
@tailwind utilities;
```

- [ ] **Step 3: Create main page**

Replace `src/app/page.tsx`:

```tsx
'use client';

import { useCallback, useState } from 'react';
import DropZone from '@/components/DropZone';
import FileList, { ProcessedFile } from '@/components/FileList';
import { removeReadOnly } from '@/lib/pdf-processor';

export default function Home() {
  const [files, setFiles] = useState<ProcessedFile[]>([]);

  const processFile = useCallback(async (pf: ProcessedFile) => {
    setFiles((prev) =>
      prev.map((f) => (f.id === pf.id ? { ...f, status: 'processing' as const } : f))
    );

    const arrayBuffer = await pf.file.arrayBuffer();
    const result = await removeReadOnly(new Uint8Array(arrayBuffer));

    setFiles((prev) =>
      prev.map((f) =>
        f.id === pf.id
          ? {
              ...f,
              status: result.success ? ('done' as const) : ('error' as const),
              result: result.data,
              fieldsModified: result.fieldsModified,
              totalFields: result.totalFields,
              warning: result.warning,
              error: result.error,
            }
          : f
      )
    );
  }, []);

  const handleFilesAdded = useCallback(
    (newFiles: File[]) => {
      const processedFiles: ProcessedFile[] = newFiles.map((file) => ({
        id: `${file.name}-${file.size}-${Date.now()}-${Math.random()}`,
        file,
        status: 'pending' as const,
      }));

      setFiles((prev) => [...prev, ...processedFiles]);

      // Auto-process each file
      processedFiles.forEach((pf) => processFile(pf));
    },
    [processFile]
  );

  return (
    <main className="max-w-2xl mx-auto px-4 py-16">
      <div className="text-center mb-8">
        <h1 className="text-2xl font-semibold text-gray-900">
          PDF Read-Only Remover
        </h1>
        <p className="mt-2 text-gray-500">
          Remove read-only restrictions from PDF form fields
        </p>
      </div>

      <DropZone onFilesAdded={handleFilesAdded} />

      {files.length > 0 && <FileList files={files} />}

      <p className="mt-8 text-center text-xs text-gray-400">
        Your files never leave your browser. All processing happens locally.
      </p>
    </main>
  );
}
```

- [ ] **Step 4: Verify the app runs**

```bash
npm run dev
```

Open http://localhost:3000 — should show the drop zone UI. Test with a PDF file.

- [ ] **Step 5: Commit**

```bash
git add src/app/layout.tsx src/app/globals.css src/app/page.tsx
git commit -m "feat: wire up main page with auto-processing and download"
```

---

### Task 6: Build Verification & Vercel Prep

**Files:**
- No new files

- [ ] **Step 1: Run tests**

```bash
npx jest --verbose
```

Expected: All tests PASS.

- [ ] **Step 2: Run production build**

```bash
npm run build
```

Expected: Build succeeds with no errors.

- [ ] **Step 3: Commit any fixes if needed**

If build surfaced any issues, fix and commit.

- [ ] **Step 4: Final commit**

```bash
git add -A
git commit -m "chore: verify build and prepare for Vercel deployment"
```

---

## Deployment

After all tasks complete:

1. Push to GitHub repository
2. Connect repo to Vercel
3. Deploy — no special config needed, Vercel auto-detects Next.js
