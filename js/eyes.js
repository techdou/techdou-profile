import * as THREE from 'three';

// 小豆的眼神与眨眼。
//
// 模型里的眼睛是独立网格 "XiaodouEyes"，它的底色贴图是一张竖向图集：
// 15 个槽位 = 5 个注视方向（C 正前 / L 左 / R 右 / U 上 / D 下）× 睁 / 半闭 / 闭。
// 眼睛网格的 UV 已经落在最上方槽位（C_open）内，所以切换表情只需把贴图沿 v 方向平移到对应槽位，
// 不换贴图对象、不重建材质。注视方向取"相机相对角色的方位"——小豆始终看着访客；
// 眨眼用固定的伪随机序列排节奏，每次打开页面都一致。

const SLOTS = [
    'C_open', 'C_half', 'C_shut',
    'L_open', 'L_half', 'L_shut',
    'R_open', 'R_half', 'R_shut',
    'U_open', 'U_half', 'U_shut',
    'D_open', 'D_half', 'D_shut',
];
const N = SLOTS.length;
const YAW_ON = 0.30;      // 水平偏角超过约 17° 才看向左/右
const PITCH_ON = 0.36;    // 俯仰超过约 21° 才看向下，超过约 28°（再加阈值差）才看向上
const UP_ON = 0.50;
const HYST = 0.07;        // 滞回：进入一个方向比停留在该方向多要求一点角度，避免临界处来回跳
const BLINK = [0.045, 0.075, 0.045];   // 半闭 → 闭合 → 半闭 各阶段时长（秒）
const HEAD_Y = 1.46;      // 归一化后眼睛的高度（模型身高 1.7）

export function createEyeDirector(model, camera, root, reduced) {
    let eyeTex = null;
    model.traverse((o) => {
        if (o.isMesh && o.name === 'XiaodouEyes' && o.material && o.material.map) eyeTex = o.material.map;
    });
    if (!eyeTex) return null;   // 模型没有眼睛部件（例如换回了旧模型）时不做任何事
    eyeTex.anisotropy = 8;
    eyeTex.offset.set(0, 0);

    let gaze = 'C';
    let phase = -1, phaseT = 0, nextBlink = 1.4, doubleBlink = false;
    let rng = 0x9e3779b9 >>> 0;   // xorshift：确定性伪随机
    const rand = () => {
        rng ^= rng << 13; rng >>>= 0;
        rng ^= rng >>> 17;
        rng ^= rng << 5; rng >>>= 0;
        return rng / 4294967296;
    };
    const v = new THREE.Vector3();

    function pickGaze() {
        root.updateWorldMatrix(true, false);
        v.copy(camera.position);
        root.worldToLocal(v);                 // 相机在角色坐标系里的位置（已含跟随鼠标的转身）
        v.y -= HEAD_Y;
        const yaw = Math.atan2(v.x, v.z);     // +x 是角色的左侧
        const pitch = Math.atan2(v.y, Math.hypot(v.x, v.z));
        const yawTag = yaw > 0 ? 'L' : 'R';
        const pitchTag = pitch > 0 ? 'U' : 'D';
        const yawTh = YAW_ON + (gaze === yawTag ? 0 : HYST);
        const pitchTh = pitchTag === 'U' ? UP_ON : PITCH_ON;
        const pitchOn = Math.abs(pitch) > pitchTh + (gaze === pitchTag ? 0 : HYST);
        const yawOn = Math.abs(yaw) > yawTh;
        // 两个方向都超阈值时取更主导的那个
        gaze = yawOn && (!pitchOn || Math.abs(yaw) / yawTh >= Math.abs(pitch) / pitchTh) ? yawTag : (pitchOn ? pitchTag : 'C');
    }

    function update(t, dt) {
        if (reduced) return;
        pickGaze();
        let closure = 'open';
        if (phase >= 0) {
            phaseT += dt;
            while (phase >= 0 && phaseT >= BLINK[phase]) {
                phaseT -= BLINK[phase];
                phase += 1;
                if (phase > 2) phase = -1;
            }
            if (phase >= 0) closure = phase === 1 ? 'shut' : 'half';
        } else if (t >= nextBlink) {
            phase = 0;
            phaseT = 0;
            // 偶尔连眨两下；其余时候 2.6~6 秒后再眨（约每分钟 14 次，接近真人）
            if (!doubleBlink && rand() < 0.16) {
                doubleBlink = true;
                nextBlink = t + 0.24;
            } else {
                doubleBlink = false;
                nextBlink = t + 2.6 + rand() * 3.4;
            }
        }
        eyeTex.offset.y = SLOTS.indexOf(gaze + '_' + closure) / N;
    }

    return { update };
}
