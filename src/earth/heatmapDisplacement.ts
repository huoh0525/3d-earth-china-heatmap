/*
 * @Description: 天气热力图凸起 - 使用真实GeoJSON省界数据，按省份分片展示
 */

import { SphereGeometry, Float32BufferAttribute, Color } from "three";
import geoData from "../data/china_provinces.json";

// ==================== 各省温度数据 ====================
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

// ==================== 从GeoJSON解析省份多边形 ====================
interface ProvinceData {
  name: string;
  temp: number;
  polygons: [number, number][][]; // 每个省可能有多个多边形环（含岛屿）
  bounds: { lonMin: number; lonMax: number; latMin: number; latMax: number };
}

function parseProvinces(): ProvinceData[] {
  const result: ProvinceData[] = [];
  const features = (geoData as any).features;

  for (const feature of features) {
    const name: string = feature.properties.name;
    const temp = weatherData[name] ?? 25;
    const polygons: [number, number][][] = [];

    let lonMin = Infinity, lonMax = -Infinity, latMin = Infinity, latMax = -Infinity;

    const { type, coordinates } = feature.geometry;

    // 处理 MultiPolygon 和 Polygon
    const polyList = type === "MultiPolygon" ? coordinates : [coordinates];

    for (const polygon of polyList) {
      // 每个 polygon = [outerRing, hole1, hole2, ...]
      const outerRing: [number, number][] = polygon[0];
      polygons.push(outerRing);

      // 更新包围盒
      for (const [lon, lat] of outerRing) {
        if (lon < lonMin) lonMin = lon;
        if (lon > lonMax) lonMax = lon;
        if (lat < latMin) latMin = lat;
        if (lat > latMax) latMax = lat;
      }

      // 也添加孔洞（内部不凸起）
      for (let h = 1; h < polygon.length; h++) {
        polygons.push(polygon[h]);
      }
    }

    result.push({ name, temp, polygons, bounds: { lonMin, lonMax, latMin, latMax } });
  }

  return result;
}

const provinces = parseProvinces();

// ==================== 点是否在多边形内（射线法） ====================
function pointInPolygon(lon: number, lat: number, polygon: [number, number][]): boolean {
  let inside = false;
  const n = polygon.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

// ==================== 查找点所属省份 ====================
function findProvince(lon: number, lat: number): ProvinceData | null {
  for (const province of provinces) {
    // 快速包围盒检测
    const b = province.bounds;
    if (lon < b.lonMin || lon > b.lonMax || lat < b.latMin || lat > b.latMax) {
      continue;
    }
    for (const polygon of province.polygons) {
      if (pointInPolygon(lon, lat, polygon)) {
        return province;
      }
    }
  }
  return null;
}

// ==================== 3D坐标 → 经纬度 ====================
function xyzToLonLat(x: number, y: number, z: number): { lon: number; lat: number } {
  const r = Math.sqrt(x * x + y * y + z * z);
  const lat = Math.asin(Math.max(-1, Math.min(1, y / r)));
  const lon3d = Math.atan2(z, x);
  const lon = -lon3d;
  return {
    lon: ((lon * 180) / Math.PI + 360) % 360,
    lat: (lat * 180) / Math.PI,
  };
}

// ==================== 温度 → 颜色 ====================
function temperatureToColor(temp: number): Color {
  const t = Math.max(0, Math.min(1, (temp - 15) / 27));
  const hue = (1 - t) * 0.6;
  return new Color().setHSL(hue, 1.0, 0.6 + t * 0.3);
}

// ==================== 主函数 ====================
export function applyHeatmapDisplacement(
  geometry: SphereGeometry,
  radius: number,
  displacementScale: number = 0.5
): void {
  const positions = geometry.attributes.position;
  const vertexCount = positions.count;
  const colors: number[] = [];
  const defaultColor = new Color(1, 1, 1);

  for (let i = 0; i < vertexCount; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    const z = positions.getZ(i);

    const len = Math.sqrt(x * x + y * y + z * z);
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;

    const { lon, lat } = xyzToLonLat(nx, ny, nz);
    const province = findProvince(lon, lat);

    if (province) {
      const displacement = ((province.temp - 15) / 27) * displacementScale;
      const newRadius = radius + displacement;
      positions.setXYZ(i, nx * newRadius, ny * newRadius, nz * newRadius);
      const color = temperatureToColor(province.temp);
      colors.push(color.r, color.g, color.b);
    } else {
      colors.push(defaultColor.r, defaultColor.g, defaultColor.b);
    }
  }

  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
}
