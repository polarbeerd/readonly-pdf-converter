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
