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
  const blob = new Blob([pf.result.buffer as ArrayBuffer], { type: 'application/pdf' });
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
