import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

(function () {
    const MODEL_URL = './assets/model/小豆.glb';
    const TARGET_H = 1.7; // 模型归一化身高（场景单位）
    const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const section = document.getElementById('meet-xiaodou');
    const wrap = document.getElementById('xdCanvasWrap');
    const loadingEl = document.getElementById('xdLoading');
    const hintEl = document.getElementById('xdHint');
    const chapterEl = document.getElementById('xdChapter');
    const cards = Array.from(section.querySelectorAll('.xd-card'));
    const dots = Array.from(section.querySelectorAll('.xd-rail i'));
    const N = cards.length;
    const narrowMQ = window.matchMedia('(max-width: 820px)');

    /* --- 相机轨道节点（模型归一化到身高 1.7、脚踩原点）--- */
    const WAYPOINTS = [
        { pos: [0, 1.05, 4.6],  tgt: [0, 0.9, 0]  },  // 01 正面全身
        { pos: [2.7, 1.1, 2.5], tgt: [0, 0.85, 0] },  // 02 右侧中景
        { pos: [0.5, 1.45, 1.6],tgt: [0, 1.18, 0] },  // 03 头部特写
        { pos: [-2.4, 0.6, 2.3],tgt: [0, 0.85, 0] },  // 04 左侧低角度
        { pos: [0, 1.7, 6.4],   tgt: [0, 0.95, 0] }   // 05 平远收尾（带出地平线）
    ];
    // 用向心 CatmullRom 曲线把节点连成平滑轨道（比逐段线性插值更像摄像轨道）
    const posCurve = new THREE.CatmullRomCurve3(WAYPOINTS.map(w => new THREE.Vector3(...w.pos)), false, 'centripetal');
    const tgtCurve = new THREE.CatmullRomCurve3(WAYPOINTS.map(w => new THREE.Vector3(...w.tgt)), false, 'centripetal');

    /* --- 场景 / 渲染器 --- */
    const scene = new THREE.Scene();
    // 不加场景雾：要清亮透彻的天空草地；草地边缘由径向 alphaMap 自然消融

    /* 真实天空（Poly Haven CC0 纯蓝天 HDRI）：既当背景也当环境光照 */
    new RGBELoader().load('./assets/env/sky-puresky-1k.hdr', (tex) => {
        tex.mapping = THREE.EquirectangularReflectionMapping;
        scene.background = tex;
        scene.backgroundIntensity = 1.0; // 满亮度，蓝天透出来
        scene.environment = tex;
    });

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0); // 透明底，天空交给 CSS
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.NeutralToneMapping; // 保饱和度，草地绿、天空蓝不被洗掉
    renderer.toneMappingExposure = 1.0;
    wrap.appendChild(renderer.domElement);

    /* --- 灯光：暖阳 + 天光（HDRI 环境光分担后减弱）+ 冷调轮廓光 --- */
    scene.add(new THREE.HemisphereLight(0xbcd8ea, 0x8fae7c, 0.4));
    const sun = new THREE.DirectionalLight(0xfff2dd, 1.6);
    sun.position.set(4, 6, 3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -4; sun.shadow.camera.right = 4;
    sun.shadow.camera.top = 4; sun.shadow.camera.bottom = -4;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 20;
    sun.shadow.bias = -0.002;
    scene.add(sun);
    const rim = new THREE.DirectionalLight(0xcfe0ff, 0.5);
    rim.position.set(-3, 2, -4);
    scene.add(rim);

    /* --- 程序化贴图工具 --- */
    function makeCloudTexture() {
        const c = document.createElement('canvas'); c.width = 256; c.height = 128;
        const g = c.getContext('2d');
        const blob = (x, y, r, a) => {
            const gr = g.createRadialGradient(x, y, 0, x, y, r);
            gr.addColorStop(0, `rgba(255,255,255,${a})`);
            gr.addColorStop(0.6, `rgba(255,255,255,${a * 0.5})`);
            gr.addColorStop(1, 'rgba(255,255,255,0)');
            g.fillStyle = gr;
            g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
        };
        blob(90, 80, 55, 0.9); blob(140, 70, 62, 0.95); blob(185, 84, 46, 0.85);
        blob(60, 90, 38, 0.7); blob(215, 92, 30, 0.6);
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        return tex;
    }
    function makeBlobShadowTexture() {
        const c = document.createElement('canvas'); c.width = c.height = 128;
        const g = c.getContext('2d');
        const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
        gr.addColorStop(0, 'rgba(30,40,25,0.5)');
        gr.addColorStop(0.6, 'rgba(30,40,25,0.18)');
        gr.addColorStop(1, 'rgba(30,40,25,0)');
        g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
        return new THREE.CanvasTexture(c);
    }
    function makeDotTexture() {
        const c = document.createElement('canvas'); c.width = c.height = 64;
        const g = c.getContext('2d');
        const gr = g.createRadialGradient(32, 32, 0, 32, 32, 30);
        gr.addColorStop(0, 'rgba(255,235,205,1)');
        gr.addColorStop(0.5, 'rgba(230,195,155,0.6)');
        gr.addColorStop(1, 'rgba(230,195,155,0)');
        g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        return tex;
    }

    /* --- 草地（Poly Haven CC0 真实草坪 PBR，边缘径向渐隐入天空）--- */
    function makeRadialAlphaMap() {
        const c = document.createElement('canvas'); c.width = c.height = 512;
        const g = c.getContext('2d');
        const grad = g.createRadialGradient(256, 256, 512 * 0.28, 256, 256, 512 * 0.5);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(1, '#000000');
        g.fillStyle = grad; g.fillRect(0, 0, 512, 512);
        return new THREE.CanvasTexture(c);
    }
    const texLoader = new THREE.TextureLoader();
    function grassTex(url, srgb) {
        const t = texLoader.load(url);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(7, 7);
        t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        return t;
    }
    const ground = new THREE.Mesh(
        new THREE.CircleGeometry(13, 48),
        new THREE.MeshStandardMaterial({
            map: grassTex('./assets/env/grass-diff-1k.jpg', true),
            normalMap: grassTex('./assets/env/grass-nor-1k.jpg'),
            roughnessMap: grassTex('./assets/env/grass-rough-1k.jpg'),
            color: 0xadc791, // 染一层抹茶绿，中和原贴图的黄杂
            roughness: 1, metalness: 0,
            alphaMap: makeRadialAlphaMap(),
            transparent: true
        })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    /* --- 模型脚下的柔和接触影 --- */
    const blobShadow = new THREE.Mesh(
        new THREE.PlaneGeometry(1.7, 1.7),
        new THREE.MeshBasicMaterial({ map: makeBlobShadowTexture(), transparent: true, depthWrite: false })
    );
    blobShadow.rotation.x = -Math.PI / 2;
    blobShadow.position.y = 0.01;
    scene.add(blobShadow);

    /* --- 云朵（Sprite，缓慢漂移；保持 9 朵大半透明云）--- */
    const cloudTex = makeCloudTexture();
    const clouds = [];
    for (let i = 0; i < 9; i++) {
        const mat = new THREE.SpriteMaterial({
            map: cloudTex, transparent: true, depthWrite: false,
            opacity: 0.55 + Math.random() * 0.3, fog: true
        });
        const s = new THREE.Sprite(mat);
        const w = 4 + Math.random() * 4;
        s.scale.set(w, w * 0.5, 1);
        s.position.set(-18 + Math.random() * 36, 3.5 + Math.random() * 4.5, -12 + Math.random() * 8);
        s.userData.speed = (0.02 + Math.random() * 0.04) * (Math.random() > 0.3 ? 1 : -1);
        clouds.push(s);
        scene.add(s);
    }

    /* --- 漂浮的暖色种子微粒 --- */
    const P_COUNT = 60;
    const pGeo = new THREE.BufferGeometry();
    const pBase = new Float32Array(P_COUNT * 3);
    const pPhase = new Float32Array(P_COUNT);
    const pPos = new Float32Array(P_COUNT * 3);
    for (let i = 0; i < P_COUNT; i++) {
        pBase[i * 3] = -8 + Math.random() * 16;
        pBase[i * 3 + 1] = 0.3 + Math.random() * 3.8;
        pBase[i * 3 + 2] = -4 + Math.random() * 8;
        pPhase[i] = Math.random() * Math.PI * 2;
    }
    pPos.set(pBase);
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const particles = new THREE.Points(pGeo, new THREE.PointsMaterial({
        size: 0.07, map: makeDotTexture(), transparent: true, opacity: 0.75,
        depthWrite: false, sizeAttenuation: true, color: 0xd8b88f
    }));
    scene.add(particles);

    /* --- 飞舞的花瓣：程序化几何花瓣（无贴图），InstancedMesh 飘落 + 摇摆 + 立体翻转 --- */
    function makePetalGeometry() {
        // 贝塞尔勾出花瓣轮廓：圆底、顶部双瓣带凹口（樱花/梅花花瓣的经典形）
        const shape = new THREE.Shape();
        shape.moveTo(0, -0.5);
        shape.bezierCurveTo(0.45, -0.35, 0.52, 0.08, 0.28, 0.40);
        shape.bezierCurveTo(0.20, 0.50, 0.07, 0.50, 0, 0.36);   // 右瓣 → 顶部凹口
        shape.bezierCurveTo(-0.07, 0.50, -0.20, 0.50, -0.28, 0.40);
        shape.bezierCurveTo(-0.52, 0.08, -0.45, -0.35, 0, -0.5);
        const geo = new THREE.ShapeGeometry(shape, 8);
        // 顶点弯曲出弧度（横向杯状 + 沿长轴微卷），让它是真 3D 而不是平片
        const pos = geo.attributes.position;
        const colors = new Float32Array(pos.count * 3);
        const cBase = new THREE.Color(0xf7e0d5); // 根部奶油桃粉
        const cEdge = new THREE.Color(0xd98d73); // 边缘陶土粉（呼应 --accent-terracotta）
        const tmpC = new THREE.Color();
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i), y = pos.getY(i);
            pos.setZ(i, x * x * 0.35 + (y + 0.5) * 0.08);
            tmpC.copy(cBase).lerp(cEdge, Math.min(1, (y + 0.5) * 0.85 + Math.abs(x) * 0.4));
            colors[i * 3] = tmpC.r; colors[i * 3 + 1] = tmpC.g; colors[i * 3 + 2] = tmpC.b;
        }
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geo.computeVertexNormals();
        return geo;
    }

    const PETAL_COUNT = 130;
    const petalMesh = new THREE.InstancedMesh(
        makePetalGeometry(),
        new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85, metalness: 0 }),
        PETAL_COUNT
    );
    petalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    petalMesh.frustumCulled = false; // 花瓣分布全场，避免整体被视锥剔除
    const petalSeeds = [];
    const petalTint = new THREE.Color();
    for (let i = 0; i < PETAL_COUNT; i++) {
        petalSeeds.push({
            bx: -9 + Math.random() * 18,
            by: Math.random() * 5.2,
            bz: -4 + Math.random() * 10,
            fall: 0.14 + Math.random() * 0.22,       // 下落速度
            swayAmp: 0.3 + Math.random() * 0.6,      // 左右摇摆幅度
            swayFreq: 0.3 + Math.random() * 0.6,
            phase: Math.random() * Math.PI * 2,
            rsx: (Math.random() - 0.5) * 3.2,        // 翻滚角速度（花瓣比整朵花翻得快）
            rsy: (Math.random() - 0.5) * 2.6,
            rsz: (Math.random() - 0.5) * 2.0,
            scale: 0.05 + Math.random() * 0.075
        });
        // 每片花瓣一点微妙的明暗差异
        petalMesh.setColorAt(i, petalTint.setHSL(0.06, 0.35, 0.82 + Math.random() * 0.16));
    }
    scene.add(petalMesh);

    const flowerDummy = new THREE.Object3D();
    const FLOOR_Y = 0.05, CEIL_Y = 5.2, SPAN_Y = CEIL_Y - FLOOR_Y;
    function updateFlowers(t) {
        for (let i = 0; i < petalSeeds.length; i++) {
            const s = petalSeeds[i];
            // 从天上飘落，接近地面后回到顶部循环
            const drop = (((s.by + t * s.fall) % SPAN_Y) + SPAN_Y) % SPAN_Y;
            flowerDummy.position.set(
                s.bx + Math.sin(t * s.swayFreq + s.phase) * s.swayAmp,
                CEIL_Y - drop,
                s.bz + Math.cos(t * s.swayFreq * 0.8 + s.phase) * s.swayAmp * 0.6
            );
            flowerDummy.rotation.set(t * s.rsx + s.phase, t * s.rsy + s.phase * 0.3, t * s.rsz);
            flowerDummy.scale.setScalar(s.scale);
            flowerDummy.updateMatrix();
            petalMesh.setMatrixAt(i, flowerDummy.matrix);
        }
        petalMesh.instanceMatrix.needsUpdate = true;
    }

    /* --- 模型加载（自动归一化身高、居中、落地）--- */
    const modelRoot = new THREE.Group();
    scene.add(modelRoot);

    function normalizeModel(obj) {
        const box = new THREE.Box3().setFromObject(obj);
        const size = box.getSize(new THREE.Vector3());
        const scale = TARGET_H / (size.y || 1);
        obj.scale.setScalar(scale);
        box.setFromObject(obj);
        const center = box.getCenter(new THREE.Vector3());
        obj.position.x -= center.x;
        obj.position.z -= center.z;
        obj.position.y -= box.min.y; // 脚踩草地
        // 接触影按模型横向尺寸缩放
        const foot = Math.max(size.x, size.z) * scale;
        blobShadow.scale.setScalar(Math.max(1, foot * 1.6));
    }

    function createFallbackBean() {
        // GLB 缺失时的备用小豆：奶油色豆子 + 眼睛 + 陶土腮红
        const g = new THREE.Group();
        const body = new THREE.Mesh(
            new THREE.SphereGeometry(0.7, 48, 32),
            new THREE.MeshStandardMaterial({ color: 0xf3e4cf, roughness: 0.55 })
        );
        body.scale.set(1, 1.2, 0.92);
        body.position.y = 0.85;
        body.castShadow = true;
        const eyeMat = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.4 });
        const e1 = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 16), eyeMat);
        e1.position.set(-0.22, 0.98, 0.58);
        const e2 = e1.clone(); e2.position.x = 0.22;
        const blushMat = new THREE.MeshStandardMaterial({ color: 0xc0785a, roughness: 0.8 });
        const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 16), blushMat);
        b1.scale.set(1, 0.6, 0.4); b1.position.set(-0.36, 0.86, 0.55);
        const b2 = b1.clone(); b2.position.x = 0.36;
        g.add(body, e1, e2, b1, b2);
        return g;
    }

    let fallbackPlane = null; // 兜底贴片（GLB 加载失败时启用），每帧绕 y 轴朝向相机
    function createFallbackImage() {
        // 首选兜底：小豆-cutout.png 抠图贴片（始终面向镜头，环绕机位不穿帮）
        new THREE.TextureLoader().load(
            './assets/model/小豆-cutout.png',
            (tex) => {
                tex.colorSpace = THREE.SRGBColorSpace;
                tex.anisotropy = 4;
                const aspect = tex.image.width / tex.image.height;
                fallbackPlane = new THREE.Mesh(
                    new THREE.PlaneGeometry(aspect, 1), // 高 1，交给 normalizeModel 归一化
                    new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.08, side: THREE.DoubleSide, fog: true })
                );
                const g = new THREE.Group();
                g.add(fallbackPlane);
                normalizeModel(g);
                modelRoot.add(g);
                loadingEl.classList.add('off');
            },
            undefined,
            () => {
                // 抠图也加载失败，才退回奶油色几何豆子
                const bean = createFallbackBean();
                normalizeModel(bean);
                modelRoot.add(bean);
                loadingEl.classList.add('off');
            }
        );
    }

    const draco = new DRACOLoader().setDecoderPath('./vendor/three/examples/jsm/libs/draco/gltf/');
    const loader = new GLTFLoader().setDRACOLoader(draco);
    loader.load(
        MODEL_URL,
        (gltf) => {
            const m = gltf.scene;
            m.traverse(o => {
                if (o.isMesh) {
                    o.castShadow = true;
                    const mat = o.material;
                    if (mat) {
                        // 反照率优先：去金属、拉高粗糙、压低环境反射，让色材更柔和哑光
                        if (mat.metalness !== undefined) mat.metalness = 0;
                        if (mat.roughness !== undefined) mat.roughness = Math.max(mat.roughness, 0.85);
                        if ('envMapIntensity' in mat) mat.envMapIntensity = 0.35;
                    }
                }
            });
            normalizeModel(m);
            modelRoot.add(m);
            loadingEl.classList.add('off');
        },
        undefined,
        (err) => {
            console.warn('⚠️ 小豆.glb 加载失败，使用抠图贴片兜底。', err);
            createFallbackImage();
        }
    );

    /* --- 鼠标视差（仅桌面指针；触摸滑动让位给滚动）--- */
    let mx = 0, my = 0, tmx = 0, tmy = 0;
    window.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch') return;
        tmx = (e.clientX / window.innerWidth) * 2 - 1;
        tmy = -(e.clientY / window.innerHeight) * 2 + 1;
    }, { passive: true });

    /* --- 滚动进度（相对剧场区块）--- */
    let targetP = 0, currentP = 0;
    function calcTarget() {
        const rect = section.getBoundingClientRect();
        const total = rect.height - window.innerHeight;
        targetP = total > 0 ? Math.min(1, Math.max(0, -rect.top / total)) : 0;
    }
    window.addEventListener('scroll', calcTarget, { passive: true });

    /* --- 尺寸自适应（竖屏拉远镜头、增大视场）--- */
    function resize() {
        const w = wrap.clientWidth, h = wrap.clientHeight;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.fov = camera.aspect < 0.75 ? 52 : 42;
        camera.updateProjectionMatrix();
    }
    window.addEventListener('resize', () => { resize(); calcTarget(); });
    resize();
    calcTarget();

    /* --- 卡片 / 进度 UI --- */
    const heroEl = document.getElementById('xdHero');
    function updateUI(p) {
        const narrow = narrowMQ.matches;
        // 首屏大标题：一开始滚动就上浮淡出
        let hv = 1 - Math.min(1, p / 0.08);
        hv = hv * hv * (3 - 2 * hv);
        heroEl.style.opacity = hv.toFixed(3);
        const hy = ((1 - hv) * -42).toFixed(1);
        heroEl.style.transform = narrow
            ? `translateX(-50%) translateY(${hy}px)`
            : `translateY(calc(-50% + ${hy}px))`;
        for (let i = 0; i < N; i++) {
            const c = i / (N - 1);
            let v = 1 - Math.abs(p - c) / 0.15;
            v = Math.min(1, Math.max(0, v));
            v = v * v * (3 - 2 * v); // smoothstep 淡入淡出
            const el = cards[i];
            el.style.opacity = v.toFixed(3);
            const dy = ((1 - v) * 26).toFixed(1);
            el.style.transform = narrow
                ? `translateX(-50%) translateY(${dy}px)`
                : `translateY(calc(-50% + ${dy}px))`;
        }
        const idx = Math.round(p * (N - 1));
        chapterEl.textContent = String(idx + 1).padStart(2, '0') + ' / ' + String(N).padStart(2, '0');
        dots.forEach((d, i) => d.classList.toggle('on', i === idx));
        hintEl.classList.toggle('off', p > 0.02);
    }

    /* --- 动画循环（剧场离屏时暂停渲染）--- */
    const clock = new THREE.Clock();
    const tmpPos = new THREE.Vector3();
    const tmpTgt = new THREE.Vector3();
    let rafId = 0, running = false;

    function animate() {
        const t = clock.getElapsedTime();
        currentP = REDUCED ? targetP : currentP + (targetP - currentP) * 0.06;
        mx += (tmx - mx) * 0.05;
        my += (tmy - my) * 0.05;
        const par = REDUCED ? 0 : 1;

        // 轨道取样 + 竖屏距离系数
        const k = camera.aspect < 0.75 ? 1.45 : (camera.aspect < 1.05 ? 1.18 : 1);
        posCurve.getPoint(currentP, tmpPos);
        tmpPos.x *= k; tmpPos.z *= k;
        camera.position.set(
            tmpPos.x + mx * 0.14 * par,
            Math.max(0.25, tmpPos.y + my * 0.08 * par),
            tmpPos.z
        );
        tgtCurve.getPoint(currentP, tmpTgt);
        tmpTgt.x += mx * 0.06 * par;
        tmpTgt.y += my * 0.04 * par;
        camera.lookAt(tmpTgt);

        // 兜底贴片始终面向相机（抵消 modelRoot 自转）
        if (fallbackPlane) {
            fallbackPlane.getWorldPosition(tmpPos);
            fallbackPlane.rotation.y =
                Math.atan2(camera.position.x - tmpPos.x, camera.position.z - tmpPos.z) - modelRoot.rotation.y;
        }

        if (!REDUCED) {
            // 待机：轻微摇晃 + 跟随鼠标的转身 + 呼吸浮沉
            modelRoot.rotation.y = Math.sin(t * 0.35) * 0.08 + mx * 0.22;
            modelRoot.rotation.x = -my * 0.04;
            modelRoot.position.y = Math.sin(t * 1.1) * 0.02;
            // 云漂移
            for (const c of clouds) {
                c.position.x += c.userData.speed * 0.016;
                if (c.position.x > 20) c.position.x = -20;
                if (c.position.x < -20) c.position.x = 20;
            }
            // 种子漂浮
            const arr = pGeo.attributes.position.array;
            for (let i = 0; i < P_COUNT; i++) {
                arr[i * 3] = pBase[i * 3] + Math.sin(t * 0.25 + pPhase[i]) * 0.5;
                arr[i * 3 + 1] = pBase[i * 3 + 1] + Math.sin(t * 0.4 + pPhase[i] * 1.7) * 0.3;
                arr[i * 3 + 2] = pBase[i * 3 + 2] + Math.cos(t * 0.2 + pPhase[i]) * 0.4;
            }
            pGeo.attributes.position.needsUpdate = true;
        }

        updateFlowers(REDUCED ? 0 : t); // reduced-motion 下静置一帧，仍有花朵点缀
        updateUI(currentP);
        renderer.render(scene, camera);
        rafId = requestAnimationFrame(animate);
    }
    function start() { if (!running) { running = true; rafId = requestAnimationFrame(animate); } }
    function stop() { if (running) { running = false; cancelAnimationFrame(rafId); } }

    const io = new IntersectionObserver(([entry]) => {
        entry.isIntersecting ? start() : stop();
    }, { rootMargin: '20% 0px' });
    io.observe(section);
})();
