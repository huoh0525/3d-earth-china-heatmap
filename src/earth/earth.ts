/*
 * @Author: ZY
 * @Date: 2021-12-31 11:19:58
 * @LastEditors: ZY
 * @LastEditTime: 2021-12-31 14:29:31
 * @FilePath: /3d-earth/lib/src/earth/earth.ts
 * @Description: 地球模型
 */

import {
  TextureLoader,
  SphereGeometry,
  MeshLambertMaterial,
  Mesh,
} from "three";
import earthTexture from "../img/earth.png";

export const createEarthImageMesh = (radius: number) => {
  var textureLoader = new TextureLoader();
  var texture = textureLoader.load(earthTexture);
  var geometry = new SphereGeometry(radius, 96, 96);
  var material = new MeshLambertMaterial({
    map: texture,
  });
  var mesh = new Mesh(geometry, material);
  return mesh;
};
