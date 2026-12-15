# AGENTS.md

本文件是仓库级的协作说明，面向在本仓库中工作的 AI 代理和贡献者。用户手册见 [README.md](README.md)，可直接导入的模板示例见 [docs/template-example.json](docs/template-example.json)。

开始修改前，先读本文件和与任务相关的源码；如果本文件与用户当前指令冲突，以用户当前指令为准。

## 项目速览

- **票序 · 发票材料归档**：一张发票对应一条归档；添加辅助材料（图片或 PDF），按录入顺序编号，按命名模板导出 ZIP。
- **技术栈**：Vite 8、React 19、TypeScript（strict）、JSZip。没有后端、没有路由库、没有 UI 组件库、没有图标库。
- **本地优先**：归档记录在 IndexedDB；当前生效的归档模板在 localStorage。所有数据都只在本机，不上传服务器。
- **包管理**：只使用 pnpm。Node.js `>=22.12.0`。`pnpm-lock.yaml` 必须随依赖变更同步更新。
- **开发端口**：`pnpm dev` 使用 `5173`（`strictPort: true`）；`pnpm preview` 使用 `4173`。
- **当前版本**：`package.json` 为 `0.1.0-dev.1`；尚无 release tag。

## 不可违反的约束

1. **不要恢复基于 URL/hash 的页面导航。** 列表和编辑页由 `App` 中的 React state 切换。此前使用 hash 路由会导致手机端“新建归档后闪回列表”的问题；对应回归测试必须保留。返回列表使用页面内的“返回列表 / 完成”，刷新后回到列表是已知且接受的行为。
2. **界面保持紧凑、文字优先。** 列表是横向条；不要添加首页插画、步骤卡片、命名规则营销面板、侧栏清单或装饰图标。图标库（如 lucide-react）已移除，不要重新引入。
3. **材料类型以归档模板为唯一来源。** 编辑页不再提供单条记录内的临时自定义材料；要新增类型，在“模板设置 → 材料类型”里添加。
4. **默认辅助材料直接显示，不走主下拉框。** 选中发票类型后，其默认材料应逐行显示（没有文件的行显示“未添加”）；只有非默认材料通过页面底部的“其他材料”下拉框添加。
5. **默认材料不是必传项。** 它们只是快捷入口，只有实际添加的附件才进入导出。不要新增“每种默认材料都必须有文件”的校验。
6. **不要破坏旧记录和默认命名。** 默认命名模板必须继续生成原来的文件名格式；旧记录缺少 `invoiceType` 时按空字符串迁移，不应被自动改写为某个类型。模板变更不应重写已有附件。
7. **保持完全本地、静态、可离线构建。** 不要添加后端接口、遥测、外部请求或服务端依赖；图床、字体 CDN 等同样避免。
8. **界面文案和用户文档使用中文。** 代码注释、名称和提交信息遵循现有代码库风格（见下文）。

## 常用命令

```bash
pnpm install --frozen-lockfile   # 依赖锁定安装
pnpm dev                        # 开发服务，http://localhost:5173
pnpm build                      # tsc --noEmit && vite build
pnpm test                       # Vitest 单元测试
pnpm test:e2e                   # 浏览器端到端测试
CHROME_PATH="/path/to/chrome" pnpm test:e2e
```

- `pnpm build` 已包含 TypeScript 类型检查；没有单独的 lint/format 脚本，不要声称运行过不存在的命令。
- E2E 使用 `playwright-core` 和**系统 Chrome/Chromium**，不会下载浏览器；测试会自己启动一个随机端口的 Vite 服务。
- 如果用户已经有运行中的 `5173` 开发服务，不要为了测试替换它或改用其他端口冒充当前应用。优先复用它；代码修改后刷新页面验证。
- 代码改动完成后至少运行 `pnpm test`；涉及 UI、模板流程或构建配置时还要运行 `pnpm build` 和 `pnpm test:e2e`。

## 代码地图

| 路径 | 职责 |
| --- | --- |
| `src/App.tsx` | 页面视图状态、记录状态与自动保存队列、当前模板状态、导出/模板弹窗 |
| `src/components/AppHeader.tsx` | 顶栏：模板设置、新建、导出、保存状态 |
| `src/components/RecordList.tsx` | 横向条列表、待完善提示、删除确认 |
| `src/components/RecordEditor.tsx` | 单条归档的编辑流程、文件收集、扫描/预览弹窗编排 |
| `src/components/BaseInfoSection.tsx` | 院区、平台、公司名、商品名、发票类型 |
| `src/components/InvoiceSection.tsx` | 发票添加与更换 |
| `src/components/MaterialsSection.tsx` | 默认材料行、其他材料下拉、材料缩略图与行级添加 |
| `src/components/TemplateDialog.tsx` | 模板可视化编辑、JSON 导入/导出、校验反馈、保存并应用 |
| `src/components/ExportDialog.tsx` | 导出前清单、跳过原因、ZIP 生成 |
| `src/components/ScanDialog.tsx` | 拍照图片的滤镜、旋转、四角透视裁剪 |
| `src/components/AttachmentDialog.tsx` | 单份材料预览、前移/后移、删除 |
| `src/components/Modal.tsx` / `ConfirmDialog.tsx` | 焦点陷阱弹窗与确认框；不要使用原生 `alert/confirm/prompt` |
| `src/components/FileThumbnail.tsx` / `src/hooks/useObjectUrl.ts` | 图片缩略图与对象 URL 生命周期 |
| `src/lib/naming.ts` | 命名模板解析与渲染、材料分组、记录校验、编号与文件清单 |
| `src/lib/template.ts` | 模板数据结构校验/规范化、默认模板、JSON 序列化、localStorage 读写 |
| `src/lib/export-plan.ts` | 导出清单、跳过记录、重名处理 |
| `src/lib/scan.ts` | 图片解码、滤镜、透视变换 |
| `src/lib/db.ts` | IndexedDB 读写 |
| `src/lib/files.ts` | 文件选择、MIME/扩展名、下载 |
| `src/constants.ts` | 默认材料、命名 token、限制、存储键等跨模块常量 |
| `src/types.ts` | `ArchiveRecord`、`ArchiveTemplate`、`Attachment` 等共享类型 |
| `src/styles.css` | 全部样式；使用现有 CSS 变量和组件类 |
| `tests/e2e.mjs` | 完整浏览器流程、手机回归、ZIP 断言、文档截图生成 |
| `docs/template-example.json` | 用户模板示例，同时是 E2E 导入的测试模板 |
| `docs/screenshots/` | 供 README 使用的正式截图 |

## 数据与本地持久化

### 记录

- IndexedDB：数据库 `piaoxu-file-organizer`，对象仓库 `records`，键 `id`，版本 1。
- `ArchiveRecord` 字段：`id`、`campus`、`platform`、`company`、`product`、`invoiceType`、`attachments`、`createdAt`、`updatedAt`。
- `Attachment` 包含 `kind`（`invoice` 或 `material`）、`label`、文件名、MIME、blob 以及可选的扫描尺寸信息。
- `App` 在载入旧记录时把缺失的 `invoiceType` 规范为 `''`；不要把这种兼容逻辑删掉。
- 记录通过 `updateRecord` 的不可变 updater 更新，由 `App` 的保存队列批量写入；避免在组件里直接修改记录对象或绕过保存队列。
- 新字段如果涉及旧数据，必须同时更新类型、`createBlankRecord`、载入时的兼容处理和相应测试。IndexedDB 的版本只在对象仓库/索引结构变化时才需要提升。
- 存储不可用时应用仍可临时使用，并显示 `NoLocalStorageBanner`；不要吞掉保存失败。

### 模板

- 模板存在 localStorage，键为 `TEMPLATE_STORAGE_KEY`（`piaoxu-archive-template-v1`），与归档数据分开。
- 初始化和每次应用都经过 `normalizeArchiveTemplate`；损坏/不兼容的本地模板会回退到 `DEFAULT_TEMPLATE`。
- 当前浏览器只保存一份正在使用的模板。导入 JSON 只替换模板设置表单的草稿；只有“保存并应用”才更新当前模板并写入 localStorage。
- “导出 JSON”下载当前表单的规范化内容，**不会自动应用**；README 和界面里都说明了这一点。
- 模板变化只影响默认材料、选择项、命名和校验；不要批量重写已有记录中的 `invoiceType` 或附件。用户可以在编辑页手动更换类型。

## 领域规则

### 记录、发票与附件

- 一条记录只保留一张发票。添加新发票会替换旧发票。
- 院区、平台、公司名、商品名为必填；发票必须存在。
- `invoiceType` 平时可为空；当当前命名模板包含 `{发票类型}` 时，`validateRecord` 会把它视为必填。这是为了兼容默认模板下的旧记录。
- `isRecordEmpty` 也检查 `invoiceType`；只有空类型、空基础字段、空附件才算空草稿。
- 材料附件的 `label` 是该材料的名称；同一 label 的多份材料按进入 `attachments` 的顺序编号，从 1 开始。
- 发票使用标签 `发票`，按发票出现顺序编号（正常只有一张）。
- 校验、导出和 UI 的“待完善”状态都要使用当前模板（`validateRecord(record, template)` / `isRecordReady(record, template)`），不要只传 record。
- 记录不再需要当前模板里存在的发票类型才能保留：如果导入的新模板删除了某个类型，记录仍保留原值，编辑页显示“（不在模板中）”，没有该类型的默认材料；用户可手动重选。
- 删除模板中的某个材料类型只改变模板和该类型的默认材料，不删除已有附件；旧 label 仍应显示为额外材料行并可继续添加/导出。

### 发票类型、默认材料与其他材料

- 默认材料来自当前模板的 `invoiceTypes`：按记录的 `invoiceType` 精确匹配类型名称，取该类型的 `defaultMaterials`。
- 编辑页的“辅助材料”：
  - 先显示默认材料，即使文件数为 0 也显示行和“拍照 / 导入”；
  - 随后显示已有附件的额外材料（不在默认列表里的 label）；
  - 最后是“其他材料”下拉框，选项为 `template.materials` 中既不是默认材料、也没有现有附件的 label；
  - 添加其他材料后，对应行出现，并从下拉框中移除；移除其全部文件后，该选项会重新出现。
- 默认材料列表的显示顺序按发票类型中的 `defaultMaterials` 顺序；额外材料分组按模板的 `materials` 顺序。导出/清单的文件分组使用 `materials` 顺序（`groupMaterials`、`listRecordFiles`）。
- 编辑页不提供临时自定义材料。旧版本留下的自定义 label 仍可显示和继续添加，但新类型要写入模板。
- 切换发票类型只改变默认材料显示和导出校验；不清空或迁移已有附件。
- 不要在材料区域引入“先选下拉框再添加默认材料”的流程。

### 命名模板

- 默认命名模板：

  ```text
  {院区}{平台}{公司名}{商品名}-{材料}{编号}.{扩展名}
  ```

- 允许的 token 定义在 `NAMING_TOKENS`：`院区`、`平台`、`公司名`、`商品名`、`发票类型`、`材料`、`编号`、`扩展名`。
- token 使用花括号 `{字段}`；不要随意更改现有 token 的名称，否则会破坏用户已经保存的模板 JSON。
- 渲染以 `parseNamingTemplate` 和 `renderNamingFileName` 为准。不要在其他组件或 ZIP 代码里另写一套文件名拼接逻辑。
- 若模板没有 `{扩展名}`，系统自动补上原文件扩展名；有该 token 时按 token 位置输出。生成后会做文件名清洗。
- 模板中至少需要一个字段；未知 token、空模板、未配对的花括号、文件名非法字符都会使模板校验失败。
- 记录字段值会单独清洗；模板字面量中的非法字符直接判为模板错误。
- 发票编号与材料编号按 label 分别从 1 开始；发票固定使用 `发票` 标签。
- 导出时重名在扩展名之前追加 `(2)`、`(3)`……，大小写不敏感地判重。
- 单个文件名限制为 `MAX_FILENAME_UTF8_BYTES`（240 字节）；过长记录会被跳过并在导出窗口说明。
- 默认模板输出的旧文件名格式必须保持兼容；只有在用户明确要求时才改变默认命名。

### 归档模板 JSON

- 结构以 `ArchiveTemplate` / `InvoiceTypeTemplate` 为准：`version: 1`、`name`、`namingTemplate`、`materials`、`invoiceTypes[].name/defaultMaterials`。
- 校验和规范化的唯一入口是 `normalizeArchiveTemplate`。导入、localStorage 读取、模板界面保存/导出都复用它；不要绕过校验直接应用对象。
- `invoiceTypes` 必填且非空；类型名非空、去重；每个类型的 `defaultMaterials` 必须都在 `materials` 中。
- `materials` 可省略：此时系统使用内置 `MATERIAL_LABELS` 与该模板所有默认材料的并集。显式提供时必须是非空、去重、合法的材料列表。
- `namingTemplate` 可省略（回退到 `DEFAULT_NAMING_TEMPLATE`）；`name` 可省略（回退“自定义模板”）；`version` 省略时按 1 处理，非 1 报错。
- 其他 JSON 顶层字段会被忽略；限制值在 `TEMPLATE_LIMITS`。材料名不能是 `发票`。
- `DEFAULT_TEMPLATE` 是内置默认模板（含示例发票类型）；`docs/template-example.json` 是供用户/E2E 使用的另一份完整示例，E2E 的预期文件名依赖它。
- 界面编辑模板时必须先规范化再保存；失败时显示中文错误并滚动到错误区域，不要静默忽略。
- 如果增加模板字段、改变校验规则或增加 token，必须同步：类型、默认模板、规范化逻辑、模板设置界面、JSON 示例、README、单元测试和 E2E。

### 导出

- `buildExportPlan(records, template)` 使用当前模板校验记录和生成文件名。
- 跳过缺少基础信息、缺少发票、文件名为空/过长、或模板要求发票类型但未选择的记录；导出弹窗要列出原因。
- 文件顺序：每个记录的发票在前，随后按模板材料顺序的材料分组；分组内保留录入顺序。
- ZIP 是平铺的，没有文件夹；图片使用 STORE 不做二次压缩。
- 替换旧命名格式时要保持默认模板输出完全一致；任何改名行为都应被单元测试和 E2E 覆盖。

## UI / UX 约定

- 所有表单使用受控组件；使用 `useId()` 生成关联 `label`，保留可访问名称。
- 弹窗使用 `Modal` / `ConfirmDialog`（带焦点陷阱和 Escape/焦点恢复），不要使用浏览器原生确认框或自造无焦点管理的弹窗。
- 文件选择统一走 `pickFiles`，以便同时保留 `capture`/`accept`/`multiple` 语义和测试对输入属性的断言；相机调用要保留 `capture="environment"`。
- 图片导入先进入扫描处理，PDF 直接进入材料；修改滤镜/裁剪/旋转后输出 JPEG（最长边 2200），未处理时保留原文件。
- 移动端页面宽度至少支持 `320px`；注意安全区域、防止横向滚动；手机布局检查由 E2E 覆盖。
- 列表项无大图、无图标；缩略图很小；文件名预览使用折叠的 `<details>`。
- 顶栏“模板设置”在列表和编辑页都可见；“新建归档 / 导出压缩包”只在列表模式显示。
- 模板设置弹窗内的“导出 JSON”与“保存并应用”是不同操作，不要合并为隐式保存。
- 通知使用 `notify` toast 或弹窗内联状态；不要用原生 `alert`。

## 常见改动检查清单

**新增命名 token**

- [ ] 更新 `NAMING_TOKENS`、解析/渲染映射、相关必填校验界面
- [ ] 更新 `TemplateDialog` 的字段按钮/预览
- [ ] 更新 `README.md` 的 token 列表、JSON 示例
- [ ] 增加/更新命名与导出单元测试

**修改模板 JSON 结构或校验**

- [ ] 更新 `src/types.ts`、`normalizeArchiveTemplate`、`DEFAULT_TEMPLATE`
- [ ] 更新 `TemplateDialog` 表单、导入/导出与错误反馈
- [ ] 更新 `docs/template-example.json`、README
- [ ] 更新 `template.test.ts`、`naming.test.ts`、`export-plan.test.ts` 和 E2E 断言

**新增/修改记录字段**

- [ ] 更新 `ArchiveRecord`、`createBlankRecord`
- [ ] 更新旧记录载入兼容（`App.tsx` 的规范化；需要时调整 `looksLikeRecord`）
- [ ] 更新校验、列表/编辑、命名 token（如适用）、导出
- [ ] 增加迁移/兼容测试，并运行 E2E

**修改默认材料或发票类型示例**

- [ ] 确认 `DEFAULT_TEMPLATE` 中所有默认材料都在 `materials` 中
- [ ] 更新单元测试、README 和截图；E2E 若显示相关默认材料则同步断言

**修改 UI 布局或交互**

- [ ] 保持手机 390px 和桌面 1440px 布局可用、无横向溢出
- [ ] 如影响手机新建流程，保留两个回归场景
- [ ] 运行 E2E，并有意把需要更新的截图从 `test-results/e2e/` 复制到 `docs/screenshots/`

## 测试

- 单元测试使用 Vitest，`environment: 'node'`（没有 DOM）。纯逻辑（命名、模板、导出、扫描数学）优先放进 `src/lib/`，用单元测试覆盖；不要在 node 测试里依赖浏览器 DOM，除非显式 mock。
- E2E 使用 `playwright-core` 与系统 Chrome；通过动态文件输入选择文件，会检查 `capture`、`accept`、`multiple` 属性，并逐项检查最终 ZIP 的文件名、排序和文件头。
- `docs/template-example.json` 是 E2E 的导入素材。修改它的 `namingTemplate`、`invoiceTypes` 或 `defaultMaterials` 会影响导出的预期文件名，必须同步更新 `tests/e2e.mjs` 的断言。
- E2E 还会把导入的 `docs/template-example.json` 再导出为 `test-results/e2e/template.json` 做对比，并生成 `export.zip` 和截图；这些产物被 `.gitignore` 忽略。
- 手机回归测试（空数据新建、已有记录时新建、手机模板设置无横向溢出）不能删除或弱化。
- 如果新增/删除测试导致 README 中的测试数量变化，同步更新 README。
- 浏览器测试需要系统 Chrome；默认查找 `/usr/bin/google-chrome`、`/usr/bin/chromium` 等，找不到时用 `CHROME_PATH` 指定。
- 失败测试必须修复；不要通过放宽断言、删除回归用例或只改快照来掩盖行为回归。

## 代码风格与依赖

- TypeScript 开启 `strict`、`noUnusedLocals`、`noUnusedParameters`、`verbatimModuleSyntax`；仅类型导入必须使用 `import type`。
- 保持现有风格：2 空格缩进、单引号、分号、函数组件加 hooks；没有自动格式化/lint 工具，不要假装运行了它们。
- 领域逻辑（命名、校验、导出、扫描数学）放在 `src/lib/` 的纯函数里并加单元测试；组件只负责状态与交互编排。
- 不要无必要地增加依赖；不要引入路由库、UI 组件库或图标库。新增依赖要更新 `pnpm-lock.yaml` 并用 `pnpm install --frozen-lockfile` 验证。

## Git 与版本

- 所有提交同样遵循全局 `~/.dsh/AGENTS.md` 的约定。核心规则：
  - 不要覆盖系统/项目级的 `git user.name` / `user.email`；
  - AI 代理创建的提交，最后一行追加且只追加一次 `Co-Authored-By: DeepSeek Harness <dev@dsh.local>`；
  - 现有历史使用英文祈使句提交标题，保持一致（除非用户另有要求）。
- 是否执行 `git commit` / `git push` 服从用户请求和当前工作流；不要在未要求时打 release tag。
- 版本的唯一内部来源是 `package.json`。当前为 `0.1.0-dev.1` 且没有 tag；本项目第一次发布应为 `v0.1.0`。
- 发布时先把 `package.json` 设为与 tag 完全一致的版本并提交，再打 tag；不要给 `-dev.N` 打 tag，不要在 tag 之后立刻 bump 回开发版本。打 tag 前先向用户确认。
- 更新依赖时同步更新 `pnpm-lock.yaml`，并用 `pnpm install --frozen-lockfile` 验证；不要切换包管理器。
- 不要把 `dist/`、`test-results/`、`node_modules/` 提交进仓库。

## 有意保留的行为与限制

- 页面切换不写入浏览器历史；系统返回键会离开应用，返回列表使用页面按钮。这是当前为避免手机回跳而作的取舍。
- 目前只支持图片和 PDF；不支持 Word/Excel。
- 没有账号、云同步、多人协作或后端，也不要有数据外发。
- 模板只保存一份当前生效配置；需要多份时由用户导出多个 JSON 再导入切换。没有 JSON 文本粘贴编辑器。
- 模板界面不能拖拽排序，新增项目追加到末尾；需要精确控制材料顺序时，通过编辑/导入 JSON 实现。
- 默认材料只是快捷项；没有“每种材料都必须上传”的规则。
- 裁剪需要手动拖动四角，没有自动纸张边缘检测。
- 材料类型由模板统一管理，不提供单条记录内的临时新建类型（旧记录已有 label 仍兼容显示）。

如果这里描述的架构、领域规则或工作流发生变化，请在同一个改动里同步更新本文件。
