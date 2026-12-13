const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { PDFDocument } = require('pdf-lib');
const { ai } = require('../config/env');
const { readPdf } = require('../lib/aiPdf');
const { generate, buildTask } = require('../lib/aiGeneration');
const { marker, signature } = require('../lib/aiRelease');

async function verify() {
  if (!ai.baseUrl && process.argv.includes('--if-configured')) {
    console.log('AI provider unconfigured. The AI tools stay on the roadmap.');
    return;
  }
  const doc = await PDFDocument.create();
  const layout = { x: 40, y: 700, size: 12, lineHeight: 18 };
  doc.addPage().drawText('The Cedar reservoir stores rainwater for summer irrigation.\nIts capacity is 750 litres. A float gauge measures the water level.', layout);
  doc.addPage().drawText('A mesh filter catches leaves before water enters the reservoir.\nGravity moves water from the reservoir to the garden beds.', layout);
  const { text } = await readPdf(await doc.save(), 2);
  assert.match(text, /Gravity/);
  for (const tool of ['summarize', 'notes', 'mcq']) {
    const result = await generate(tool, buildTask(tool), text);
    assert.match(JSON.stringify(result), /reservoir|rainwater|irrigation/i);
    assert.match(JSON.stringify(result), /750|float|mesh|gravity|leaves/i);
    console.log(tool + ' passed real PDF generation and source checks.');
    if (process.argv.includes('--show-results')) console.log(JSON.stringify(result, null, 2));
  }
  const temp = marker + '.' + process.pid;
  await fs.writeFile(temp, JSON.stringify({ signature: signature(), verifiedAt: new Date() }));
  await fs.rename(temp, marker);
}
verify().catch(async error => {
  await fs.rm(marker, { force: true });
  console.error('AI verification failed:', error.message);
  process.exitCode = 1;
});
