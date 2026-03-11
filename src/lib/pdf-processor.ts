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
