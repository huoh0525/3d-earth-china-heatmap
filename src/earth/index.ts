import { Object3D } from "three";
import { createEarthImageMesh } from "./earth";
import { earthGlow } from "./glow";
import { GlobalConfig } from "../config/index";
import { createProvinceOverlay } from "./provinceOverlay";
import earthGlowPng from "../img/earth_glow.png";
import earthGlowLightPng from "../img/earth_glow_light.png";

export const earth3dObj = () => {
  var object3D = new Object3D();
  let earthMesh = createEarthImageMesh(GlobalConfig.earthRadius);
  let glow = earthGlow(GlobalConfig.earthRadius, earthGlowPng, 3.05);
  let glowLight = earthGlow(GlobalConfig.earthRadius, earthGlowLightPng, 3.15);

  object3D.add(earthMesh);
  object3D.add(glow);
  object3D.add(glowLight);

  let provinces: any[] = [];
  try {
    let r = createProvinceOverlay(GlobalConfig.earthRadius);
    object3D.add(r.group);
    provinces = r.provinces;
  } catch (e) { console.error(e); }

  return { object3D, provinces };
};
