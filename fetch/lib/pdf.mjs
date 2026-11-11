// Turns a minutes PDF into plain text lines, keeping the line breaks the clerk laid out.
// Uses pdf.js (the same library browsers use to show PDFs).

import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

export async function pdfToText(buffer) {
  const doc = await getDocument({ data: buffer, isEvalSupported: false, useSystemFonts: false }).promise;
  let out = "";
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let lastY = null;
    for (const item of content.items) {
      if (!("str" in item)) continue;
      const y = item.transform[5];
      if (lastY !== null && Math.abs(y - lastY) > 2) out += "\n";
      out += item.str;
      lastY = y;
    }
    out += "\n";
  }
  await doc.destroy();
  return out;
}
