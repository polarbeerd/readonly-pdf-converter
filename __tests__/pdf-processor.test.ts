import { PDFDocument } from 'pdf-lib';
import { removeReadOnly } from '../src/lib/pdf-processor';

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
    expect(result.data).toBeDefined();

    // Verify the output PDF has no read-only fields (using pdf-lib to validate)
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

  it('should handle corrupted/non-PDF input gracefully', async () => {
    const badBytes = new Uint8Array([1, 2, 3, 4, 5]);
    const result = await removeReadOnly(badBytes);

    expect(result.success).toBe(false);
    expect(result.error).toBe('Not a valid PDF file');
  });

  it('should preserve file byte-for-byte for uncompressed PDFs', async () => {
    // Use useObjectStreams: false to create a PDF with uncompressed objects
    // (like real embassy PDFs), so the raw byte patching path is tested
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const form = pdf.getForm();
    const textField = form.createTextField('test');
    textField.setText('Value');
    textField.addToPage(pdf.getPage(0), { x: 50, y: 400, width: 200, height: 30 });
    textField.enableReadOnly();
    const pdfBytes = await pdf.save({ useObjectStreams: false });

    const result = await removeReadOnly(pdfBytes);

    expect(result.success).toBe(true);
    expect(result.fieldsModified).toBe(1);
    expect(result.data).toBeDefined();

    const original = new Uint8Array(pdfBytes);
    const modified = result.data!;

    // Same length — no bytes added or removed
    expect(modified.length).toBe(original.length);

    // Count differing bytes — should be minimal (only the /Ff flag digit)
    let diffCount = 0;
    for (let i = 0; i < original.length; i++) {
      if (original[i] !== modified[i]) diffCount++;
    }

    // Only 1 byte should differ (the flag digit: '1' → '0')
    expect(diffCount).toBe(1);
  });

  it('should handle PDF with multiple fields, some read-only some not', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const form = pdf.getForm();

    const field1 = form.createTextField('readonly_field');
    field1.setText('locked');
    field1.addToPage(pdf.getPage(0), { x: 50, y: 400, width: 200, height: 30 });
    field1.enableReadOnly();

    const field2 = form.createTextField('editable_field');
    field2.setText('open');
    field2.addToPage(pdf.getPage(0), { x: 50, y: 350, width: 200, height: 30 });

    const pdfBytes = await pdf.save();
    const result = await removeReadOnly(pdfBytes);

    expect(result.success).toBe(true);
    expect(result.totalFields).toBeGreaterThanOrEqual(2);
    expect(result.fieldsModified).toBe(1); // Only the read-only one
  });
});
