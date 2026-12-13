const { parentPort, workerData } = require('node:worker_threads');

async function extract() {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({
    data: workerData.bytes, isEvalSupported: false, useSystemFonts: false,
    disableFontFace: true, useWasm: false, verbosity: 0, stopAtErrors: true,
  });
  try {
    const doc = await task.promise;
    if (doc.numPages > workerData.maxPages) {
      return { status: 413, error: 'This PDF exceeds the page limit. Upload a shorter excerpt.' };
    }
    const pages = [];
    let length = 0;
    let emptyPages = 0;
    for (let number = 1; number <= doc.numPages; number++) {
      const page = await doc.getPage(number);
      const reader = page.streamTextContent().getReader();
      let text = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        for (const item of value.items) {
          if (!item.str) continue;
          const part = item.str + (item.hasEOL ? '\n' : ' ');
          length += Buffer.byteLength(part);
          if (length > workerData.maxBytes) {
            return { status: 413, error: 'The text exceeds the AI input limit. Upload a shorter excerpt.' };
          }
          text += part;
        }
      }
      if (text.trim()) pages.push(text.trim());
      else emptyPages++;
      page.cleanup();
    }
    if (!pages.length) return { status: 422, error: 'This PDF has no selectable text. Upload a PDF with a text layer.' };
    return { text: pages.join('\n\n'), emptyPages };
  } finally {
    await task.destroy();
  }
}

extract().then(result => parentPort.postMessage(result)).catch(error => {
  parentPort.postMessage({ status: 422, error: error.name === 'PasswordException'
    ? 'This PDF is password protected. Upload an unlocked copy.'
    : 'This PDF could not be read. Try exporting it again.' });
});
