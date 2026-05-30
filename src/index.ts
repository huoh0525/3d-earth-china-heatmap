import * as THREE from "three";
import { CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { controlConfig } from "./config/index";

import { initRender } from "./render";
import { initRender2D } from "./renderer2d";
import { initScene } from "./scene";
import { initCamera } from "./camera";
import { initLight } from "./light";
import { starBackground } from "./starBg";
import { earth3dObj } from "./earth/index";
import type { ProvinceInfo } from "./earth/provinceOverlay";
import type { EarthConfigProps } from "./types/index";
import { GlobalConfig } from "./config";

const TWEEN = require("@tweenjs/tween.js");

class Earth {
  width: number;
  height: number;
  parentDom: HTMLElement;
  renderer: THREE.WebGLRenderer;
  renderer2d: CSS2DRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  orbitControl: OrbitControls;
  earth3dObj: THREE.Object3D;
  earthConfig: EarthConfigProps;
  provinces: ProvinceInfo[] = [];
  selected: ProvinceInfo | null = null;
  hovered: ProvinceInfo | null = null;
  _wasAutoRotating = false;
  raycaster = new THREE.Raycaster();
  mouse = new THREE.Vector2();

  constructor(
    containerId: string,
    _cityList?: any,
    _flyLineData?: any,
    config: EarthConfigProps = {
      earthRadius: GlobalConfig.earthRadius,
      autoRotate: true, zoomChina: false, starBackground: false,
      orbitControlConfig: { enableZoom: false, enableRotate: false },
    }
  ) {
    this.parentDom = document.getElementById(containerId);
    this.width = this.parentDom.offsetWidth;
    this.height = this.parentDom.offsetHeight;
    GlobalConfig.earthRadius = config.earthRadius ?? GlobalConfig.earthRadius;
    this.earthConfig = config;
    this.init();
  }

  load = () => {
    this.animate();
    if (this.earthConfig.starBackground) this.scene.add(starBackground());
    let { object3D, provinces } = earth3dObj();
    this.earth3dObj = object3D;
    this.provinces = provinces || [];
    this.scene.add(this.earth3dObj);
    this._setupClick();
    if (this.earthConfig.autoRotate && this.earthConfig.zoomChina) this.autoRotateEarth();
  };

  _setupClick = () => {
    const dom = this.renderer2d.domElement;
    let pointerDownPos = { x: 0, y: 0 };

    dom.addEventListener("pointerdown", (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    });

    dom.addEventListener("pointerup", (e: PointerEvent) => {
      const dx = e.clientX - pointerDownPos.x;
      const dy = e.clientY - pointerDownPos.y;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) return; // 拖拽不触发

      const r = dom.getBoundingClientRect();
      this.mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      this.mouse.y = -((e.clientY - r.top) / r.height) * 2 + 1;
      this.raycaster.setFromCamera(this.mouse, this.camera);

      const hits = this.raycaster.intersectObjects(this.provinces.map(p => p.group), true);
      if (hits.length > 0) {
        let o: THREE.Object3D | null = hits[0].object;
        while (o) {
          const f = this.provinces.find(p => p.group === o);
          if (f) {
            if (this.selected === f) this._deselect();
            else { if (this.selected) this._deselect(); this._select(f); }
            return;
          }
          o = o.parent;
        }
      }
      if (this.selected) this._deselect();
    });

    dom.addEventListener("pointermove", (e: PointerEvent) => {
      const r = dom.getBoundingClientRect();
      this.mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      this.mouse.y = -((e.clientY - r.top) / r.height) * 2 + 1;
      this.raycaster.setFromCamera(this.mouse, this.camera);

      const hits = this.raycaster.intersectObjects(this.provinces.map(p => p.group), true);
      if (hits.length > 0) {
        let o: THREE.Object3D | null = hits[0].object;
        while (o) {
          const f = this.provinces.find(p => p.group === o);
          if (f && f !== this.selected) {
            if (this.hovered !== f) {
              if (this.hovered && this.hovered !== this.selected) this._restore(this.hovered);
              this.hovered = f;
              f.topMat.color.set(0x44ccff); f.topMat.opacity = 1;
              f.edgeMat.color.set(0x88ddff); f.edgeMat.opacity = 0.7;
            }
            dom.style.cursor = "pointer";
            return;
          }
          o = o.parent;
        }
      }
      dom.style.cursor = this.selected ? "pointer" : "default";
      if (this.hovered && this.hovered !== this.selected) { this._restore(this.hovered); this.hovered = null; }
    });
  };

  _select = (p: ProvinceInfo) => {
    this.selected = p;
    this.hovered = p;
    // 暂停自动旋转和手动旋转
    this._wasAutoRotating = this.earthConfig.autoRotate;
    this.earthConfig.autoRotate = false;
    this.orbitControl.enableRotate = false;
    // 凸起加大
    const floatDist = 0.8;
    const off = p.centerDir.clone().multiplyScalar(floatDist);
    new TWEEN.Tween({ x: 0, y: 0, z: 0 })
      .to({ x: off.x, y: off.y, z: off.z }, 350).easing(TWEEN.Easing.Quadratic.Out)
      .onUpdate((o: any) => p.group.position.set(o.x, o.y, o.z)).start();
    // 屏幕居中：orbit target 移到省份球面位置
    const worldPos = p.centerDir.clone().multiplyScalar(GlobalConfig.earthRadius);
    this.earth3dObj.localToWorld(worldPos);
    const ct = this.orbitControl.target.clone();
    new TWEEN.Tween({ x: ct.x, y: ct.y, z: ct.z })
      .to({ x: worldPos.x, y: worldPos.y, z: worldPos.z }, 500).easing(TWEEN.Easing.Quadratic.Out)
      .onUpdate((o: any) => this.orbitControl.target.set(o.x, o.y, o.z)).start();
    // 高亮
    p.topMat.color.set(0x44ccff); p.topMat.opacity = 1;
    p.edgeMat.color.set(0x88ddff); p.edgeMat.opacity = 0.9;
    this._showInfo(p);
  };

  _deselect = () => {
    if (!this.selected) return;
    const p = this.selected;
    this.selected = null; this.hovered = null;
    // 恢复旋转
    if (this._wasAutoRotating) this.earthConfig.autoRotate = true;
    this.orbitControl.enableRotate = this.earthConfig.orbitControlConfig.enableRotate;
    // 省份归位
    new TWEEN.Tween({ x: p.group.position.x, y: p.group.position.y, z: p.group.position.z })
      .to({ x: 0, y: 0, z: 0 }, 300).easing(TWEEN.Easing.Quadratic.Out)
      .onUpdate((o: any) => p.group.position.set(o.x, o.y, o.z)).start();
    // orbit 归位
    const ct = this.orbitControl.target.clone();
    new TWEEN.Tween({ x: ct.x, y: ct.y, z: ct.z })
      .to({ x: 0, y: 0, z: 0 }, 400).easing(TWEEN.Easing.Quadratic.Out)
      .onUpdate((o: any) => this.orbitControl.target.set(o.x, o.y, o.z)).start();
    this._restore(p);
    const panel = document.getElementById("province-info");
    if (panel) panel.style.opacity = "0";
  };

  _restore = (p: ProvinceInfo) => {
    p.topMat.color.copy(p.origColor); p.topMat.opacity = 0.9;
    p.edgeMat.color.set(0x88ccff); p.edgeMat.opacity = 0.35;
  };

  _showInfo = (p: ProvinceInfo) => {
    const panel = document.getElementById("province-info");
    if (!panel) return;
    const n = document.getElementById("pi-name");
    const t = document.getElementById("pi-temp");
    const h = document.getElementById("pi-height");
    if (n) n.textContent = p.name;
    if (t) t.textContent = String(p.temp);
    if (h) h.textContent = p.height.toFixed(2);
    panel.style.opacity = "1";
  };

  init() {
    this.renderer = initRender(this.width, this.height);
    this.renderer2d = initRender2D(this.width, this.height);
    this.parentDom.appendChild(this.renderer.domElement);
    this.parentDom.appendChild(this.renderer2d.domElement);
    this.scene = initScene();
    this.camera = initCamera(this.width, this.height);
    initLight(this.scene);

    const oc = new OrbitControls(this.camera, this.renderer2d.domElement);
    oc.minZoom = controlConfig.minZoom; oc.maxZoom = controlConfig.maxZoom;
    oc.minPolarAngle = controlConfig.minPolarAngle; oc.maxPolarAngle = controlConfig.maxPolarAngle;
    oc.enableRotate = this.earthConfig.orbitControlConfig.enableRotate;
    oc.enableZoom = this.earthConfig.orbitControlConfig.enableZoom;
    oc.update();
    this.orbitControl = oc;
  }

  autoRotateEarth() {
    const sY = (3.15 * Math.PI) / 2, sZ = -18, eY = 3.3 * Math.PI, eZ = 4;
    var that = this;
    var s1 = new TWEEN.Tween({ ry: sY, zm: sZ })
      .to({ ry: eY, zm: eZ }, 36000).easing(TWEEN.Easing.Quadratic.Out)
      .onUpdate(function (o: any) {
        if (that.earth3dObj) that.earth3dObj.rotation.set(0, o.ry, 0);
        (that.orbitControl as any).zoom0 = o.zm < 1 ? 1 : o.zm; that.orbitControl.reset();
      });
    var s2 = new TWEEN.Tween({ ry: eY, zm: eZ })
      .to({ ry: 3.15 * Math.PI * 2, zm: sZ }, 36000).easing(TWEEN.Easing.Quadratic.Out)
      .onUpdate(function (o: any) {
        if (that.earth3dObj) that.earth3dObj.rotation.set(0, o.ry, 0);
        (that.orbitControl as any).zoom0 = o.zm < 1 ? 1 : o.zm; that.orbitControl.reset();
      });
    s1.chain(s2); s2.chain(s1); s1.start();
  }

  animate = () => {
    requestAnimationFrame(this.animate);
    if (this.earth3dObj && this.earthConfig.autoRotate && !this.earthConfig.zoomChina) {
      this.earth3dObj.rotation.y += 0.01;
    }
    this.renderer.render(this.scene, this.camera);
    this.afterAnimate();
  };

  afterAnimate = () => { TWEEN.update(); };
}

export default Earth;
