# Techdou Profile

Techdou 的个人站点：纯静态多页，无构建步骤。首页是项目展示页，首屏是 3D 滚动剧场「小豆」；另有一页在线简历。

- 线上作品集：<https://techdou.com/>
- 个人简历：<https://profile.techdou.com/>

## 功能

- **首页 `index.html`**：项目展示页。
  - 首屏「小豆滚动镜头剧场」：Three.js 场景，随滚动沿 CatmullRom 曲线轨道切换机位。小豆模型自带骨骼与一段 9.6 秒循环的待机动作，眼神跟随镜头并定时眨眼，身后有一层随镜头产生分层视差的弹幕。脚本在 `js/`。
  - 加载兜底：模型加载失败时退回抠图贴片 `assets/model/小豆-cutout.png`；贴片也失败时，用基础几何体现场拼一只小豆。
  - 系统开启「减少动态」时不播骨骼动画，眼神与弹幕保持静止。
  - 下半部分是线上服务精选、时间线与开源项目精选，项目卡片悬停时显影一幅水墨意象图（`assets/motifs/`）。
- **开源项目区**：按 Agent Skills / Teaching & Visual / Tools 分三组，10 张精选卡片走两栏网格，组内其余项目以内联小字流收录，底部汇入 GitHub 全部仓库入口。
- **简历页 `resume.html`**：在线简历，页内可打开简历 PDF。PDF 不进仓库，只放在正式域名源站（见「部署」），GitHub Pages 上没有它。
- **桌面宠物**：首页 iframe 内嵌，当前登场角色为**小豆**（站在书卷上），支持自由游荡、哲理语录气泡、鼠标靠近逃跑、拖拽抛掷。模块独立，见 `pet/`。

## 目录结构

```
techdou-profile/
├── index.html              首页（Projects）
├── resume.html             简历页
├── robots.txt              爬虫规则，同时声明两个 sitemap
├── sitemap.xml             techdou.com 的 sitemap
├── sitemap-profile.xml     profile.techdou.com 的 sitemap
├── llms.txt                面向 AI 检索的站点摘要
├── css/
│   ├── common.css          共享 design tokens / reset
│   └── fonts.css           自托管字体声明（@font-face 原样镜像 Google Fonts 返回结果）
├── js/                     首屏 3D 剧场（ESM，由 index.html 加载）
│   ├── theatre.js          主脚本：相机轨道、场景、模型加载与兜底、动画循环
│   ├── eyes.js             小豆的眼神跟随与眨眼
│   └── danmaku.js          小豆身后的弹幕层
├── vendor/
│   └── three/              three@0.160 本地 vendor（core + loaders + draco decoder）
├── assets/                 站点静态资源
│   ├── fonts/              网页字体（Fraunces / Work Sans / Noto Serif SC / Noto Sans SC，按 unicode-range 分片，各目录含 OFL.txt）
│   ├── motifs/             水墨风装饰素材（作品区：梅兰竹菊 / 山水 / 印章；开源区：古琴 / 桥 / 海浪 / 山峰 / 锦囊 / 书卷 / 画笔 / 折扇 / 水车 / 编钟）
│   ├── env/                3D 剧场环境贴图（草地 PBR 三件套 + 天空 HDR）
│   ├── model/              3D 剧场角色模型（小豆.glb：骨骼 + 待机动作；小豆-cutout.png：兜底贴片）
│   ├── logo.svg            站点图标
│   ├── logo-180.png        apple-touch-icon（180×180 PNG）
│   ├── og-default.jpg      社交分享封面图（1200×630）
│   ├── domain-bg-*.webp    各领域卡片背景图
│   ├── photo.webp          头像
│   └── wechat.webp         微信二维码
├── pet/                    桌面宠物模块（首页 iframe 内嵌）
│   ├── pet.html            iframe 宿主
│   ├── pet.js              宠物系统（多皮肤、物理、语录、拖拽桥接）
│   └── assets/             各皮肤精灵图
│       ├── xiaodou/        小豆（idle 变体 / walk×4 / sleep×2 / wave·happy / 书卷底座）
│       ├── techdou/        科技豆（已下线，保留定义）
│       └── douknow/        豆懂AI（已下线，保留定义）
└── .github/
    ├── workflows/
    │   └── deploy-pages.yml    同步到 GitHub Pages 发布仓库
    └── scripts/
        └── check-assets.py     部署前资源引用校验
```

## 本地预览

页面使用 ES 模块，需要起本地服务器，不能直接双击打开：

```bash
python -m http.server 8000
# 首页   http://localhost:8000/
# 简历页 http://localhost:8000/resume.html
```

首页导航指向正式简历网址；「简历 PDF」按钮在本地和 GitHub Pages 上是 404。

## 3D 剧场脚本

`index.html` 末尾以 `<script type="module">` 加载 `js/theatre.js` 作为入口，裸模块名 `three` 经 importmap 指向 `vendor/three/`。

- `theatre.js`：相机轨道、程序化天空与草地、模型加载与兜底、动画循环。
- `eyes.js`：眼神与眨眼。模型里的眼睛是独立网格 `XiaodouEyes`，底色贴图是 15 槽位的竖向图集（5 个注视方向 × 睁 / 半闭 / 闭），切换表情只需平移贴图。节奏常量在文件顶部。
- `danmaku.js`：弹幕层。文案 `LINES`、景深 `LAYERS`、行位置 `ROWS` 三张表都在文件顶部，调参不用翻后面的逻辑。

替换 `assets/model/小豆.glb` 后，同步递增 `theatre.js` 里 `MODEL_URL` 的版本号。

## 桌面宠物

宠物系统位于 `pet/`，通过 iframe 嵌入首页。iframe 全程 `pointer-events: none` 不拦截页面交互，拖拽靠 `postMessage` 在父页面与 iframe 间传递坐标。

- **皮肤配置**：在 `pet/pet.js` 的 `PET_CONFIG.skins` 数组中定义，每个皮肤含 `frames`（精灵图路径）、`quotes`（语录）、可选的底座尺寸参数（`cloudScaleW/H`、`cloudOffsetY`）、`enabled` 开关。`科技豆`、`豆懂AI` 两个皮肤当前为 `enabled: false`，定义保留，删掉该字段即可恢复。
- **活动范围**：父页面通过 `douknow-pet-surface`（活动区）和 `douknow-pet-exclusions`（禁区矩形）两条消息控制。当前 `#meet-xiaodou` 剧场区和导航条为禁区，小豆只在 `main` / 时间线 / 页脚区域活动。
- **新增皮肤**：把精灵图（透明 webp）放入 `pet/assets/<皮肤名>/`，在 `skins` 数组追加一项（设 `enabled: true`）。
- **更换底座**：修改对应皮肤的 `frames.cloud` 路径，并按素材宽高比调整 `cloudScaleW/H`。

精灵图成品在 `pet/assets/`。生成原图、提示词和处理脚本单独归档，不随站点发布。

## 部署

站点有两条上线链路，推送后两条都要确认。

### GitHub Pages（自动）

推送到 `origin/main` 后，[deploy workflow](.github/workflows/deploy-pages.yml) 自动执行：

1. 运行 `python3 .github/scripts/check-assets.py`：扫描页面与脚本引用的本地资源和 ES 模块之间的相对 import，缺文件直接失败。
2. 通过 SSH deploy key 把站点文件 rsync 到发布仓库 `techdou/techdou.github.io`，由 GitHub Pages 提供。`.git/`、`.github/`、`.gitignore` 等开发文件不参与同步。

首页、简历页、静态资源、根目录的 `robots.txt` / `llms.txt` / `sitemap*.xml`、README 或 workflow 有变动时触发；只改 `.gitignore` 不触发。GitHub Pages 地址不是正式网址。

### 正式域名（手动）

`techdou.com`、`www.techdou.com`、`profile.techdou.com` 由源站服务器上的本仓库克隆直接提供，仓库根目录就是站点根目录。推送**不会**自动更新它：需要在服务器上拉取 `main`，再刷新 CDN 缓存。回滚点就是拉取前的提交。

- **CDN 缓存**：HTML 与静态资源在 CDN 上缓存很久。部署后用同一页面的原始 URL 和带新查询参数的 URL 对比；原始 URL 仍是旧内容而带参数的已是新版，说明命中了旧缓存，刷新后再复查。
- **长缓存与版本号**：`js` / `css` / 图片 / 字体以一年期不可变缓存下发。改动这类文件时给引用加或改 `?v=`（如 `js/theatre.js?v=20261130`、`小豆.glb?v=3`、`pet.js?v=11`），否则 CDN 和回访访客的浏览器会继续用旧文件。
- **文本编码**：纯文本资源保持 UTF-8 无 BOM，并在 CDN 层为 `.txt` 设 `Content-Type: text/plain; charset=utf-8`。HTML 有页内的 `<meta charset="UTF-8">` 声明，浏览器直接打开 `llms.txt` 这类纯文本时没有这层声明。加 BOM 可能让部分抓取器识别不了 `llms.txt` 的首行标题。

### 上线验收

- 两个正式域名都能打开：`techdou.com/` 提供作品集、`sitemap.xml`、`llms.txt`；`profile.techdou.com/` 提供简历页及自己的 sitemap。
- `https://techdou.com/llms.txt` 与 `https://profile.techdou.com/llms.txt` 的响应头 `Content-Type` 都包含 `charset=utf-8`。
- Cloudflare 最终返回的 `robots.txt` 允许目标搜索与检索爬虫。

### 简历 PDF

`assets/douxiulu_resume.pdf` 不进仓库，只存在于正式域名源站：

- `.gitignore` 排除所有 PDF。部署前校验对它的引用做豁免，但它一旦被 git 跟踪，校验直接失败，避免随仓库进 GitHub、被同步到 Pages。
- 更新方法：用新 PDF 覆盖源站上的同名文件，再改 `resume.html` 里链接的 `?v=` 并提交。PDF 同样是一年期不可变缓存，不改版本号访客会一直看到旧文件。

## 搜索与 Agent 检索

`index.html` 的作品集和 `resume.html` 的个人简历使用同一个 `Person` 标识（`https://profile.techdou.com/#person`）。两个页面各有正式地址，作品集不替代简历。`sitemap.xml` 只列 techdou.com 的页面，`sitemap-profile.xml` 只列 profile.techdou.com——Sitemap 协议要求 sitemap 文件只能含本 host 的 URL；`robots.txt` 同时声明两个 Sitemap，两个域名下都能被爬虫发现。`llms.txt` 收录个人简历、线上服务和三组共 10 个精选开源项目，并提供全部线上作品和 GitHub 仓库的入口。

## 仓库约定

- **被跟踪的文件都会公开**：仓库根目录就是站点根目录，任何进入版本控制的文件都会经部署出现在公网。
- **`.gitignore` 三条底线**：私密信息与密钥绝不入库；开发软件的配置目录不入库；文档与开发状态不入库。仓库根目录的 `md` / `txt` 默认被忽略，只放行 `README.md`、`robots.txt`、`llms.txt`，要公开别的文档需在 `.gitignore` 里显式加 `!` 例外。
- **本地产物的去向**：素材生成中间件、验证截图、一次性脚本放 `outputs/`；改动前的回滚点放 `archive/存档/`。两者都不入库。
- **提交信息**：Conventional Commits，中文标题，如 `feat(theatre): …`、`docs(readme): …`；一件事一笔提交。
- **改动资源后**：提交前运行 `python .github/scripts/check-assets.py`。

## 技术栈

- 原生 HTML / CSS / JavaScript，无构建步骤
- Three.js 0.160（MIT，见 `vendor/three/LICENSE`）：3D 滚动剧场，ESM + importmap，从本地 `vendor/three/` 加载
- Canvas 2D：桌面宠物
- 自托管网页字体（SIL OFL 1.1）：Fraunces / Work Sans / Noto Serif SC / Noto Sans SC，`css/fonts.css` 镜像自 Google Fonts，不再请求 fonts.googleapis.com / fonts.gstatic.com
- Python 3：仅用于部署前的资源引用校验
