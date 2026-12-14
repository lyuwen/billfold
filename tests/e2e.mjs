import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixtures = path.join(root, 'tests', 'fixtures');
const outputDir = path.join(root, 'test-results', 'e2e');
const zipPath = path.join(outputDir, 'export.zip');

const fixture = (name) => path.join(fixtures, name);

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ].filter(Boolean);
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) {
    throw new Error('找不到 Chrome。请设置 CHROME_PATH 后重试。');
  }
  return found;
}

async function clickAndChoose(page, target, files) {
  const chooserPromise = page.waitForEvent('filechooser');
  await target.click();
  const chooser = await chooserPromise;
  await chooser.setFiles(files);
}

function scanDialog(page) {
  return page.getByRole('dialog', { name: '扫描处理' });
}

async function saveCurrentScan(page) {
  const dialog = scanDialog(page);
  await dialog.waitFor();
  await dialog.getByRole('button', { name: '保存扫描件' }).click();
}

async function waitSaved(page) {
  await page.locator('.save-pill--saved').waitFor({ timeout: 8000 });
}

async function dismissToast(page) {
  const close = page.locator('.toast-close');
  if ((await close.count()) > 0) {
    await close.first().click();
    await page.locator('.toast').waitFor({ state: 'detached' });
  }
}

async function assertNoHorizontalOverflow(page, label) {
  const measurements = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  assert.equal(
    measurements.scrollWidth,
    measurements.clientWidth,
    `${label} 出现横向滚动：${measurements.scrollWidth} > ${measurements.clientWidth}`,
  );
}

const expectedNames = [
  '东院区非省平台康明医疗彩超-发票1.jpg',
  '东院区非省平台康明医疗彩超-入库单1.jpg',
  '东院区非省平台康明医疗彩超-入库单2.jpg',
  '东院区非省平台康明医疗彩超-验收报告1.jpg',
  '东院区非省平台康明医疗彩超-送货单1.pdf',
  '东院区非省平台康明医疗彩超-消毒记录1.jpg',
  '西院区省平台华信医疗监护仪-发票1.pdf',
  '西院区省平台华信医疗监护仪-验收报告1.jpg',
];

await rm(outputDir, { recursive: true, force: true });
await mkdir(outputDir, { recursive: true });

let server;
let browser;

try {
  // A private Vite server keeps the test independent from any dev server.
  server = await createServer({
    server: { host: '127.0.0.1', port: 0, strictPort: false },
    logLevel: 'error',
  });
  await server.listen();
  const address = server.httpServer?.address();
  assert.ok(address && typeof address === 'object', 'Vite 没有返回可用端口');
  const baseUrl = `http://127.0.0.1:${address.port}/`;

  browser = await chromium.launch({
    executablePath: findChrome(),
    headless: true,
    args: ['--no-sandbox'],
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
    locale: 'zh-CN',
  });
  // Remember the attributes of the file input used by the last picker click,
  // so the camera path and the gallery path can be distinguished.
  await context.addInitScript(() => {
    const originalClick = HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function patchedClick(...args) {
      if (this.type === 'file') {
        window.__lastFileInput = {
          capture: this.capture,
          accept: this.accept,
          multiple: this.multiple,
        };
      }
      return originalClick.apply(this, args);
    };
  });

  const errors = [];
  const watchPage = (page, label) => {
    page.on('pageerror', (error) => errors.push(`${label} pageerror: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`${label} console: ${message.text()}`);
    });
  };

  const page = await context.newPage();
  watchPage(page, 'desktop');
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  assert.equal(await page.title(), '票序 · 发票材料归档');
  await page.getByRole('button', { name: '新建第一条归档' }).click();
  await page.getByRole('heading', { name: '新建归档' }).waitFor();

  // Record A ---------------------------------------------------------------
  await page.getByLabel(/^院区/).fill('东院区');
  await page.getByRole('radio', { name: /^非省平台/ }).click();
  await page.getByLabel(/^公司名/).fill('康明医疗');
  await page.getByLabel(/^商品名/).fill('彩超');

  await clickAndChoose(
    page,
    page.getByRole('button', { name: '拍照扫描发票' }),
    fixture('invoice.png'),
  );
  await scanDialog(page).waitFor();
  const cameraInput = await page.evaluate(() => window.__lastFileInput);
  assert.equal(cameraInput?.capture, 'environment');
  assert.equal(cameraInput?.accept, 'image/*');
  assert.equal(cameraInput?.multiple, false);
  await saveCurrentScan(page);
  await scanDialog(page).waitFor({ state: 'detached' });
  await page.locator('.invoice-preview').waitFor();

  // Two images in the same material category, numbered by entry order.
  await page.getByRole('button', { name: /^入库单/ }).click();
  let sheet = page.getByRole('dialog', { name: '添加到「入库单」' });
  await sheet.waitFor();
  await clickAndChoose(
    page,
    sheet.getByRole('button', { name: /添加已有文件/ }),
    [fixture('inbound-1.jpg'), fixture('inbound-2.jpg')],
  );
  await scanDialog(page).waitFor();
  const importInput = await page.evaluate(() => window.__lastFileInput);
  assert.ok(!importInput?.capture, '导入文件时不应强制调用相机');
  assert.equal(importInput?.multiple, true);
  assert.match(importInput?.accept ?? '', /application\/pdf/);
  await saveCurrentScan(page);
  await page.locator('.scan-file-name').filter({ hasText: 'inbound-2.jpg' }).waitFor();
  await saveCurrentScan(page);
  await scanDialog(page).waitFor({ state: 'detached' });
  let inboundGroup = page.locator('.material-group').filter({
    has: page.getByRole('heading', { name: '入库单', exact: true }),
  });
  await inboundGroup.waitFor();
  assert.equal(await inboundGroup.locator('.material-tile').count(), 2);

  // A PDF is added directly without entering the scanner.
  await page.getByRole('button', { name: /^送货单/ }).click();
  sheet = page.getByRole('dialog', { name: '添加到「送货单」' });
  await sheet.waitFor();
  await clickAndChoose(
    page,
    sheet.getByRole('button', { name: /添加已有文件/ }),
    fixture('delivery.pdf'),
  );
  const deliveryGroup = page.locator('.material-group').filter({
    has: page.getByRole('heading', { name: '送货单', exact: true }),
  });
  await deliveryGroup.waitFor();
  assert.equal(await scanDialog(page).count(), 0);
  assert.equal(await deliveryGroup.locator('.material-tile-type').innerText(), 'PDF');

  // A custom material type.
  await page.getByRole('button', { name: /自定义材料/ }).click();
  let dialog = page.getByRole('dialog', { name: '自定义材料' });
  await dialog.waitFor();
  await dialog.getByLabel('材料名称').fill('消毒记录');
  await dialog.getByRole('button', { name: /下一步：添加文件/ }).click();
  sheet = page.getByRole('dialog', { name: '添加到「消毒记录」' });
  await sheet.waitFor();
  await clickAndChoose(
    page,
    sheet.getByRole('button', { name: /添加已有文件/ }),
    fixture('disinfection.jpg'),
  );
  await scanDialog(page).waitFor();
  await saveCurrentScan(page);
  await scanDialog(page).waitFor({ state: 'detached' });
  await page.locator('.material-group').filter({
    has: page.getByRole('heading', { name: '消毒记录', exact: true }),
  }).waitFor();

  // Deleting a material removes it from the record, numbering and export list.
  await page.getByRole('button', { name: /^报价单/ }).click();
  sheet = page.getByRole('dialog', { name: '添加到「报价单」' });
  await sheet.waitFor();
  await clickAndChoose(
    page,
    sheet.getByRole('button', { name: /添加已有文件/ }),
    fixture('delivery.pdf'),
  );
  const quoteGroup = page.locator('.material-group').filter({
    has: page.getByRole('heading', { name: '报价单', exact: true }),
  });
  await quoteGroup.waitFor();
  await quoteGroup.locator('.material-tile').click();
  dialog = page.getByRole('dialog', { name: '报价单 · 第 1 份' });
  await dialog.waitFor();
  await dialog.getByRole('button', { name: '删除' }).click();
  await dialog.waitFor({ state: 'detached' });
  const deleteMaterial = page.getByRole('dialog', { name: '删除这份材料？' });
  await deleteMaterial.waitFor();
  await deleteMaterial.getByRole('button', { name: '删除材料' }).click();
  await quoteGroup.waitFor({ state: 'detached' });

  // The scanner can also be reached from the material source sheet.
  await page.getByRole('button', { name: /^验收报告/ }).click();
  sheet = page.getByRole('dialog', { name: '添加到「验收报告」' });
  await sheet.waitFor();
  await clickAndChoose(
    page,
    sheet.getByRole('button', { name: /拍照扫描/ }),
    fixture('acceptance.jpg'),
  );
  await scanDialog(page).waitFor();
  await page.getByRole('radio', { name: '灰度' }).click();
  await page.waitForTimeout(500);
  await page.getByRole('radio', { name: '原色增强' }).click();
  await saveCurrentScan(page);
  await scanDialog(page).waitFor({ state: 'detached' });
  await page.locator('.material-group').filter({
    has: page.getByRole('heading', { name: '验收报告', exact: true }),
  }).waitFor();

  // Renumbering controls: moving the first inbound slip changes its number.
  await inboundGroup.locator('.material-tile').first().click();
  dialog = page.getByRole('dialog', { name: '入库单 · 第 1 份' });
  await dialog.waitFor();
  await dialog.getByRole('button', { name: '后移' }).click();
  await page.getByRole('dialog', { name: '入库单 · 第 2 份' }).waitFor();
  await page.getByRole('dialog', { name: '入库单 · 第 2 份' }).getByRole('button', { name: '前移' }).click();
  await page.getByRole('dialog', { name: '入库单 · 第 1 份' }).waitFor();
  await page.getByRole('dialog', { name: '入库单 · 第 1 份' }).getByRole('button', { name: '完成' }).click();
  await dialog.waitFor({ state: 'detached' });

  const namesBeforeExport = await page.locator('.name-preview-row code').allInnerTexts();
  assert.deepEqual(namesBeforeExport, expectedNames.slice(0, 6));

  await waitSaved(page);
  await dismissToast(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.join(outputDir, 'editor-desktop.png'), fullPage: true });

  await page.locator('.editor-footer').getByRole('button', { name: '完成' }).click();
  await page.getByRole('heading', { name: '我的归档' }).waitFor();
  await waitSaved(page);
  assert.equal(await page.locator('.record-card').count(), 1);

  // Record B: a PDF invoice plus one photo material -------------------------
  await page.getByRole('button', { name: '新建归档' }).click();
  await page.getByRole('heading', { name: '新建归档' }).waitFor();
  await page.getByLabel(/^院区/).fill('西院区');
  await page.getByRole('radio', { name: /^省平台/ }).click();
  await page.getByLabel(/^公司名/).fill('华信医疗');
  await page.getByLabel(/^商品名/).fill('监护仪');
  await clickAndChoose(
    page,
    page.getByRole('button', { name: /导入图片 \/ PDF/ }),
    fixture('delivery.pdf'),
  );
  await page.locator('.invoice-preview').waitFor();
  await page.getByRole('button', { name: /^验收报告/ }).click();
  sheet = page.getByRole('dialog', { name: '添加到「验收报告」' });
  await sheet.waitFor();
  await clickAndChoose(
    page,
    sheet.getByRole('button', { name: /添加已有文件/ }),
    fixture('acceptance.jpg'),
  );
  await scanDialog(page).waitFor();
  await saveCurrentScan(page);
  await scanDialog(page).waitFor({ state: 'detached' });
  await page.locator('.editor-footer').getByRole('button', { name: '完成' }).click();
  await page.getByRole('heading', { name: '我的归档' }).waitFor();
  await waitSaved(page);
  assert.equal(await page.locator('.record-card').count(), 2);
  await dismissToast(page);
  await page.screenshot({ path: path.join(outputDir, 'list-desktop.png'), fullPage: true });

  // Persistence across a reload --------------------------------------------
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: '我的归档' }).waitFor();
  assert.equal(await page.locator('.record-card').count(), 2);
  const reloadedCardText = await page.locator('.records-section').innerText();
  assert.match(reloadedCardText, /康明医疗/);
  assert.match(reloadedCardText, /华信医疗/);

  // Export dialog and ZIP download -----------------------------------------
  await page.locator('.app-header .btn-export').click();
  dialog = page.getByRole('dialog', { name: '导出压缩包' });
  await dialog.waitFor();
  const dialogNames = await dialog.locator('.export-record li code').allInnerTexts();
  assert.deepEqual(dialogNames, expectedNames);
  assert.equal(await dialog.locator('.export-notice--warning').count(), 0);
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(outputDir, 'export-desktop.png') });

  const downloadPromise = page.waitForEvent('download');
  await dialog.getByRole('button', { name: /打包并下载/ }).click();
  const download = await downloadPromise;
  assert.match(download.suggestedFilename(), /^票序归档_\d{8}_\d{4}\.zip$/);
  await download.saveAs(zipPath);
  await dialog.waitFor({ state: 'detached' });
  await page.locator('.toast').filter({ hasText: '已打包下载 2 条归档，共 8 个文件' }).waitFor();

  const zip = await JSZip.loadAsync(await readFile(zipPath));
  const folderEntries = Object.keys(zip.files).filter((name) => zip.files[name].dir);
  assert.equal(folderEntries.length, 0, '压缩包内不应包含文件夹');
  const zipNames = Object.keys(zip.files).filter((name) => !zip.files[name].dir).sort();
  assert.deepEqual(zipNames, [...expectedNames].sort());
  for (const name of zipNames) {
    const bytes = await zip.file(name).async('nodebuffer');
    assert.ok(bytes.length > 0, `${name} 不应为空`);
    if (name.endsWith('.pdf')) {
      assert.equal(bytes.subarray(0, 4).toString('ascii'), '%PDF');
    } else if (name.endsWith('.jpg')) {
      assert.equal(bytes[0], 0xff);
      assert.equal(bytes[1], 0xd8);
    }
  }
  await writeFile(
    path.join(outputDir, 'export-contents.json'),
    JSON.stringify({ files: zipNames.map((name) => ({ name, size: zip.files[name]._data?.uncompressedSize ?? null })) }, null, 2),
  );

  // Incomplete drafts are skipped, explained, and can still be deleted ------
  await page.getByRole('button', { name: '新建归档' }).click();
  await page.getByRole('heading', { name: '新建归档' }).waitFor();
  await page.getByLabel(/^院区/).fill('南院区');
  await page.getByRole('radio', { name: /^省平台/ }).click();
  await page.getByLabel(/^公司名/).fill('测试公司');
  await page.getByLabel(/^商品名/).fill('测试商品');
  await page.locator('.editor-footer').getByRole('button', { name: '保存并返回' }).click();
  await page.getByRole('heading', { name: '我的归档' }).waitFor();
  await waitSaved(page);
  assert.equal(await page.locator('.record-card').count(), 3);
  await dismissToast(page);
  await page.screenshot({ path: path.join(outputDir, 'list-with-draft-desktop.png'), fullPage: true });

  await page.locator('.app-header .btn-export').click();
  dialog = page.getByRole('dialog', { name: '导出压缩包' });
  await dialog.waitFor();
  assert.match(await dialog.locator('.export-notice--warning').innerText(), /需要添加一张发票/);
  assert.equal(await dialog.locator('.export-record li code').count(), 8);
  await dialog.getByRole('button', { name: '取消' }).click();
  await dialog.waitFor({ state: 'detached' });

  await page.locator('.record-card').filter({ hasText: '测试公司' }).click();
  await page.getByRole('heading', { name: '测试公司 · 测试商品' }).waitFor();
  await page.locator('.editor-footer').getByRole('button', { name: '删除此归档' }).click();
  const confirm = page.getByRole('dialog', { name: '删除这条归档？' });
  await confirm.waitFor();
  await confirm.getByRole('button', { name: '删除归档' }).click();
  await page.getByRole('heading', { name: '我的归档' }).waitFor();
  assert.equal(await page.locator('.record-card').count(), 2);
  await waitSaved(page);
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: '我的归档' }).waitFor();
  assert.equal(await page.locator('.record-card').count(), 2);

  // Mobile checks -----------------------------------------------------------
  const mobile = await context.newPage();
  watchPage(mobile, 'mobile');
  await mobile.setViewportSize({ width: 390, height: 844 });
  await mobile.goto(baseUrl, { waitUntil: 'networkidle' });
  await mobile.getByRole('heading', { name: '我的归档' }).waitFor();
  await assertNoHorizontalOverflow(mobile, '移动端归档首页');
  await mobile.screenshot({ path: path.join(outputDir, 'mobile-list.png') });

  await mobile.locator('.record-card').filter({ hasText: '康明医疗' }).click();
  await mobile.getByRole('heading', { name: '康明医疗 · 彩超' }).waitFor();
  await assertNoHorizontalOverflow(mobile, '移动端编辑页');
  const footerBox = await mobile.locator('.editor-footer').boundingBox();
  assert.ok(footerBox, '移动端底部操作栏应当可见');
  assert.ok(
    footerBox.y + footerBox.height <= 844 + 1,
    '移动端底部操作栏不应超出视口底部',
  );
  await mobile.screenshot({ path: path.join(outputDir, 'mobile-editor.png') });

  const quoteChip = mobile.getByRole('button', { name: /^报价单/ });
  await quoteChip.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await quoteChip.click();
  sheet = mobile.getByRole('dialog', { name: '添加到「报价单」' });
  await sheet.waitFor();
  await mobile.waitForTimeout(350);
  await mobile.screenshot({ path: path.join(outputDir, 'mobile-source-sheet.png') });
  await sheet.getByRole('button', { name: '关闭' }).click();
  await sheet.waitFor({ state: 'detached' });

  const firstTile = mobile.locator('.material-tile').first();
  await firstTile.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await firstTile.click();
  dialog = mobile.getByRole('dialog').filter({ hasText: '第 1 份' });
  await dialog.waitFor();
  await mobile.waitForTimeout(350);
  await mobile.screenshot({ path: path.join(outputDir, 'mobile-attachment.png') });
  await dialog.getByRole('button', { name: '完成' }).click();
  await dialog.waitFor({ state: 'detached' });

  const retake = mobile.getByRole('button', { name: '重拍' });
  await retake.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await clickAndChoose(mobile, retake, fixture('invoice.png'));
  await scanDialog(mobile).waitFor();
  await mobile.waitForTimeout(900);
  await assertNoHorizontalOverflow(mobile, '移动端扫描页');
  await mobile.screenshot({ path: path.join(outputDir, 'mobile-scan.png') });
  await mobile.getByRole('button', { name: '关闭扫描处理' }).click();
  await scanDialog(mobile).waitFor({ state: 'detached' });

  await mobile.getByRole('button', { name: '票序，返回归档首页' }).click();
  await mobile.getByRole('heading', { name: '我的归档' }).waitFor();
  await mobile.locator('.app-header .btn-export').click();
  dialog = mobile.getByRole('dialog', { name: '导出压缩包' });
  await dialog.waitFor();
  await mobile.waitForTimeout(350);
  await mobile.screenshot({ path: path.join(outputDir, 'mobile-export.png') });
  await dialog.getByRole('button', { name: '关闭' }).click();
  await dialog.waitFor({ state: 'detached' });
  await assertNoHorizontalOverflow(mobile, '移动端归档首页（操作后）');

  assert.deepEqual(errors, [], `浏览器控制台出现错误：\n${errors.join('\n')}`);

  console.log('E2E 通过：');
  console.log(`  压缩包：${zipPath}`);
  console.log(`  文件：${zipNames.length} 个，命名与排序均已校验`);
  console.log(`  截图目录：${outputDir}`);
} finally {
  if (browser) await browser.close();
  if (server) await server.close();
}
