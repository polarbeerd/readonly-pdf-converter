import { PDFDocument, PDFDict, PDFName, PDFNumber, PDFArray } from 'pdf-lib';

export interface ProcessingResult {
  success: boolean;
  data?: Uint8Array;
  fieldsModified: number;
  totalFields: number;
  warning?: string;
  error?: string;
}

/**
 * Recursively collect all field dictionaries from the AcroForm tree.
 * PDF fields can be nested — parent nodes have /Kids arrays.
 * Terminal fields (widgets) have /Type /Annot or no /Kids.
 */
function collectFieldDicts(dict: PDFDict, results: PDFDict[]): void {
  const kids = dict.lookup(PDFName.of('Kids'));
  if (kids instanceof PDFArray) {
    for (let i = 0; i < kids.size(); i++) {
      const kid = kids.lookup(i);
      if (kid instanceof PDFDict) {
        collectFieldDicts(kid, results);
      }
    }
  }
  // Every node (parent or terminal) can have /Ff flags
  results.push(dict);
}

/**
 * Remove the read-only flag from all form fields by directly modifying
 * the /Ff (field flags) entry in each field dictionary.
 *
 * This works at the raw PDF dictionary level to avoid regenerating
 * appearance streams, which would change fonts and styling.
 *
 * In the PDF spec, /Ff bit 1 (value 1) is the ReadOnly flag.
 */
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

    // Check for XFA using high-level API (safe — doesn't modify anything)
    let hasXFA = false;
    try {
      const form = pdf.getForm();
      hasXFA = form.hasXFA();
    } catch {
      // No form at all — will be caught below
    }

    if (hasXFA) {
      return {
        success: false,
        fieldsModified: 0,
        totalFields: 0,
        error: 'XFA-based forms are not supported',
      };
    }

    // Access the AcroForm dictionary directly from the catalog
    const acroForm = pdf.catalog.lookup(PDFName.of('AcroForm'));
    if (!(acroForm instanceof PDFDict)) {
      return {
        success: true,
        fieldsModified: 0,
        totalFields: 0,
        warning: 'No form fields found in this file',
        data: await pdf.save(),
      };
    }

    const fieldsArray = acroForm.lookup(PDFName.of('Fields'));
    if (!(fieldsArray instanceof PDFArray) || fieldsArray.size() === 0) {
      return {
        success: true,
        fieldsModified: 0,
        totalFields: 0,
        warning: 'No form fields found in this file',
        data: await pdf.save(),
      };
    }

    // Collect all field dictionaries from the tree
    const allDicts: PDFDict[] = [];
    for (let i = 0; i < fieldsArray.size(); i++) {
      const fieldDict = fieldsArray.lookup(i);
      if (fieldDict instanceof PDFDict) {
        collectFieldDicts(fieldDict, allDicts);
      }
    }

    // Count only dicts that actually have an /Ff entry as "fields"
    let totalFields = 0;
    let modified = 0;

    for (const dict of allDicts) {
      const ff = dict.lookup(PDFName.of('Ff'));
      if (ff instanceof PDFNumber) {
        totalFields++;
        const flags = ff.asNumber();
        // Bit 1 (value 1) = ReadOnly
        if (flags & 1) {
          dict.set(PDFName.of('Ff'), PDFNumber.of(flags & ~1));
          modified++;
        }
      }
    }

    // If no fields had /Ff at all, count top-level fields array size
    if (totalFields === 0) {
      totalFields = fieldsArray.size();
    }

    const savedBytes = await pdf.save();

    if (modified === 0 && totalFields > 0) {
      return {
        success: true,
        data: savedBytes,
        fieldsModified: 0,
        totalFields,
        warning: 'No read-only fields found — file is already editable',
      };
    }

    return {
      success: true,
      data: savedBytes,
      fieldsModified: modified,
      totalFields,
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
