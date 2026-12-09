import puppeteer from 'puppeteer-core';
import path from 'node:path';
const DIR = path.dirname(new URL(import.meta.url).pathname);
const out = process.argv[2];
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const p = await b.newPage();
await p.goto('file://' + path.join(DIR, 'report.html'), { waitUntil: 'load' });
await p.pdf({ path: out, format: 'A4', printBackground: true, displayHeaderFooter: true,
  headerTemplate: '<div></div>',
  footerTemplate: '<div style="font-size:7pt;color:#777;width:100%;text-align:center;">SUBAH — End-to-End QA Report · page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
  margin: { top: '14mm', bottom: '16mm', left: '12mm', right: '12mm' } });
await b.close();
console.log('wrote', out);
