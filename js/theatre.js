import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { createDanmaku } from './danmaku.js';
import { createEyeDirector } from './eyes.js';

(function () {
    const MODEL_URL = './assets/model/小豆.glb?v=3'; // 带版本号：CDN 未回源时老访客会一直拿到旧模型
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

    /* --- 小豆身后的弹幕：衬线短句立在小豆背后的天空带，随镜头轨道产生分层视差 --- */
    const danmaku = createDanmaku(scene, camera);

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

    /* 模型静止姿势的包围盒。蒙皮网格不能直接用 Box3.setFromObject：加载回调里骨骼的世界矩阵还没算过，
       它会按"当前姿势"逐顶点求值，量出一个错误的高度。这里只取几何自身包围盒 × 世界矩阵 */
    function restBounds(obj) {
        obj.updateMatrixWorld(true);
        const box = new THREE.Box3();
        const part = new THREE.Box3();
        obj.traverse(o => {
            if (o.isMesh && o.geometry) {
                if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
                box.union(part.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld));
            }
        });
        return box;
    }

    function normalizeModel(obj) {
        let box = restBounds(obj);
        const size = box.getSize(new THREE.Vector3());
        const scale = TARGET_H / (size.y || 1);
        obj.scale.setScalar(scale);
        box = restBounds(obj);
        const center = box.getCenter(new THREE.Vector3());
        obj.position.x -= center.x;
        obj.position.z -= center.z;
        obj.position.y -= box.min.y; // 脚踩草地
        // 接触影按模型横向尺寸缩放
        const foot = Math.max(size.x, size.z) * scale;
        blobShadow.scale.setScalar(Math.max(1, foot * 1.6));
    }

    /* --- 兜底小豆：模型和抠图都加载失败时，用基础几何体现场拼一只 Q 版小豆 ---
       配色沿用角色设定（开衫抹茶橄榄、衬衫暖白、裤子小麦米、头发墨褐），保留「比 V + 叉腰」的招牌姿势；
       自带三个小动作：眨眼、比 V 的小手轻挥、呆毛晃动 */
    let fallbackTick = null; // 兜底小豆的逐帧小动作，由动画循环调用

    function createFallbackBean() {
        const C = {
            skin: 0xfbd7b8, hair: 0x211a16, eye: 0x2a1c17, blush: 0xf2a892,
            cardigan: 0x99906f, shirt: 0xf8f3ee, pearl: 0xd8d0c3, wheat: 0xdfc3a7, cuff: 0xead8bf, pocket: 0x857c5c,
            shoe: 0xa98d70, sole: 0xf4ede3, mouth: 0xa2554a, tongue: 0xef8f8a, button: 0x4a3a2c,
        };
        const mats = {};
        // 按颜色缓存哑光材质（与正式模型一致：去金属、压低环境反射）；both = 双面，薄片类部件用
        const mat = (color, both) => {
            const key = color + (both ? 'b' : '');
            return mats[key] || (mats[key] = new THREE.MeshStandardMaterial({
                color, roughness: 0.85, metalness: 0, envMapIntensity: 0.35,
                side: both ? THREE.DoubleSide : THREE.FrontSide
            }));
        };
        const spark = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }); // 眼睛高光不吃光照
        const unitSphere = new THREE.SphereGeometry(1, 40, 28);
        const UP = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
        const g = new THREE.Group();

        // 放一个压扁/拉长的球：p 位置，s 三个轴的半径
        const blob = (color, p, s, parent = g, material = mat(color)) => {
            const m = new THREE.Mesh(unitSphere, material);
            m.position.set(...p); m.scale.set(...s);
            m.castShadow = true;
            parent.add(m);
            return m;
        };
        // 在 a、b 两点之间拉一根胶囊（四肢、手指）
        const limb = (color, a, b, r, parent = g) => {
            const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
            const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, A.distanceTo(B), 6, 14), mat(color));
            m.position.copy(A).add(B).multiplyScalar(0.5);
            m.quaternion.setFromUnitVectors(UP, dir.copy(B).sub(A).normalize());
            m.castShadow = true;
            parent.add(m);
            return m;
        };

        /* 头：脸 + 后仰的半球发帽（前缘高、后缘低）+ 后脑勺 + 几团蓬松的刘海 */
        blob(C.skin, [0, 1.52, 0], [0.5, 0.47, 0.47]);
        [-1, 1].forEach(s => blob(C.skin, [0.49 * s, 1.5, 0.02], [0.05, 0.08, 0.04])); // 耳朵
        const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, 1.75), mat(C.hair, true));
        cap.scale.set(0.53, 0.5, 0.525); cap.position.set(0, 1.545, -0.01); cap.rotation.x = -0.45;
        cap.castShadow = true;
        g.add(cap);
        blob(C.hair, [0, 1.5, -0.22], [0.47, 0.42, 0.3]);
        [-1, 1].forEach(s => {
            blob(C.hair, [0.1 * s, 1.735, 0.4], [0.115, 0.095, 0.1]);
            blob(C.hair, [0.29 * s, 1.685, 0.355], [0.105, 0.09, 0.09]);
            blob(C.hair, [0.47 * s, 1.52, 0.1], [0.07, 0.13, 0.09]);   // 鬓角
            blob(C.hair, [0.3 * s, 1.42, -0.3], [0.16, 0.18, 0.16]);   // 后脑的发量
        });
        const ahoge = new THREE.Group();                                // 呆毛（以发根为轴摆动）
        ahoge.position.set(0.03, 2.03, 0.02);
        g.add(ahoge);
        limb(C.hair, [0, 0, 0], [0.07, 0.105, 0.04], 0.022, ahoge);

        /* 脸：大眼睛带双层高光、眉毛、开口笑、腮红 */
        const eyes = [-1, 1].map(s => {
            const e = new THREE.Group();                               // 眨眼时整组纵向压扁
            e.position.set(0.17 * s, 1.5, 0.43);
            g.add(e);
            blob(C.eye, [0, 0, 0], [0.082, 0.1, 0.05], e);
            blob(0, [0.028 * s, 0.036, 0.056], [0.026, 0.026, 0.02], e, spark);
            blob(0, [-0.02 * s, -0.03, 0.048], [0.011, 0.011, 0.008], e, spark);
            const brow = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.012, 8, 16, Math.PI * 0.75), mat(C.hair));
            brow.position.set(0.17 * s, 1.625, 0.44); brow.rotation.set(-0.3, 0.35 * s, Math.PI * 0.125);
            g.add(brow);
            return e;
        });
        const mouth = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat(C.mouth, true));
        mouth.scale.set(0.075, 0.055, 0.04); mouth.position.set(0, 1.375, 0.435);
        g.add(mouth);
        blob(C.tongue, [0, 1.352, 0.448], [0.04, 0.018, 0.03]);
        [-1, 1].forEach(s => blob(C.blush, [0.285 * s, 1.42, 0.37], [0.062, 0.036, 0.007])); // 腮红贴面

        /* 身体：开衫 + 领口里露出的衬衫 + 口袋扣子 + 裤子 + 豆豆鞋 */
        blob(C.skin, [0, 1.05, 0], [0.12, 0.1, 0.12]);                       // 脖子
        const torso = [0, 0.76, 0], torsoR = [0.34, 0.375, 0.25];             // 躯干椭球的中心与半径
        blob(C.cardigan, torso, torsoR);
        // 让一个薄片贴着躯干表面：法线取椭球在该点的梯度
        const hug = m => m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1),
            dir.set((m.position.x - torso[0]) / torsoR[0] ** 2, (m.position.y - torso[1]) / torsoR[1] ** 2,
                (m.position.z - torso[2]) / torsoR[2] ** 2).normalize());
        const shirt = blob(C.shirt, [0, 0.96, 0.185], [0.13, 0.125, 0.06]); // 领口里露出的衬衫：随胸前弧度略后仰
        shirt.rotation.x = -0.25;
        [0.94, 0.89].forEach(y => blob(C.pearl, [0, y, 0.248], [0.013, 0.013, 0.013])); // 衬衫扣
        [-1, 1].forEach(s => {                                               // 衬衫翻领：尖角朝下、向两侧张开
            const collar = new THREE.Mesh(new THREE.CircleGeometry(0.075, 3), mat(C.shirt, true));
            collar.position.set(0.09 * s, 1.065, 0.19);
            collar.rotation.set(-0.45, 0.5 * s, -Math.PI / 2 + 0.6 * s);
            g.add(collar);
        });
        [0.92, 0.78, 0.64, 0.5].forEach((y, i) =>                             // 开衫扣子：排在门襟左侧
            blob(C.button, [-0.15, y, [0.204, 0.23, 0.216, 0.148][i]], [0.022, 0.022, 0.022]));
        [-1, 1].forEach(s => {                                               // 开衫口袋
            const pocket = blob(C.pocket, [0.21 * s, 0.66, 0.182], [0.075, 0.048, 0.012]);
            hug(pocket);
        });
        blob(C.wheat, [0, 0.4, 0], [0.22, 0.1, 0.17]);                     // 裤腰，大半藏在开衫下摆里
        [-1, 1].forEach(s => {
            limb(C.wheat, [0.115 * s, 0.4, 0], [0.115 * s, 0.12, 0.01], 0.1);    // 腿
            blob(C.cuff, [0.125 * s, 0.13, 0.01], [0.106, 0.045, 0.106]);        // 裤脚翻边
            blob(C.shoe, [0.125 * s, 0.085, 0.06], [0.116, 0.075, 0.2]);         // 豆豆鞋
            blob(C.sole, [0.125 * s, 0.028, 0.06], [0.122, 0.028, 0.205]);       // 鞋底
        });

        /* 手臂：右叉腰（肘往外撑出三角空隙）、左比 V（前臂整组以肘为轴轻挥） */
        limb(C.cardigan, [0.29, 1.03, 0.01], [0.5, 0.82, 0.02], 0.075);
        limb(C.cardigan, [0.5, 0.82, 0.02], [0.33, 0.65, 0.08], 0.068);
        blob(C.cuff, [0.37, 0.69, 0.065], [0.078, 0.05, 0.078]);
        blob(C.skin, [0.3, 0.62, 0.1], [0.075, 0.085, 0.06]);
        limb(C.cardigan, [-0.27, 1.04, 0.01], [-0.56, 1.02, 0.2], 0.075);
        const wrist = new THREE.Group();
        wrist.position.set(-0.56, 1.02, 0.2);
        g.add(wrist);
        limb(C.cardigan, [0, 0, 0], [0.02, 0.22, 0.13], 0.068, wrist);
        blob(C.cuff, [0.016, 0.2, 0.12], [0.078, 0.05, 0.078], wrist);
        blob(C.skin, [0.02, 0.3, 0.165], [0.09, 0.095, 0.075], wrist);           // 手掌
        blob(C.skin, [0.03, 0.245, 0.22], [0.07, 0.045, 0.038], wrist);         // 握起的指节
        limb(C.skin, [-0.04, 0.35, 0.17], [-0.085, 0.52, 0.19], 0.027, wrist);  // 食指
        limb(C.skin, [0.07, 0.35, 0.17], [0.13, 0.505, 0.19], 0.027, wrist);    // 中指

        let nextBlink = 2.2 + Math.random() * 2, blinkAt = -9;
        fallbackTick = t => {
            if (t >= nextBlink) { blinkAt = t; nextBlink = t + 2.2 + Math.random() * 3.2; }
            const u = t - blinkAt;
            const open = u < 0.2 ? Math.abs(u - 0.1) / 0.1 : 1;    // 0.2s 内闭上再睁开
            eyes.forEach(e => { e.scale.y = 0.06 + 0.94 * open; });
            wrist.rotation.z = -0.08 + Math.sin(t * 3) * 0.13;      // 比 V 的小手轻轻挥
            ahoge.rotation.z = 0.18 + Math.sin(t * 2.2) * 0.14;     // 呆毛跟着晃
        };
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
                // 抠图也加载失败，才退回几何体拼的 Q 版小豆
                const bean = createFallbackBean();
                normalizeModel(bean);
                modelRoot.add(bean);
                loadingEl.classList.add('off');
            }
        );
    }

    /* --- 骨骼动画：模型自带一段 9.6s 无缝循环的待机动作（呼吸、环视、比 V 的手轻摆）--- */
    let mixer = null;
    let eyeDirector = null; // 眼神跟随相机 + 眨眼（见 eyes.js；模型没有眼睛部件时为 null）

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
            // 减少动态偏好下不播放骨骼动画，小豆保持静止
            if (!REDUCED && gltf.animations.length) {
                mixer = new THREE.AnimationMixer(m);
                mixer.clipAction(gltf.animations[0]).play();
            }
            eyeDirector = createEyeDirector(m, camera, modelRoot, REDUCED);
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
        // dt 钳到 50ms：剧场离屏时 rAF 暂停，重新进场不该一次性跳掉一大段动作
        const dt = Math.min(clock.getDelta(), 0.05);
        const t = clock.elapsedTime;
        if (mixer) mixer.update(dt);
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
        if (eyeDirector) eyeDirector.update(t, dt); // 放在相机定位之后：眼神按本帧的相机方位取（首帧相机还没到位时会先"向下看"一帧）

        // 兜底贴片始终面向相机（抵消 modelRoot 自转）
        if (fallbackPlane) {
            fallbackPlane.getWorldPosition(tmpPos);
            fallbackPlane.rotation.y =
                Math.atan2(camera.position.x - tmpPos.x, camera.position.z - tmpPos.z) - modelRoot.rotation.y;
        }
        // 兜底小豆的小动作：眨眼、挥手、呆毛
        if (fallbackTick) fallbackTick(REDUCED ? 0 : t);

        if (!REDUCED) {
            // 待机：有骨骼动画时，呼吸与重心交给动作片段，这里只留跟随鼠标的转身；
            // 没有（静态模型）才退回整模型当刚体的摇晃 + 呼吸浮沉
            const rigid = mixer ? 0 : 1;
            modelRoot.rotation.y = Math.sin(t * 0.35) * 0.08 * rigid + mx * 0.22;
            modelRoot.rotation.x = -my * 0.04;
            modelRoot.position.y = Math.sin(t * 1.1) * 0.02 * rigid;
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
        danmaku.update(REDUCED ? 0 : dt, REDUCED ? 0 : t, currentP);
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
