import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixtures = path.join(root, 'tests', 'fixtures');
const outputDir = path.join(root, 'test-results', 'e2e');
const zipPath = path.join(outputDir, 'export.zip');
const templateExportPath = path.join(outputDir, 'template.json');
const fixture = (name) => path.join(fixtures, name);
const templateFixture = path.join(root, 'docs', 'template-example.json');
const templateJson = JSON.parse(await readFile(templateFixture, 'utf8'));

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
  if (!found) throw new Error('找不到 Chrome。请设置 CHROME_PATH 后重试。');
  return found;
}

async function clickAndChoose(page, target, files) {
  const chooserPromise = page.waitForEvent('filechooser');
  await target.click();
  const chooser = await chooserPromise;
  await chooser.setFiles(files);
}

const scanDialog = (page) => page.getByRole('dialog', { name: '扫描处理' });

async function saveCurrentScan(page) {
  const dialog = scanDialog(page);
  await dialog.waitFor();
  await dialog.getByRole('button', { name: '保存扫描件' }).click();
}

const editorSection = (page, title) =>
  page.locator('.editor-section').filter({
    has: page.getByRole('heading', { name: title, exact: true }),
  });

const materialRow = (page, label) =>
  page.locator('.material-row').filter({
    has: page.locator('.material-row-name', { hasText: label }),
  });

async function waitSaved(page) {
  await page.locator('.save-status--saved').waitFor({ timeout: 8000 });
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

async function waitForVisibleImages(page) {
  await page.waitForFunction(
    () => {
      const viewportHeight = window.innerHeight;
      const images = Array.from(document.querySelectorAll('img')).filter((image) => {
        const rect = image.getBoundingClientRect();
        return (
          rect.width > 0 &&
          rect.height > 0 &&
          rect.bottom >= 0 &&
          rect.top <= viewportHeight
        );
      });
      return images.every((image) => image.complete && image.naturalWidth > 0);
    },
    null,
    { timeout: 5000 },
  );
}

async function fillBaseInfo(page, values) {
  await page.getByLabel(/^院区/).fill(values.campus);
  await page.getByRole('radio', { name: values.platform, exact: true }).click();
  await page.getByLabel(/^公司名/).fill(values.company);
  await page.getByLabel(/^商品名/).fill(values.product);
  if (values.invoiceType) {
    await page.getByLabel(/^发票类型/).selectOption(values.invoiceType);
  }
}

const expectedNames = [
  '东院区-康明医疗-彩超-设备采购-发票1.jpg',
  '东院区-康明医疗-彩超-设备采购-入库单1.jpg',
  '东院区-康明医疗-彩超-设备采购-入库单2.jpg',
  '东院区-康明医疗-彩超-设备采购-验收报告1.jpg',
  '东院区-康明医疗-彩超-设备采购-送货单1.pdf',
  '东院区-康明医疗-彩超-设备采购-消毒记录1.jpg',
  '西院区-华信医疗-监护仪-耗材采购-发票1.pdf',
  '西院区-华信医疗-监护仪-耗材采购-验收报告1.jpg',
];

await rm(outputDir, { recursive: true, force: true });
await mkdir(outputDir, { recursive: true });

let server;
let browser;

try {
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

  // Template settings: import JSON, exercise the form, export it again, apply.
  await page.locator('.app-header').getByRole('button', { name: '模板设置' }).click();
  const templateDialog = page.getByRole('dialog', { name: '模板设置' });
  await templateDialog.waitFor();

  await clickAndChoose(
    page,
    templateDialog.getByRole('button', { name: '导入 JSON' }),
    templateFixture,
  );
  await templateDialog.getByText('已载入模板').waitFor();
  assert.equal(await templateDialog.getByLabel('模板名称').inputValue(), templateJson.name);
  assert.equal(
    await templateDialog.getByLabel('文件名模板').inputValue(),
    templateJson.namingTemplate,
  );
  await templateDialog.screenshot({
    path: path.join(outputDir, 'template-desktop.png'),
  });

  // Direct UI reuse of the same editing primitives.
  await templateDialog.getByLabel('新增材料类型名称').fill('临时材料');
  await templateDialog.getByRole('button', { name: '添加', exact: true }).click();
  const temporaryChip = templateDialog
    .locator('.template-chip')
    .filter({ hasText: '临时材料' });
  await temporaryChip.waitFor();
  await templateDialog.getByRole('button', { name: '移除材料类型 临时材料' }).click();
  await temporaryChip.waitFor({ state: 'detached' });

  const firstTypeCard = templateDialog.locator('.template-type').first();
  await firstTypeCard.getByLabel('为 设备采购 添加默认材料').selectOption('消毒记录');
  await firstTypeCard
    .locator('.template-chip')
    .filter({ hasText: '消毒记录' })
    .waitFor();
  await templateDialog
    .getByRole('button', { name: '移除 设备采购 的默认材料 消毒记录' })
    .click();
  await firstTypeCard
    .locator('.template-chip')
    .filter({ hasText: '消毒记录' })
    .waitFor({ state: 'detached' });

  await templateDialog
    .getByLabel('文件名模板')
    .fill('{院区}_{材料}{编号}.{扩展名}');
  await templateDialog
    .locator('.template-preview')
    .filter({ hasText: '东院区_入库单1.jpg' })
    .waitFor();
  await templateDialog.getByLabel('文件名模板').fill(templateJson.namingTemplate);
  await templateDialog
    .locator('.template-preview')
    .filter({ hasText: '东院区-康明医疗-彩超-设备采购-入库单1.jpg' })
    .waitFor();
  assert.equal(await templateDialog.locator('.template-alert').count(), 0);

  const templateDownloadPromise = page.waitForEvent('download');
  await templateDialog.getByRole('button', { name: '导出 JSON' }).click();
  const templateDownload = await templateDownloadPromise;
  assert.equal(templateDownload.suggestedFilename(), `${templateJson.name}.json`);
  await templateDownload.saveAs(templateExportPath);
  const exportedTemplate = JSON.parse(await readFile(templateExportPath, 'utf8'));
  assert.deepEqual(exportedTemplate, templateJson);

  await templateDialog.getByRole('button', { name: '保存并应用' }).click();
  await templateDialog.waitFor({ state: 'detached' });
  await page
    .locator('.toast')
    .filter({ hasText: '模板已保存并应用' })
    .waitFor();
  await dismissToast(page);

  await page.getByRole('button', { name: '新建第一条归档' }).click();
  await page.getByRole('heading', { name: '新建归档' }).waitFor();

  // Record A ---------------------------------------------------------------
  await fillBaseInfo(page, {
    campus: '东院区',
    platform: '非省平台',
    company: '康明医疗',
    product: '彩超',
    invoiceType: '设备采购',
  });

  let invoiceSection = editorSection(page, '发票');
  await clickAndChoose(
    page,
    invoiceSection.getByRole('button', { name: '拍照' }),
    fixture('invoice.png'),
  );
  await scanDialog(page).waitFor();
  const cameraInput = await page.evaluate(() => window.__lastFileInput);
  assert.equal(cameraInput?.capture, 'environment');
  assert.equal(cameraInput?.accept, 'image/*');
  assert.equal(cameraInput?.multiple, false);
  await saveCurrentScan(page);
  await scanDialog(page).waitFor({ state: 'detached' });
  await invoiceSection.getByRole('button', { name: '查看发票' }).waitFor();

  let materials = editorSection(page, '辅助材料');
  assert.deepEqual(
    await materials.locator('.material-row-name').allInnerTexts(),
    ['入库单', '验收报告', '合格证明', '报关单', '维保方案', '维修报告单'],
  );
  assert.equal(
    await materials.getByLabel('材料类型', { exact: true }).count(),
    0,
    '默认材料不应再通过主下拉框选择',
  );
  const deviceOtherOptions = await materials
    .getByLabel('其他材料类型')
    .locator('option')
    .allTextContents();
  assert.deepEqual(deviceOtherOptions, [
    '出库单',
    '付款单',
    '结算单',
    '送货单',
    '报价单',
    '消毒记录',
  ]);

  let inboundRow = materialRow(page, '入库单');
  await inboundRow.waitFor();
  await clickAndChoose(
    page,
    inboundRow.getByRole('button', { name: '导入' }),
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
  assert.equal(await inboundRow.locator('.material-tile').count(), 2);

  await materials.getByLabel('其他材料类型').selectOption('送货单');
  await clickAndChoose(
    page,
    materials.locator('.material-add-row').getByRole('button', { name: '导入' }),
    fixture('delivery.pdf'),
  );
  const deliveryRow = materialRow(page, '送货单');
  await deliveryRow.waitFor();
  assert.equal(await scanDialog(page).count(), 0);

  await materials.getByLabel('其他材料类型').selectOption('消毒记录');
  await clickAndChoose(
    page,
    materials.locator('.material-add-row').getByRole('button', { name: '导入' }),
    fixture('disinfection.jpg'),
  );
  await scanDialog(page).waitFor();
  await saveCurrentScan(page);
  await scanDialog(page).waitFor({ state: 'detached' });
  await materialRow(page, '消毒记录').waitFor();

  const acceptanceRow = materialRow(page, '验收报告');
  await clickAndChoose(
    page,
    acceptanceRow.getByRole('button', { name: '拍照' }),
    fixture('acceptance.jpg'),
  );
  await scanDialog(page).waitFor();
  await page.getByRole('radio', { name: '灰度' }).click();
  await page.waitForTimeout(400);
  await page.getByRole('radio', { name: '原色增强' }).click();
  await saveCurrentScan(page);
  await scanDialog(page).waitFor({ state: 'detached' });
  await acceptanceRow.waitFor();

  // Adding and deleting a material from the preview dialog.
  await materials.getByLabel('其他材料类型').selectOption('报价单');
  await clickAndChoose(
    page,
    materials.locator('.material-add-row').getByRole('button', { name: '导入' }),
    fixture('delivery.pdf'),
  );
  const quoteRow = materialRow(page, '报价单');
  await quoteRow.waitFor();
  await quoteRow.locator('.material-tile').click();
  let dialog = page.getByRole('dialog', { name: '报价单 · 第 1 份' });
  await dialog.waitFor();
  await dialog.getByRole('button', { name: '删除' }).click();
  await dialog.waitFor({ state: 'detached' });
  const deleteMaterial = page.getByRole('dialog', { name: '删除这份材料？' });
  await deleteMaterial.waitFor();
  await deleteMaterial.getByRole('button', { name: '删除', exact: true }).click();
  await quoteRow.waitFor({ state: 'detached' });

  // Renumbering controls.
  await inboundRow.locator('.material-tile').first().click();
  dialog = page.getByRole('dialog', { name: '入库单 · 第 1 份' });
  await dialog.waitFor();
  await dialog.getByRole('button', { name: '后移' }).click();
  await page.getByRole('dialog', { name: '入库单 · 第 2 份' }).waitFor();
  await page
    .getByRole('dialog', { name: '入库单 · 第 2 份' })
    .getByRole('button', { name: '前移' })
    .click();
  await page.getByRole('dialog', { name: '入库单 · 第 1 份' }).waitFor();
  await page
    .getByRole('dialog', { name: '入库单 · 第 1 份' })
    .getByRole('button', { name: '完成' })
    .click();
  await dialog.waitFor({ state: 'detached' });
  inboundRow = materialRow(page, '入库单');

  await page.locator('.filename-preview summary').click();
  const namesBeforeExport = await page.locator('.filename-preview li code').allInnerTexts();
  assert.deepEqual(namesBeforeExport, expectedNames.slice(0, 6));
  await page.locator('.filename-preview summary').click();

  await waitSaved(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await waitForVisibleImages(page);
  await page.screenshot({ path: path.join(outputDir, 'editor-desktop.png'), fullPage: true });

  await page.locator('.editor-footer').getByRole('button', { name: '完成' }).click();
  await page.getByRole('heading', { name: '归档列表' }).waitFor();
  await waitSaved(page);
  assert.equal(await page.locator('.record-row').count(), 1);

  // Record B: a PDF invoice plus one photo material -------------------------
  await page.locator('.app-header').getByRole('button', { name: '新建归档' }).click();
  await page.getByRole('heading', { name: '新建归档' }).waitFor();
  await fillBaseInfo(page, {
    campus: '西院区',
    platform: '省平台',
    company: '华信医疗',
    product: '监护仪',
    invoiceType: '耗材采购',
  });
  invoiceSection = editorSection(page, '发票');
  await clickAndChoose(
    page,
    invoiceSection.getByRole('button', { name: '导入' }),
    fixture('delivery.pdf'),
  );
  await invoiceSection.getByRole('button', { name: '查看发票' }).waitFor();
  materials = editorSection(page, '辅助材料');
  assert.deepEqual(
    await materials.locator('.material-row-name').allInnerTexts(),
    ['入库单', '出库单', '验收报告', '送货单', '合格证明', '报价单'],
  );
  const consumableAcceptanceRow = materialRow(page, '验收报告');
  await clickAndChoose(
    page,
    consumableAcceptanceRow.getByRole('button', { name: '导入' }),
    fixture('acceptance.jpg'),
  );
  await scanDialog(page).waitFor();
  await saveCurrentScan(page);
  await scanDialog(page).waitFor({ state: 'detached' });
  await consumableAcceptanceRow.waitFor();
  await page.locator('.editor-footer').getByRole('button', { name: '完成' }).click();
  await page.getByRole('heading', { name: '归档列表' }).waitFor();
  await waitSaved(page);
  assert.equal(await page.locator('.record-row').count(), 2);
  await page.screenshot({ path: path.join(outputDir, 'list-desktop.png'), fullPage: true });

  // Persistence across a reload --------------------------------------------
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: '归档列表' }).waitFor();
  assert.equal(await page.locator('.record-row').count(), 2);
  const reloadedRows = await page.locator('.record-list').innerText();
  assert.match(reloadedRows, /康明医疗/);
  assert.match(reloadedRows, /华信医疗/);
  assert.match(reloadedRows, /设备采购/);
  assert.match(reloadedRows, /耗材采购/);

  // Export dialog and ZIP download -----------------------------------------
  await page.locator('.app-header').getByRole('button', { name: '导出压缩包' }).click();
  dialog = page.getByRole('dialog', { name: '导出压缩包' });
  await dialog.waitFor();
  const dialogNames = await dialog.locator('.export-record li code').allInnerTexts();
  assert.deepEqual(dialogNames, expectedNames);
  assert.equal(await dialog.locator('.export-notice--warning').count(), 0);
  await page.screenshot({ path: path.join(outputDir, 'export-desktop.png') });

  const downloadPromise = page.waitForEvent('download');
  await dialog.getByRole('button', { name: /导出压缩包/ }).click();
  const download = await downloadPromise;
  assert.match(download.suggestedFilename(), /^票序归档_\d{8}_\d{4}\.zip$/);
  await download.saveAs(zipPath);
  await dialog.waitFor({ state: 'detached' });
  await page.locator('.toast').filter({ hasText: '已导出 2 条归档，共 8 个文件' }).waitFor();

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

  // Incomplete drafts are skipped and can be deleted directly from the row ---
  await dismissToast(page);
  await page.locator('.app-header').getByRole('button', { name: '新建归档' }).click();
  await page.getByRole('heading', { name: '新建归档' }).waitFor();
  await fillBaseInfo(page, {
    campus: '南院区',
    platform: '省平台',
    company: '测试公司',
    product: '测试商品',
  });
  await page.locator('.editor-footer').getByRole('button', { name: '保存并返回' }).click();
  await page.getByRole('heading', { name: '归档列表' }).waitFor();
  await waitSaved(page);
  assert.equal(await page.locator('.record-row').count(), 3);
  await page.screenshot({
    path: path.join(outputDir, 'list-with-draft-desktop.png'),
    fullPage: true,
  });

  await page.locator('.app-header').getByRole('button', { name: '导出压缩包' }).click();
  dialog = page.getByRole('dialog', { name: '导出压缩包' });
  await dialog.waitFor();
  const draftWarning = await dialog.locator('.export-notice--warning').innerText();
  assert.match(draftWarning, /需要添加一张发票/);
  assert.match(draftWarning, /请选择发票类型/);
  assert.equal(await dialog.locator('.export-record li code').count(), 8);
  await dialog.getByRole('button', { name: '取消' }).click();
  await dialog.waitFor({ state: 'detached' });

  const draftRow = page.locator('.record-row').filter({ hasText: '测试公司' });
  await draftRow.getByRole('button', { name: /删除/ }).click();
  const deleteRecord = page.getByRole('dialog', { name: '删除归档？' });
  await deleteRecord.waitFor();
  await deleteRecord.getByRole('button', { name: '删除', exact: true }).click();
  await page.getByRole('heading', { name: '归档列表' }).waitFor();
  assert.equal(await page.locator('.record-row').count(), 2);
  await waitSaved(page);
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: '归档列表' }).waitFor();
  assert.equal(await page.locator('.record-row').count(), 2);

  // Mobile checks -----------------------------------------------------------
  const mobile = await context.newPage();
  watchPage(mobile, 'mobile');
  await mobile.setViewportSize({ width: 390, height: 844 });
  await mobile.goto(baseUrl, { waitUntil: 'networkidle' });
  await mobile.getByRole('heading', { name: '归档列表' }).waitFor();
  await assertNoHorizontalOverflow(mobile, '移动端归档首页');
  await mobile.screenshot({ path: path.join(outputDir, 'mobile-list.png') });

  await mobile.locator('.app-header').getByRole('button', { name: '模板设置' }).click();
  const mobileTemplateDialog = mobile.getByRole('dialog', { name: '模板设置' });
  await mobileTemplateDialog.waitFor();
  await assertNoHorizontalOverflow(mobile, '移动端模板设置');
  await mobileTemplateDialog.screenshot({
    path: path.join(outputDir, 'mobile-template.png'),
  });
  await mobileTemplateDialog.getByRole('button', { name: '关闭' }).click();
  await mobileTemplateDialog.waitFor({ state: 'detached' });

  // Regression: creating a record on a touch device must stay in the editor.
  await mobile.locator('.app-header').getByRole('button', { name: '新建归档' }).click();
  await mobile.getByRole('heading', { name: '新建归档' }).waitFor();
  await mobile.waitForTimeout(1100);
  assert.equal(await mobile.getByRole('heading', { name: '归档列表' }).count(), 0);
  assert.equal(await mobile.getByRole('heading', { name: '新建归档' }).count(), 1);
  await mobile.getByRole('button', { name: /返回列表/ }).click();
  await mobile.getByRole('heading', { name: '归档列表' }).waitFor();
  await mobile.waitForTimeout(250);
  assert.equal(await mobile.locator('.record-row').count(), 2);

  const mobileRowA = mobile.locator('.record-row').filter({ hasText: '康明医疗' });
  await mobileRowA.getByRole('button', { name: /编辑/ }).click();
  await mobile.getByRole('heading', { name: '康明医疗 · 彩超' }).waitFor();
  await waitSaved(mobile);
  await assertNoHorizontalOverflow(mobile, '移动端编辑页');
  await waitForVisibleImages(mobile);
  await mobile.screenshot({ path: path.join(outputDir, 'mobile-editor.png') });

  const firstTile = mobile.locator('.material-tile').first();
  await firstTile.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await firstTile.click();
  dialog = mobile.getByRole('dialog').filter({ hasText: '第 1 份' });
  await dialog.waitFor();
  await dialog.locator('img').waitFor({ timeout: 3000 });
  await waitForVisibleImages(mobile);
  await mobile.screenshot({ path: path.join(outputDir, 'mobile-attachment.png') });
  await dialog.getByRole('button', { name: '完成' }).click();
  await dialog.waitFor({ state: 'detached' });

  const mobileInvoiceSection = editorSection(mobile, '发票');
  const retake = mobileInvoiceSection.getByRole('button', { name: '重拍' });
  await retake.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await clickAndChoose(mobile, retake, fixture('invoice.png'));
  await scanDialog(mobile).waitFor();
  await mobile.locator('.scan-stage img').waitFor();
  await waitForVisibleImages(mobile);
  await assertNoHorizontalOverflow(mobile, '移动端扫描页');
  await mobile.screenshot({ path: path.join(outputDir, 'mobile-scan.png') });
  await mobile.getByRole('button', { name: '关闭扫描处理' }).click();
  await scanDialog(mobile).waitFor({ state: 'detached' });

  await mobile.getByRole('button', { name: '票序，返回归档列表' }).click();
  await mobile.getByRole('heading', { name: '归档列表' }).waitFor();
  await mobile.locator('.app-header').getByRole('button', { name: '导出压缩包' }).click();
  dialog = mobile.getByRole('dialog', { name: '导出压缩包' });
  await dialog.waitFor();
  await mobile.screenshot({ path: path.join(outputDir, 'mobile-export.png') });
  await dialog.getByRole('button', { name: '关闭' }).click();
  await dialog.waitFor({ state: 'detached' });
  await assertNoHorizontalOverflow(mobile, '移动端归档首页（操作后）');

  // Regression on a fresh phone context: creating the first record must also
  // stay in the editor rather than flashing back to the empty home screen.
  const freshContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    locale: 'zh-CN',
  });
  const fresh = await freshContext.newPage();
  watchPage(fresh, 'fresh-mobile');
  await fresh.goto(baseUrl, { waitUntil: 'networkidle' });
  await fresh.getByRole('button', { name: '新建第一条归档' }).tap();
  await fresh.getByRole('heading', { name: '新建归档' }).waitFor();
  await fresh.waitForTimeout(1100);
  assert.equal(await fresh.getByRole('heading', { name: '归档列表' }).count(), 0);
  assert.equal(await fresh.getByRole('heading', { name: '新建归档' }).count(), 1);
  await fresh.getByLabel(/^院区/).fill('东院区');
  await fresh.locator('.editor-footer').getByRole('button', { name: '保存并返回' }).tap();
  await fresh.getByRole('heading', { name: '归档列表' }).waitFor();
  assert.equal(await fresh.locator('.record-row').count(), 1);
  await fresh.locator('.app-header').getByRole('button', { name: '新建归档' }).tap();
  await fresh.getByRole('heading', { name: '新建归档' }).waitFor();
  await fresh.waitForTimeout(900);
  assert.equal(await fresh.getByRole('heading', { name: '归档列表' }).count(), 0);
  await freshContext.close();

  assert.deepEqual(errors, [], `浏览器控制台出现错误：\n${errors.join('\n')}`);

  console.log('E2E 通过：');
  console.log(`  压缩包：${zipPath}`);
  console.log(`  文件：${zipNames.length} 个，命名与排序均已校验`);
  console.log(`  模拟手机：新建归档后保持在编辑页（空数据和已有数据两种场景）`);
  console.log(`  截图目录：${outputDir}`);
} finally {
  if (browser) await browser.close();
  if (server) await server.close();
}
