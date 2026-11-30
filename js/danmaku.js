import * as THREE from 'three';

/**
 * 小豆身后的弹幕层
 * 衬线短句画进 canvas 贴图，作为半透明贴片放进剧场场景、立在小豆背后。
 * 必须进 3D 场景而不是叠 DOM：剧场 canvas 被 HDRI 天空填满，DOM 压在它下面会被盖住；
 * 进了场景才真的"在模型后面"——被小豆遮挡、与云朵花瓣有前后、镜头绕行时有分层视差。
 *
 * 每句的状态只有一个屏幕坐标 u（沿轨道匀速左移），每帧再换算回所在纵深平面的世界坐标：
 * - 行高、字号、漂移速度、候场与回绕的间距都按屏幕算，所以每个机位都不压字、不追尾；
 * - 视差是"每层一个偏移"：取小豆正后方那一点在当前镜头下的屏幕横坐标，整层一起平移。
 *   同层句子的偏移量相同，镜头怎么绕，同轨间距都不会被拉乱。
 */
export function createDanmaku(scene, camera) {
    /* 文案：只写眼前的场景与情绪，不复述卡片上的话 */
    const LINES = [
        { text: '嘿，是我',          row: 0 },
        { text: 'stay curious',     row: 0, en: true },
        { text: '谢谢你路过',        row: 1 },
        { text: '今天也在等你',      row: 1 },
        { text: 'take your time',   row: 1, en: true },
        { text: '往下，还有更多',    row: 2 },
        { text: '坐一会儿再走',      row: 2 },
        { text: '你来啦',            row: 3 },
        { text: '云走得很慢',        row: 4 },
        { text: '光落在草地上',      row: 4 },
        { text: '风把花瓣带来了',    row: 4 },
        { text: '天空很蓝，适合发呆', row: 5 },
        { text: '欢迎来到这里',      row: 5 },
        { text: '比一个 V',          row: 6 },
        { text: '慢慢看，不着急',    row: 6 },
        { text: '花瓣落下来的速度，刚刚好', row: 7 },
        { text: 'Build with rigor. Write with soul.', row: 7, en: true },
    ];

    /* 三档景深：各自站在小豆背后不同远近的平面上，越远越淡、越慢、字越小。
       size 是屏幕上的字高（NDC，0.057 ≈ 26px@900px 高），speed 是屏幕上的漂移速度（NDC/s） */
    const LAYERS = [
        { z: -3.0, size: 0.057, speed: 0.062, alpha: 0.62, blur: 0     },
        { z: -5.6, size: 0.049, speed: 0.032, alpha: 0.52, blur: 0.02  },
        { z: -9.0, size: 0.045, speed: 0.017, alpha: 0.42, blur: 0.045 },
    ];
    /* 视差锚点：各层平面上"小豆正后方"的那一点，正面机位时落在屏幕正中 */
    const ANCHORS = LAYERS.map(L => new THREE.Vector3(0, 1, L.z));
    /* 屏幕上的 8 条轨道（NDC 纵坐标，-1 底 → 1 顶）：自下而上近/中/远交替，行距 31px@900px 高。
       最下一行在大标题与卡片顶边之上，最上一行在导航条之下 */
    const ROWS = [0.293, 0.362, 0.431, 0.500, 0.569, 0.638, 0.707, 0.776];
    const ROW_LAYER = [0, 1, 2, 0, 1, 2, 0, 2];
    const BOB = 0.004;                 // 上下浮动的幅度（NDC）
    const GAP = 0.08;                  // 同轨相邻两句的最小屏上间隙（NDC，≈58px@1440 宽）

    const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const FONT_PX = 112;               // 贴图字号，远大于上屏尺寸，高分屏也不糊
    const PLANE_EM = 1.6;              // 贴图高度 = 1.6 倍字号（上下留白）
    const TRACK = 0.14;                // 中文字距（em）
    const WORD_GAP = 0.42;             // 英文词距（em），缩小后词与词不粘连
    const INK = [[33, 26, 22], [176, 104, 78]];   // 中文墨褐（--bean-ink）/ 英文陶土（--accent-terracotta）
    const HAZE = [60, 74, 86];         // 远处向天光靠拢的蓝灰（大气透视）

    const group = new THREE.Group();
    group.visible = false;
    scene.add(group);

    const plane = new THREE.PlaneGeometry(1, 1);
    const items = LINES.map((l, i) => {
        const L = LAYERS[ROW_LAYER[l.row]];
        return {
            ...l, L,
            alpha: Math.min(0.72, L.alpha * (l.en ? 1.3 : 1)), // 陶土比墨浅，补一点存在感
            phase: i * 1.7,               // 浮动与呼吸的相位错开
            c: null, g: null, tex: null, mat: null, mesh: null,
            aspect: 1, half: 0, u: 0,     // 贴图宽高比 / 屏上半宽 / 沿轨道的屏幕横坐标（不含视差）
        };
    });

    const sstep = (a, b, x) => {
        const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
        return t * t * (3 - 2 * t);
    };
    const fontOf = en => en
        ? `italic 400 ${FONT_PX}px "Fraunces", Georgia, serif`
        : `600 ${FONT_PX}px "Noto Serif SC", "Songti SC", serif`;

    let painted = false, laidOut = false, born = 0;

    /* 把所有句子画进各自的 canvas 贴图（可重复调用：字体晚到时重画一遍） */
    function paint() {
        items.forEach(it => {
            if (!it.c) {
                it.c = document.createElement('canvas');
                it.g = it.c.getContext('2d');
            }
            const g = it.g, font = fontOf(it.en);
            // 中文逐字画以加字距；英文按词画（词内保留连字与字偶距）
            const tokens = it.en ? it.text.split(' ') : Array.from(it.text);
            const gap = FONT_PX * (it.en ? WORD_GAP : TRACK);
            g.font = font;
            let textW = -gap;
            const widths = tokens.map(tk => { const w = g.measureText(tk).width; textW += w + gap; return w; });

            it.c.width = Math.ceil(textW + FONT_PX * 0.5);
            it.c.height = Math.round(FONT_PX * PLANE_EM);
            g.font = font; // 改画布尺寸会清空上下文状态
            if (it.L.blur && 'filter' in g) g.filter = `blur(${(FONT_PX * it.L.blur).toFixed(1)}px)`;
            const far = ROW_LAYER[it.row] / (LAYERS.length - 1), base = INK[it.en ? 1 : 0]; // 0 近 → 1 远
            g.fillStyle = `rgb(${base.map((v, i) => Math.round(v + (HAZE[i] - v) * far)).join(',')})`;
            g.textBaseline = 'middle';

            let x = FONT_PX * 0.25;
            const y = it.c.height / 2;
            tokens.forEach((tk, i) => { g.fillText(tk, x, y); x += widths[i] + gap; });

            it.aspect = it.c.width / it.c.height;
            if (!it.mesh) {
                it.tex = new THREE.CanvasTexture(it.c);
                it.tex.colorSpace = THREE.SRGBColorSpace;
                // toneMapped 关掉：墨色按画上去的原样输出，不被场景曝光改写
                it.mat = new THREE.MeshBasicMaterial({ map: it.tex, transparent: true, depthWrite: false, toneMapped: false });
                it.mesh = new THREE.Mesh(plane, it.mat);
                it.mesh.position.set(0, 0, it.L.z);
                group.add(it.mesh);
            } else {
                it.tex.needsUpdate = true;
            }
        });
        painted = true;
    }

    const _view = new THREE.Matrix4(), _vp = new THREE.Matrix4(), _vpInv = new THREE.Matrix4();
    const _a = new THREE.Vector3(), _c = new THREE.Vector3(), _p = new THREE.Vector3();

    /* 屏幕坐标 → 相机射线 → 与纵深平面 z 的交点（结果留在 _p） */
    function onPlane(ndcX, ndcY, z) {
        _p.set(ndcX, ndcY, 0.5).applyMatrix4(_vpInv).sub(camera.position);
        // 射线几乎平行于平面时（镜头贴到平面高度）退回一个足够远的位置
        const t = _p.z > -1e-3 ? 40 : (z - camera.position.z) / _p.z;
        return _p.multiplyScalar(t).add(camera.position);
    }

    /* 把某一句放到指定的屏幕位置上（换算成它所在纵深平面的世界坐标） */
    function placeAt(it, nx, ny) {
        it.mesh.position.copy(onPlane(nx, ny, it.L.z));
    }

    /* 开场：每轨从左到右依次排开，一部分落在屏幕右缘外候场，密度与平时一致 */
    function layout(shift) {
        const rows = new Map();
        items.forEach(it => rows.set(it.row, (rows.get(it.row) || []).concat(it)));
        rows.forEach(arr => {
            let u = -0.9 + Math.random() * 0.3 - arr[0].half - shift[ROW_LAYER[arr[0].row]];
            arr.forEach((it, i) => {
                it.u = u;
                if (arr[i + 1]) u += it.half + arr[i + 1].half + GAP + Math.random() * 1.6;
            });
        });
        laidOut = true;
        born = performance.now();
        group.visible = true;
    }

    /* 回绕：到屏幕右缘外随机远处候场；若同轨已有句子排在那边，就接在它后面 */
    function respawn(it, shift) {
        let u = 1 + Math.random() * 4 + it.half - shift[ROW_LAYER[it.row]];
        for (const o of items) {
            if (o !== it && o.row === it.row) u = Math.max(u, o.u + o.half + it.half + GAP);
        }
        it.u = u;
    }

    /* 每帧由剧场在镜头就位后调用；dt / t 在 reduced-motion 下传 0（静置） */
    function update(dt, t, p) {
        if (!painted) return;
        camera.updateMatrixWorld();
        _view.copy(camera.matrixWorld).invert();
        _vp.multiplyMatrices(camera.projectionMatrix, _view);
        _vpInv.copy(_vp).invert();

        // 竖屏：字缩一号、隔行显示
        const narrow = camera.aspect < 0.75;
        const k = narrow ? 0.72 : 1;
        // 屏幕上的 1 个 NDC 单位（视口半高）= 深度 × tan(半视场) 的世界尺寸
        const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
        const appear = REDUCED ? 1 : sstep(0, 1600, performance.now() - born);
        // 屏上半宽（占半屏宽的比例）：贴图宽 = 字高 × 1.6 × 宽高比，NDC 横向 1 个单位是半屏宽
        items.forEach(it => { it.half = it.L.size * k * PLANE_EM * it.aspect / (2 * camera.aspect); });

        // 视差：各层锚点此刻的屏幕横坐标，整层一起平移
        const shift = ANCHORS.map(a => _a.copy(a).applyMatrix4(_vp).x);
        if (!laidOut) layout(shift);

        // 大标题与卡片垂直居中、高度固定（像素），视口越矮它们的顶边越高；导航条同理。
        // 按视口高度算出让位线：900px 高时 8 行全在安全带内，矮窗口里首尾两行自己淡出让位
        const floor = 190 / window.innerHeight, ceil = 1 - 120 / window.innerHeight;
        // 竖屏首屏的大标题居中，正压在第 4–6 行上：这三行跟着标题一起退场后再现身
        const heroGone = sstep(0.02, 0.09, p);
        const rowVis = ROWS.map((y, r) => sstep(floor, floor + 0.03, y) * sstep(ceil, ceil - 0.03, y)
            * (narrow && r >= 4 && r <= 6 ? heroGone : 1));

        for (const it of items) {
            const m = it.mesh, L = it.L;
            const s = shift[ROW_LAYER[it.row]];
            if (dt) it.u -= L.speed * dt;
            let x = it.u + s;             // 此刻的屏幕横坐标
            if (x < -(1 + it.half + 0.15)) { respawn(it, shift); x = it.u + s; }

            placeAt(it, x, ROWS[it.row] + Math.sin(t * 0.45 + it.phase) * BOB);
            // 只绕 y 轴朝向镜头：字始终立着、正面可读，侧面机位仍有纵深
            m.rotation.y = Math.atan2(camera.position.x - m.position.x, camera.position.z - m.position.z);
            // 字号按屏幕定，取沿视线的深度（到镜头的直线距离会让偏离中心的字偏大）；
            // 画面是平面而非球面，朝向镜头的贴片偏离中心时会被拉宽 1/cos，横向乘回 cos 抵消
            _c.copy(m.position).applyMatrix4(_view);
            const depth = -_c.z, h = L.size * k * PLANE_EM * tanHalf * depth;
            m.scale.set(h * it.aspect * depth / Math.hypot(_c.x, depth), h, 1);

            // 溶入溶出都贴着屏幕边缘完成，回绕永远发生在屏幕外
            const fade = sstep(1 - it.half + 0.14, 1 - it.half - 0.12, Math.abs(x)) * rowVis[it.row];
            const shown = narrow && it.row % 2 ? 0 : 1;
            it.mat.opacity = depth > 0.1 ? it.alpha * appear * fade * shown * (0.9 + 0.1 * Math.sin(t * 0.6 + it.phase)) : 0;
        }
    }

    /* 等文案用到的字体分片到位再画；2.5s 仍未到位就先用系统衬线画上，字体到了再重画 */
    if (document.fonts) {
        Promise.allSettled(LINES.map(l => document.fonts.load(fontOf(l.en), l.text))).then(paint, paint);
        setTimeout(() => { if (!painted) paint(); }, 2500);
    } else {
        paint();
    }

    return { update };
}
