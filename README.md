# Techdou Profile

Techdou 的个人站点（纯静态多页）。首页为项目展示页——上半屏是线上服务精选，下半屏是 GitHub 开源项目精选；附简历页；首页还有一只可拖拽的桌面宠物「小豆」。

线上作品集：<https://techdou.com/> · 豆秀禄个人简历：<https://profile.techdou.com/>

## 功能

- **首页 `index.html`**：项目展示、时间线，配水墨风装饰素材（`assets/motifs/`）。首屏是「小豆滚动镜头剧场」——基于 Three.js 的 3D 角色场景，随滚动沿 CatmullRom 曲线轨道切换机位（three@0.160 已 vendor 到本地 `vendor/three/`，不再依赖 CDN；模型与环境贴图本地）。
- **开源项目区**：按 Agent Skills / Teaching & Visual / Tools 三组分类，10 张精选卡片走两栏网格，每张卡片悬停时随鼠标位置显影一幅专属水墨意象图（`assets/motifs/oss-*.webp`）；组内其余项目以内联小字流收录，底部汇入 GitHub 全部仓库入口。
- **简历页 `resume.html`**：在线简历，页内可打开简历 PDF。PDF 文件不进仓库，只放在正式域名源站的服务器上（见「部署」），所以 GitHub Pages 上没有它。
- **桌面宠物**：首页 iframe 内嵌的宠物系统，当前登场角色为 **小豆**（站在书卷上）。支持自由游荡、哲理语录气泡、鼠标靠近逃跑、拖拽抛掷。宠物模块独立，详见 [`pet/`](./pet) 目录。

> 宠物系统是多皮肤框架，皮肤在 `pet/pet.js` 的 `PET_CONFIG.skins` 中定义，用 `enabled` 开关控制是否登场。`科技豆`、`豆懂AI` 两个皮肤当前设为 `enabled: false` 暂时下线，定义保留，删掉该字段即可恢复。

## 目录结构

```
techdou-profile/
├── index.html              首页（Projects）
├── resume.html             简历页
├── css/
│   ├── common.css          共享 design tokens / reset
│   └── fonts.css           自托管字体声明（@font-face 原样镜像 Google Fonts 返回结果）
├── js/
│   └── theatre.js          3D 剧场脚本（自 index.html 拆出，ESM）
├── vendor/
│   └── three/              three@0.160 本地 vendor（core + loaders + draco decoder）
├── assets/                 站点静态资源
│   ├── fonts/                网页字体文件（Fraunces / Work Sans / Noto Serif SC / Noto Sans SC，按 unicode-range 分片，各目录含 OFL.txt）
│   ├── logo-180.png          apple-touch-icon（180×180 PNG）
│   ├── og-default.jpg        社交分享封面图（1200×630）
│   ├── domain-bg-*.webp      各领域卡片背景图
│   ├── photo.webp            头像
│   ├── wechat.webp           微信二维码
│   ├── motifs/               水墨风装饰素材（作品区：梅兰竹菊 / 山水 / 印章；开源区：古琴 / 桥 / 海浪 / 山峰 / 锦囊 / 书卷 / 画笔 / 折扇 / 水车 / 编钟）
│   ├── env/                  3D 剧场环境贴图（草地 PBR 三件套 + 天空 HDR）
│   └── model/                3D 剧场角色模型（小豆.glb + 小豆-cutout.png 兜底贴片）
└── pet/                    桌面宠物模块（首页 iframe 内嵌）
    ├── pet.html              iframe 宿主
    ├── pet.js                宠物系统（多皮肤、物理、语录、拖拽桥接）
    └── assets/
        ├── xiaodou/          小豆精灵图（idle 变体 / walk×4 / sleep×2 / wave·happy / 书卷底座）
        ├── techdou/          科技豆精灵图（已下线，保留定义）
        └── douknow/          豆懂AI 精灵图（已下线，保留定义）
```

## 本地预览

纯静态站点。首页导航使用正式简历网址；本地预览两页时，可起本地服务器后分别访问 `/` 和 `/resume.html`：

```bash
python -m http.server 8000
# 浏览器访问 http://localhost:8000
```

## 宠物模块说明

宠物系统位于 `pet/`，通过 iframe 嵌入首页。iframe 全程 `pointer-events: none` 不拦截页面交互，拖拽靠 `postMessage` 在父页面与 iframe 间传递坐标。

- **皮肤配置**：在 `pet/pet.js` 的 `PET_CONFIG.skins` 数组中定义，每个皮肤含 `frames`（精灵图路径）、`quotes`（语录）、可选的底座尺寸参数（`cloudScaleW/H`、`cloudOffsetY`）、`enabled` 开关。
- **活动范围**：父页面通过 `douknow-pet-surface`（活动区）和 `douknow-pet-exclusions`（禁区矩形）两条消息控制。当前 `#meet-xiaodou` 剧场区和导航条为禁区，小豆只在 `main` / 时间线 / 页脚区域活动。
- **新增皮肤**：把精灵图（透明 webp）放入 `pet/assets/<skin名>/`，在 `skins` 数组追加一项（设 `enabled: true`）即可。
- **更换底座**：修改对应 skin 的 `frames.cloud` 路径，并按素材宽高比调整 `cloudScaleW/H`。

精灵图成品在 `pet/assets/`。生成原图、提示词和处理脚本单独归档，不随站点发布；本地生成和验证产物可放在 `outputs/`（Git 忽略）。

## 部署

站点由 GitHub Actions 自动部署，无需手动操作：

- `origin` → `techdou/techdou-profile`（源码仓库，本仓库）
- 推送到 `origin/main` 后，[deploy workflow](.github/workflows/deploy-pages.yml) 通过 SSH deploy key 把站点文件同步到 `techdou/techdou.github.io` 发布仓库。GitHub Pages 地址不是正式网址。
- 首页、简历、静态资源、根目录的 `robots.txt` / `llms.txt` / `sitemap.xml` / `sitemap-profile.xml`、README 或 workflow 有变动时触发同步；改 `.gitignore` 不会触发。
- 部署前 workflow 会跑 `python3 .github/scripts/check-assets.py`：扫描页面与脚本引用的本地资源路径并逐一核对存在性，缺文件直接失败，防止"删了素材但代码还在引用"上线。

正式域名的 CDN 还需检查文本响应和页面缓存。

- CDN 返回文本资源时，`Content-Type` 可能缺少 `charset`。HTML 可以通过页内的 `<meta charset="UTF-8">` 声明编码，浏览器直接打开 `llms.txt` 这类纯文本时则可能显示乱码。应在 CDN 层为纯文本设置 `Content-Type: text/plain; charset=utf-8`，文件保持 UTF-8 无 BOM。添加 BOM 可能使部分抓取器无法识别首行标题。
- 部署后，用同一页面的原始 URL 和带新查询参数的 URL 对比本次改动。若原始 URL 仍显示旧内容，而带参数的 URL 已显示新版，应刷新对应页面的 CDN 缓存，再复查原始 URL。
- 上线验收时，分别检查 `https://techdou.com/llms.txt` 和 `https://profile.techdou.com/llms.txt` 的响应头，确认两者的 `Content-Type` 都包含 `charset=utf-8`。

简历 PDF（`assets/douxiulu_resume.pdf`）不进仓库，只存在于正式域名源站：

- `.gitignore` 排除 `assets/*.pdf`。部署前校验对它的引用做豁免；但如果它被 git 跟踪，校验会直接失败，避免随仓库进 GitHub、被同步到 Pages。
- 更新方法：把新 PDF 上传覆盖源站上的同名文件，再改 `resume.html` 里链接的 `?v=` 版本号并提交。nginx 与 CDN 对 PDF 发一年期不可变缓存，不改版本号访客会一直看到旧文件。

## 搜索与 Agent 检索

`index.html` 的作品集和 `resume.html` 的个人简历使用同一个 `Person` 标识（`https://profile.techdou.com/#person`）。两个页面各有正式地址，作品集不替代简历。`sitemap.xml` 只列 techdou.com 的页面，`sitemap-profile.xml` 只列 profile.techdou.com——Sitemap 协议要求 sitemap 文件只能含本 host 的 URL；`robots.txt` 同时声明两个 Sitemap，两个域名下都能被爬虫发现。`llms.txt` 收录个人简历、线上服务和三组共 10 个精选开源项目，并提供全部线上作品和 GitHub 仓库的入口。

当前 workflow 的目标是 GitHub Pages 仓库。正式域名上线后需分别验收：`techdou.com/` 提供作品集及其 `sitemap.xml`、`llms.txt`，`profile.techdou.com/` 提供新版简历及自己的 sitemap。两个域名都要检查 Cloudflare 最终返回的 `robots.txt` 是否允许目标搜索与检索爬虫。

## 技术栈

- 原生 HTML / CSS / JavaScript，无构建步骤
- Canvas 2D 绘制宠物
- Three.js 0.160（3D 滚动剧场，ESM + importmap，从本地 `vendor/three/` 加载）
- 自托管网页字体（`css/fonts.css` 镜像自 Google Fonts，SIL OFL 1.1 许可）：Fraunces / Work Sans / Noto Serif SC / Noto Sans SC，不再请求 fonts.googleapis.com / fonts.gstatic.com
