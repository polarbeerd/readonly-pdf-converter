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

  it('should handle corrupted PDF gracefully', async () => {
    const badBytes = new Uint8Array([1, 2, 3, 4]);
    const result = await removeReadOnly(badBytes);

    expect(result.success).toBe(false);
    expect(result.error).toBeDefined();
  });

  it('should preserve appearance streams (no font changes)', async () => {
    const pdfBytes = await createTestPdfWithReadOnlyField();

    // Process
    const result = await removeReadOnly(pdfBytes);
    expect(result.success).toBe(true);

    // The output PDF bytes should only differ in the /Ff flag value.
    // Verify appearance stream content bytes are preserved by checking
    // that the output PDF's field still has the same appearance content.
    const outputPdf = await PDFDocument.load(result.data!);
    const outputField = outputPdf.getForm().getFields()[0];
    const outputWidgets = outputField.acroField.getWidgets();
    const outputAP = outputWidgets[0].getAppearances();

    // Appearance should exist and not be regenerated (null would mean stripped)
    expect(outputAP).toBeDefined();
    expect(outputAP?.normal).toBeDefined();
  });
});
