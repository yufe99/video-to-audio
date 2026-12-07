# Video To Audio 首版页面清单与信息架构

- **文档状态：** 已完成
- **版本：** 1.0
- **产品：** Video To Audio
- **需求来源：** `docs/shipsite/changes/video-to-audio/requirements/product-requirements.md`
- **证据来源：** `docs/shipsite/changes/video-to-audio/market-evidence/market-evidence.md`
- **目标平台：** 单文件静态站 `index.html`

## 1. 路由策略

### 1.1 首版方案

首版继续使用静态单文件应用的 hash 路由，避免依赖服务器重写规则：

| 路由 | 目标页面 | 页面角色 | 必需 |
|---|---:|:---:|:---:|
| `#/` | 首页 | 产品入口与核心任务 | 是 |
| `#/convert` | 核心 Video To Audio 工具页 | 通用转换任务入口 | 是 |
| `#/pricing` | 定价页 | 免费层与高级能力说明 | 是 |
| `#/legal` | 法务索引/入口 | 指向隐私政策与使用条款 | 是 |
| `#/privacy` | 隐私政策 | 数据处理、第三方和用户权利 | 是 |
| `#/terms` | 使用条款 | 使用条件、责任和合理使用 | 是 |
| `#/contact` | 联系页 | 支持、缺陷、格式与版权联系 | 是 |
| `#/mp4-to-mp3` | MP4 to MP3 落地页 | MP4 搜索意图 | 否，补充 |
| `#/mov-to-mp3` | MOV to MP3 落地页 | MOV 搜索意图 | 否，补充 |
| `#/webm-to-mp3` | WebM to MP3 落地页 | WebM 搜索意图 | 否，补充 |
| `#/how-to` | 使用说明页 | 三步流程与质量建议 | 否，补充 |
| `#/about` | 关于页 | 产品背景与架构选择 | 否，补充 |

`#/convert` 是核心工具的规范路由；若首版继续让首页内嵌同一个转换器，`#/` 和 `#/convert` 必须复用同一转换器组件、相同状态契约和同一隐私说明，不能形成行为不同的两个工具。

### 1.2 法务页的组成

法务页是一个信息架构角色，由以下三个可独立访问的入口组成：

- `#/legal`：法务索引，显示隐私政策和使用条款摘要及入口。
- `#/privacy`：完整隐私政策。
- `#/terms`：完整使用条款。

因此“法务页已包含”表示存在可发现的法务信息架构，而不是只把政策藏在页脚。任何实施都可保留两个独立正文路由，但不能删除 `#/legal` 索引而仍宣称满足法务页要求。

### 1.3 静态映射要求

1. `index.html` 内每个路由必须有唯一 view 容器、稳定 ID 和受控路由表；未知路由回退首页并给出可继续操作的界面。
2. 路由切换后更新 `document.title`、meta description 和当前导航状态，并滚动到页面顶部；hash 变更与直接点击导航均应生效。
3. 直接打开带 hash 的 URL 与站内点击应进入同一视图。
4. 首页工具、核心工具页和格式落地页使用同一转换器模板与初始化逻辑，不复制出三套行为不一致的实现。
5. 浏览器前进/后退必须恢复正确视图；未知 hash 不得显示空白页。
6. hash 链接可分享，但搜索引擎不会像独立路径一样稳定索引这些子视图。首版子页 Title/Description 仍应正确更新；后续迁移到 clean URL 时保留一对一映射。

## 2. 完整页面清单

### 2.1 首页 `#/`

- **页面 ID：** `home`
- **目标：** 解释产品价值并在首屏或紧邻首屏启动核心转换任务。
- **关键内容：**
  - Hero：H1、价值描述、主 CTA“转换视频”、次 CTA“查看定价”。
  - 内嵌核心转换器。
  - 免费/本地处理/无需注册/无水印信任项。
  - 支持格式、输出格式、三步法、质量与文件大小限制。
  - 常见问题、隐私说明与隐私政策链接。
- **CTA：** `转换视频` → 聚焦首页转换器并打开文件选择；`查看定价` → `#/pricing`；成功后 `下载音频` / `转换另一个文件`。
- **数据边界：** 媒体只在浏览器本地处理；分析/广告不得接收媒体或文件名。
- **响应式：** 360px 起无横向滚动；Hero 与双栏工具在小屏改为单栏；导航可换行；CTA 和触控目标至少 44px 高。
- **无障碍：** 单一 H1；键盘可打开文件选择；上传、进度、结果和错误可感知；焦点清晰；不只靠颜色表达状态。
- **SEO：** Title `Video to Audio — Free Video to MP3 Converter, No Upload`；Description `Convert video to audio in your browser. Extract MP3, WAV, FLAC or AAC from MP4, MOV, WebM, AVI and MKV. Free, no signup, files never leave your device.`；Canonical `https://videotoaudio.site/`；H1 `Video to Audio Converter`。
- **证据映射：** C1、C2、C3、C4；A1、A2；P3。

### 2.2 核心 Video To Audio 工具页 `#/convert`

- **页面 ID：** `convert`
- **目标：** 承载完整、可靠、可恢复的视频转音频闭环。
- **关键内容：**
  - 文件选择/拖放、文件摘要、格式与质量设置。
  - 本地转换状态、错误恢复、结果试听和下载。
  - 支持范围、1 GB 免费上限、浏览器内存和源质量限制。
  - 隐私与数据处理摘要。
- **CTA：** `转换为 MP3` 或所选格式；`下载音频`；`转换另一个文件`；失败时 `重试` / `重新选择` / `查看限制`。
- **锚点方案：**
  - `#/convert` — 页面顶部与转换器。
  - `#/convert#upload` — 文件选择区；hash 路由存在时跨 hash 锚点需避免冲突，首版优先通过焦点和滚动定位实现。
  - `#/convert#settings` — 输出格式与质量设置。
  - `#/convert#result` — 试听与下载结果。
  - `#/convert#errors` — 错误摘要和恢复说明。
- **数据边界：** 文件、音频 Blob、临时 URL 只存在浏览器内；网络请求仅用于引擎代码/资源，不得包含媒体。
- **响应式：** 860px 以下单栏；320px 下长文件名、按钮组、错误文本和音频控件不溢出；进度和状态不引发布局跳动。
- **无障碍：** 原生文件输入或等效可访问选择器；键盘操作；格式选择有选中语义；进度可感知；错误用 alert/live region；失败后焦点可控；音频控件有标签；下载动作有明确名称。
- **SEO：** Title `Video to Audio Converter — Extract MP3, WAV, FLAC & AAC`；Description `Extract audio from video locally in your browser. Upload MP4, MOV, WebM, AVI or MKV, convert to MP3, WAV, FLAC or AAC, then preview and download.`；首版 Canonical `https://videotoaudio.site/`；未来 clean URL `https://videotoaudio.site/convert`；H1 `Video to Audio Converter`。
- **证据映射：** C3；A1、A2、A3；D1、D2、D3；P1、P2、P3。

### 2.3 定价页 `#/pricing`

- **页面 ID：** `pricing`
- **目标：** 清楚表达免费核心任务与规划中的高级能力，避免虚构购买能力。
- **关键内容：**
  - Free `$0` 层：单文件、1 GB、MP3/WAV/FLAC/AAC、质量设置、试听、下载、无需注册、无水印。
  - 规划中的高级能力：批处理、超大文件、URL 导入、预设、历史/API 等。
  - 计划功能与真实上线状态。
  - 定价说明与 FAQ。
- **CTA：** `开始转换` → `#/convert`；规划中付费 CTA 禁用并标注 `Coming soon`，不得链接虚假结账。
- **数据边界：** 定价页不接触媒体；如未来接入结账，应另行说明支付供应商处理的数据。
- **响应式：** 价格卡在 820px 以下单列；比较表小屏重排或受控横向滚动；金额、周期和按钮完整可见。
- **无障碍：** 金额与周期为文本；计费切换有可访问状态；禁用 CTA 有原因；比较表有表头；键盘可操作。
- **SEO：** Title `Pricing — Free Video to Audio Converter`；Description `Convert one video to audio free in your browser. Compare the free plan and planned premium features for batch conversion, larger files and URL imports.`；Canonical 目标 `https://videotoaudio.site/#/pricing`；未来 clean URL `https://videotoaudio.site/pricing`；H1 `Pricing`。
- **证据映射：** P1、P2、P3。

### 2.4 法务页 `#/legal`

- **页面 ID：** `legal`
- **目标：** 作为隐私政策和使用条款的可发现入口，并提供简短但准确的数据处理摘要。
- **关键内容：**
  - “媒体在浏览器本地处理，不上传”摘要。
  - 分析、广告、CDN 和联系消息边界摘要。
  - 隐私政策和使用条款的独立入口。
  - 最近更新日期与联系入口。
- **CTA：** `阅读隐私政策` → `#/privacy`；`阅读使用条款` → `#/terms`；`联系我们` → `#/contact`。
- **数据边界：** 不涉及媒体；明确第三方网络元数据与站点运营数据。
- **响应式：** 单栏正文；链接和标题不溢出；小屏不出现双栏。
- **无障碍：** H1 `Legal`；政策入口为描述性链接；摘要与正文一致；标题层级连续；对比度符合 WCAG 2.1 AA。
- **SEO：** Title `Legal — Video to Audio`；Description `Read the Video To Audio privacy policy and terms of use, including how media is processed locally in your browser.`；Canonical 目标 `https://videotoaudio.site/#/legal`；未来 clean URL `https://videotoaudio.site/legal`；H1 `Legal`。
- **证据映射：** C1–C4 与 A1–A3 的在线处理形态差异支持隐私定位；具体法务文案以实际部署数据边界为准。

#### 2.4.1 隐私政策 `#/privacy`

- **页面 ID：** `privacy`
- **目标：** 准确说明文件、页面访问、广告、联系消息和第三方资源的数据处理。
- **关键内容：** 媒体本地处理、临时生命周期、CDN、分析、广告、联系数据、供应商、保留、权利、变更和联系渠道。
- **CTA：** `了解转换如何工作` → `#/convert`；`联系我们` → `#/contact`。
- **数据边界：** 明确媒体不上传；不声称“零网络请求”。
- **响应式/无障碍：** 易读单栏；更新日期使用语义化时间；标题层级连续；外链行为可理解。
- **SEO：** Title `Privacy Policy — Video to Audio`；Description `Learn how Video To Audio processes media locally in your browser and what page-view, advertising and contact data the site handles.`；Canonical 目标 `https://videotoaudio.site/#/privacy`；未来 clean URL `https://videotoaudio.site/privacy`；H1 `Privacy Policy`。

#### 2.4.2 使用条款 `#/terms`

- **页面 ID：** `terms`
- **目标：** 说明用户内容许可、转换保证边界、责任和合理使用。
- **关键内容：** 服务范围、源文件权利、保留原件、版权投诉、可用性、责任限制、可接受使用、条款变更。
- **CTA：** `开始转换` → `#/convert`；`联系我们` → `#/contact`。
- **数据边界：** 条款本身不处理媒体；明确用户责任不因本地处理而转移。
- **响应式/无障碍：** 单栏；长条款易扫描；标题连续；链接可键盘访问。
- **SEO：** Title `Terms of Use — Video to Audio`；Description `Read the terms for using the Video To Audio browser-based media conversion tool.`；Canonical 目标 `https://videotoaudio.site/#/terms`；未来 clean URL `https://videotoaudio.site/terms`；H1 `Terms of Use`。

### 2.5 联系页 `#/contact`

- **页面 ID：** `contact`
- **目标：** 收集可排障的环境信息而不要求用户交出媒体。
- **关键内容：**
  - 支持、缺陷、格式请求和版权通知入口。
  - 联系邮箱和预填主题。
  - 排障信息清单。
  - 醒目的“请勿发送视频或音频文件”提示。
  - 使用说明和隐私政策链接。
- **CTA：** `发送邮件`；`查看使用说明` → `#/how-to`；`查看隐私政策` → `#/privacy`。
- **数据边界：** 只有用户主动提交的消息会离开浏览器；排障建议不得包含媒体或本地路径。
- **响应式：** 单栏；邮箱在 320px 可换行且不横向溢出；列表保持清晰层级。
- **无障碍：** 邮件链接名称明确；提示不只靠颜色；键盘焦点可见；列表结构可读。
- **SEO：** Title `Contact — Video to Audio`；Description `Contact Video To Audio for converter support, bug reports, format requests and copyright notices. Do not send video or audio files.`；Canonical 目标 `https://videotoaudio.site/#/contact`；未来 clean URL `https://videotoaudio.site/contact`；H1 `Contact`。
- **证据映射：** D1、D2、D3；A1。

### 2.6 补充页面

#### MP4 to MP3 `#/mp4-to-mp3`

- **页面 ID：** `mp4-to-mp3`
- **目标：** 承接 MP4 提取音轨意图，并预设/突出 MP3 输出。
- **关键内容：** MP4 场景说明、核心转换器、MP4 兼容性、码率建议和隐私说明。
- **CTA：** `选择 MP4 视频` / `下载 MP3`。
- **数据边界：** 与核心工具完全相同。
- **响应式/无障碍：** 继承核心工具要求。
- **SEO：** Title `MP4 to MP3 Converter — Free, In Your Browser`；Description `Extract MP3 audio from an MP4 video locally in your browser. No signup, no upload, preview and download the converted audio.`；Canonical 目标 `https://videotoaudio.site/#/mp4-to-mp3`；未来 clean URL `https://videotoaudio.site/mp4-to-mp3`；H1 `MP4 to MP3 Converter`。
- **证据映射：** C3；D1、D2。

#### MOV to MP3 `#/mov-to-mp3`

- **页面 ID：** `mov-to-mp3`
- **目标：** 服务 iPhone/iPad/Mac MOV 录音场景。
- **关键内容：** MOV 录音场景、核心转换器、MP3/WAV 建议、兼容性说明。
- **CTA：** `选择 MOV 视频` / `下载 MP3`。
- **数据边界：** 与核心工具完全相同。
- **响应式/无障碍：** 继承核心工具要求。
- **SEO：** Title `MOV to MP3 Converter — Free, In Your Browser`；Description `Turn iPhone, iPad and Mac MOV recordings into MP3 audio locally in your browser. Preview and download without uploading the video.`；Canonical 目标 `https://videotoaudio.site/#/mov-to-mp3`；未来 clean URL `https://videotoaudio.site/mov-to-mp3`；H1 `MOV to MP3 Converter`。
- **证据映射：** C1–C3；D2。

#### WebM to MP3 `#/webm-to-mp3`

- **页面 ID：** `webm-to-mp3`
- **目标：** 服务屏幕录制和浏览器捕获场景。
- **关键内容：** WebM 场景、核心转换器、常见编解码兼容说明、MP3 建议。
- **CTA：** `选择 WebM 视频` / `下载 MP3`。
- **数据边界：** 与核心工具完全相同。
- **响应式/无障碍：** 继承核心工具要求。
- **SEO：** Title `WebM to MP3 Converter — Free, In Your Browser`；Description `Extract MP3 audio from WebM screen recordings locally in your browser. Convert, preview and download without uploading the video.`；Canonical 目标 `https://videotoaudio.site/#/webm-to-mp3`；未来 clean URL `https://videotoaudio.site/webm-to-mp3`；H1 `WebM to MP3 Converter`。
- **证据映射：** C3；D2、D3。

#### 使用说明 `#/how-to`

- **页面 ID：** `how-to`
- **目标：** 解释三步流程、格式和质量选择，并解决常见转换疑问。
- **关键内容：** 上传、选择格式、转换下载三步；源质量说明；截取建议；本地处理说明；失败排查。
- **CTA：** `开始转换` → `#/convert`；`联系支持` → `#/contact`。
- **数据边界：** 不接触媒体；解释核心工具边界。
- **响应式/无障碍：** 编号步骤使用语义列表；小屏单栏；焦点和标题层级清晰。
- **SEO：** Title `How to Convert Video to Audio — Video to Audio`；Description `Learn how to extract MP3, WAV, FLAC or AAC from video in your browser, including format, quality and troubleshooting guidance.`；Canonical 目标 `https://videotoaudio.site/#/how-to`；未来 clean URL `https://videotoaudio.site/how-to`；H1 `How to convert video to audio`。
- **证据映射：** A1、A3；D1、D2、D3。

#### 关于页 `#/about`

- **页面 ID：** `about`
- **目标：** 说明产品为何把浏览器本地处理作为核心架构，以及免费与高级能力关系。
- **关键内容：** 产品使命、FFmpeg WebAssembly、本地处理差异、免费层和高级方向。
- **CTA：** `开始转换` → `#/convert`；`查看定价` → `#/pricing`。
- **数据边界：** 不接触媒体；所有隐私声明与隐私政策一致。
- **响应式/无障碍：** 易读单栏；标题层级连续；链接可键盘访问。
- **SEO：** Title `About — Video to Audio`；Description `Learn how Video To Audio extracts audio locally in your browser and why local processing protects user media.`；Canonical 目标 `https://videotoaudio.site/#/about`；未来 clean URL `https://videotoaudio.site/about`；H1 `About Video to Audio`。
- **证据映射：** A1、A2；C1–C4；P1–P3。

## 3. 导航与共享组件

### 3.1 导航映射

| 导航位置 | 链接 | 目的 |
|---|---|---|
| 品牌 | `#/` | 返回首页与首页转换器 |
| 主导航 | `#/convert` | 核心工具 |
| 主导航 | `#/pricing` | 定价 |
| 主导航 | `#/contact` | 联系 |
| 页脚转换器组 | `#/convert`、`#/mp4-to-mp3`、`#/mov-to-mp3`、`#/webm-to-mp3`、`#/how-to` | 工具与格式入口、使用说明 |
| 页脚支持与法务组 | `#/pricing`、`#/about`、`#/legal`、`#/privacy`、`#/terms`、`#/contact` | 商业、产品、法务和联系入口 |

移动端导航不得仅靠悬浮菜单；当空间不足时可换行或使用可访问的原生 `<details>` 展开机制，并保留所有页面入口。

### 3.2 共享组件

| 组件 | 使用页面 | 约束 |
|---|---|---|
| 站点 Header | 全部 | 品牌链接首页；当前路由状态；键盘可用；小屏可换行 |
| 转换器模板 | 首页、核心工具页、MP4/MOV/WebM 页 | 必须复用同一初始化、校验、状态和错误逻辑；不得复制后产生差异 |
| 文件摘要 | 转换器 | 名称、大小、类型、时长/分辨率；长名称可读 |
| 格式/质量设置 | 转换器 | MP3/WAV/FLAC/AAC；状态可访问；与 CTA 同步 |
| 进度与状态 | 转换器 | 不确定或真实进度；live region；错误 alert |
| 结果面板 | 转换器 | 音频控件、下载、重置；临时 URL 生命周期正确 |
| 隐私提示 | 转换器、首页、隐私政策、关于页 | 表述一致：“媒体不上传”，同时承认 CDN/分析/广告网络数据 |
| 定价卡 | 定价页 | 明确 Free、计划中状态；不可用 CTA 禁用并解释 |
| 法务页框架 | 法务索引、隐私、条款 | 单栏、更新时间、联系入口、标题层级 |
| Footer | 全部 | 完整页面入口；产品声明与实际一致 |

## 4. 页面到需求的反向映射

| 需求章节 | 对应页面 |
|---|---|
| 6.1 首页 | 首页 `#/` |
| 6.2 核心工具页 | 核心工具 `#/convert`、首页内嵌工具、MP4/MOV/WebM 补充工具入口 |
| 6.3 定价页 | 定价 `#/pricing` |
| 6.4 法务页 | 法务索引 `#/legal`、隐私 `#/privacy`、条款 `#/terms` |
| 6.5 联系页 | 联系 `#/contact` |
| 7 核心工具契约 | 转换器模板的全部使用页面 |
| 4 数据处理与隐私边界 | 首页、核心工具、定价、法务、关于、联系 |
| 8 非功能要求 | 全部页面 |

## 5. 路由完整性检查

| 检查项 | 结果 |
|---|---|
| 首页存在 | 是：`#/` |
| 核心 Video To Audio 工具页存在 | 是：`#/convert`；首页复用同一工具 |
| 定价页存在 | 是：`#/pricing` |
| 法务页存在 | 是：`#/legal`，并有 `#/privacy`、`#/terms` 两个独立正文路由 |
| 联系页存在 | 是：`#/contact` |
| 补充格式意图页存在 | 是：MP4、MOV、WebM |
| 使用说明和关于页存在 | 是：`#/how-to`、`#/about` |
| 每个页面有目标、内容与 CTA | 是，见第 2 节 |
| 每个页面有响应式与无障碍要求 | 是，见第 2 节及需求第 6、8 节 |
| 每个页面有 SEO 元数据 | 是，见第 2 节 |
| 核心工具状态完整 | 是：需求第 7 节定义上传、校验、转换、预览、下载与失败恢复 |
| 数据边界清晰 | 是：需求第 4 节；各页均标注媒体与运营数据边界 |
| 与竞争、定价、社区证据可追溯 | 是：各页“证据映射”及需求第 3 节 |

## 6. 实施优先级

1. 实现共享 Header、Footer、路由表、meta 更新和五个必需角色。
2. 实现共享转换器模板及完整状态机，确保成功、失败和重置路径。
3. 实现隐私政策、使用条款与联系页的内容和边界。
4. 实现定价页并确保规划中按钮不可误触。
5. 补充 MP4、MOV、WebM、使用说明和关于页。
6. 按第 5 节逐项核对路由、元数据、响应式、无障碍和数据声明。

---

**最终状态：已完成**
