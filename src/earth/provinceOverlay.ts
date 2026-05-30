/*
 * @Description: 省份3D挤出覆盖层 - 支持点击悬浮
 */

import {
  Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  BufferGeometry, Float32BufferAttribute,
  Shape, Path, Vector2, ShapeUtils, Vector3,
  LineBasicMaterial, Line,
  DoubleSide, Color,
} from "three";
import { lon2xyz } from "../tools/index";
import geoData from "../data/china_provinces.json";

const weatherData: Record<string, number> = {
  "北京市": 32, "天津市": 31, "上海市": 33, "重庆市": 35,
  "河北省": 30, "山西省": 28, "辽宁省": 26, "吉林省": 24,
  "黑龙江省": 22, "江苏省": 32, "浙江省": 33, "安徽省": 31,
  "福建省": 34, "江西省": 33, "山东省": 30, "河南省": 31,
  "湖北省": 32, "湖南省": 33, "广东省": 35, "海南省": 36,
  "四川省": 28, "贵州省": 27, "云南省": 25, "陕西省": 29,
  "甘肃省": 24, "青海省": 18, "台湾省": 34, "内蒙古自治区": 22,
  "广西壮族自治区": 33, "西藏自治区": 16, "宁夏回族自治区": 26,
  "新疆维吾尔自治区": 23, "香港特别行政区": 34, "澳门特别行政区": 34,
};

export interface ProvinceInfo {
  name: string; temp: number; height: number;
  group: Group; centerDir: Vector3;
  topMat: MeshBasicMaterial; edgeMat: LineBasicMaterial; origColor: Color;
}

function getProvinceHeight(temp: number): number {
  const tMin = 16, tMax = 36;
  return 0.15 + ((Math.max(tMin, Math.min(tMax, temp)) - tMin) / (tMax - tMin)) * 0.65;
}

function getHeatColor(temp: number): Color {
  const t = Math.max(-20, Math.min(40, temp));
  let r: number, g: number, b: number;
  if (t <= 0) { const f = (t + 20) / 20; r = 0.0 + f * 0.2; g = 0.2 + f * 0.5; b = 0.8 - f * 0.2; }
  else if (t <= 15) { const f = t / 15; r = 0.2 - f * 0.2; g = 0.7 + f * 0.2; b = 0.6 - f * 0.3; }
  else if (t <= 25) { const f = (t - 15) / 10; r = 0.0 + f * 0.8; g = 0.9 - f * 0.1; b = 0.3 - f * 0.3; }
  else if (t <= 35) { const f = (t - 25) / 10; r = 1.0; g = 0.8 - f * 0.6; b = 0.0; }
  else { const f = (t - 35) / 5; r = 1.0; g = 0.2 * (1 - f); b = 0.0; }
  return new Color(r, g, b);
}

function simplifyRing(ring: [number, number][], maxPoints: number = 150): [number, number][] {
  if (ring.length <= maxPoints) return ring;
  const step = ring.length / maxPoints;
  const result: [number, number][] = [];
  for (let i = 0; i < maxPoints; i++) result.push(ring[Math.floor(i * step)]);
  return result;
}

export function createProvinceOverlay(earthRadius: number): { group: Group; provinces: ProvinceInfo[] } {
  const rootGroup = new Group();
  const provinceList: ProvinceInfo[] = [];
  const gap = 0.02;
  const features = (geoData as any).features;

  for (const feature of features) {
    try {
      const name: string = feature.properties.name;
      const temp = weatherData[name] ?? 25;
      const height = getProvinceHeight(temp);
      const topColor = getHeatColor(temp);

      const cp: [number, number] = feature.properties.center || feature.properties.centroid;
      const cd = lon2xyz(1, cp[0], cp[1]);
      const centerDir = new Vector3(cd.x, cd.y, cd.z).normalize();

      const { type, coordinates } = feature.geometry;
      const polyList = type === "MultiPolygon" ? coordinates : [coordinates];

      const provinceGroup = new Group();
      let firstTopMat: MeshBasicMaterial | null = null;
      let firstEdgeMat: LineBasicMaterial | null = null;

      for (const polygon of polyList) {
        const outerRing: [number, number][] = polygon[0];
        if (outerRing.length < 4) continue;

        const simpleOuter = simplifyRing(outerRing);
        const shape = new Shape();
        shape.moveTo(simpleOuter[0][0], simpleOuter[0][1]);
        for (let i = 1; i < simpleOuter.length; i++) shape.lineTo(simpleOuter[i][0], simpleOuter[i][1]);
        shape.closePath();

        for (let h = 1; h < polygon.length; h++) {
          const hole = polygon[h];
          if (hole.length < 4) continue;
          const sh = simplifyRing(hole, 80);
          const hp = new Path();
          hp.moveTo(sh[0][0], sh[0][1]);
          for (let i = 1; i < sh.length; i++) hp.lineTo(sh[i][0], sh[i][1]);
          shape.holes.push(hp);
        }

        const contourPoints = shape.getPoints();
        const holes = shape.holes.map(h => h.getPoints());
        const allPts = [contourPoints, ...holes];
        const triangles = ShapeUtils.triangulateShape(contourPoints, holes);
        if (triangles.length === 0) continue;

        const topR = earthRadius + gap + height;
        const topV: number[] = [];
        const vmap = new Map<string, number>();
        const gvi = (v: Vector2): number => {
          const k = `${v.x.toFixed(6)},${v.y.toFixed(6)}`;
          if (vmap.has(k)) return vmap.get(k)!;
          const p = lon2xyz(topR, v.x, v.y);
          const idx = topV.length / 3;
          topV.push(p.x, p.y, p.z);
          vmap.set(k, idx);
          return idx;
        };
        const topI: number[] = [];
        for (const tri of triangles) {
          for (const idx of tri) {
            let acc = 0;
            for (const pts of allPts) {
              if (idx < acc + pts.length) { topI.push(gvi(pts[idx - acc])); break; }
              acc += pts.length;
            }
          }
        }

        const tGeo = new BufferGeometry();
        tGeo.setAttribute("position", new Float32BufferAttribute(topV, 3));
        tGeo.setIndex(topI);
        tGeo.computeVertexNormals();

        const tMat = new MeshBasicMaterial({ color: topColor, side: DoubleSide, transparent: true, opacity: 0.9, depthWrite: true });
        if (!firstTopMat) firstTopMat = tMat;
        provinceGroup.add(new Mesh(tGeo, tMat));

        // 侧面墙
        const baseR = earthRadius + gap;
        const wV: number[] = []; const wI: number[] = [];
        const bw = (ring: [number, number][]) => {
          for (let i = 0; i < ring.length - 1; i++) {
            const [la, na] = ring[i]; const [lb, nb] = ring[i + 1];
            const a = lon2xyz(baseR, la, na), b = lon2xyz(baseR, lb, nb);
            const at = lon2xyz(topR, la, na), bt = lon2xyz(topR, lb, nb);
            const vi = wV.length / 3;
            wV.push(a.x, a.y, a.z, b.x, b.y, b.z, at.x, at.y, at.z, bt.x, bt.y, bt.z);
            wI.push(vi, vi + 1, vi + 2, vi + 1, vi + 3, vi + 2);
          }
        };
        bw(simpleOuter);
        for (let h = 1; h < polygon.length; h++) {
          if (polygon[h].length >= 4) bw(simplifyRing(polygon[h], 80));
        }
        if (wV.length > 0) {
          const wGeo = new BufferGeometry();
          wGeo.setAttribute("position", new Float32BufferAttribute(wV, 3));
          wGeo.setIndex(wI);
          wGeo.computeVertexNormals();
          provinceGroup.add(new Mesh(wGeo, new MeshStandardMaterial({
            color: topColor.clone().multiplyScalar(0.4), side: DoubleSide, metalness: 0.1, roughness: 0.5,
            transparent: true, opacity: 0.7, depthWrite: true,
          })));
        }

        // 顶部描边
        const eV: number[] = [];
        for (const [lon, lat] of simpleOuter) {
          const p = lon2xyz(topR + 0.003, lon, lat);
          eV.push(p.x, p.y, p.z);
        }
        const fp = lon2xyz(topR + 0.003, simpleOuter[0][0], simpleOuter[0][1]);
        eV.push(fp.x, fp.y, fp.z);
        const eGeo = new BufferGeometry();
        eGeo.setAttribute("position", new Float32BufferAttribute(eV, 3));
        const eMat = new LineBasicMaterial({ color: 0x88ccff, transparent: true, opacity: 0.35, depthTest: true });
        if (!firstEdgeMat) firstEdgeMat = eMat;
        provinceGroup.add(new Line(eGeo, eMat));
      }

      if (!firstTopMat || !firstEdgeMat) continue;
      rootGroup.add(provinceGroup);
      provinceList.push({ name, temp, height, group: provinceGroup, centerDir, topMat: firstTopMat, edgeMat: firstEdgeMat, origColor: topColor.clone() });
    } catch (e) {
      console.warn("省份创建失败:", (feature as any).properties?.name, e);
    }
  }

  return { group: rootGroup, provinces: provinceList };
}
