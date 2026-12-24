// Materials for skin, beard, cloth, fur, leather, brass and glass: standard three.js materials with detail code added.
import * as THREE from "../vendor/three/build/three.module.js";
import { OFF, fade } from "./stage.js";

const LOOK = {
  skin: { color: 0xe6d3cc, roughness: 0.46, sheen: 0.20, sheenColor: 0xffc6a7, sheenRoughness: 0.6 },
  beard: { color: 0xb9b1a8, roughness: 0.9 },
  cloth: { color: 0x98061c, roughness: 0.76, sheen: 1, sheenColor: 0xff7986, sheenRoughness: 0.47 },
  fur: { color: 0xe4dcd6, roughness: 0.96 },
  belt: { color: 0x17110f, roughness: 0.42, envMapIntensity: 2.2 },
  gold: { color: 0xffbc44, metalness: 0.88, roughness: 0.24, envMapIntensity: 2.8 },
  eyes: { color: 0xffffff, roughness: 0.18, vertexColors: true },
  glass: { color: 0x0a0b0d, metalness: 0.35, roughness: 0.07, envMapIntensity: 4.2 },
};
// Cloth, belt and beard are drawn a little nearer in depth only, in metres, so skin that bulges up around them cannot
// come through.
const LIFT = { cloth: 0.003, belt: 0.006, gold: 0.012, fur: 0.005, beard: 0.016 };

// Skin detail from 3D noise on the rest position, so it needs no image files and sticks to the skin as it moves.
// The noise is a small repeating texture, where computing it per pixel made phones lag. It is a flat texture
// read as a stack of layers, not a 3D one: an iPad showed a 3D texture with mipmaps as static and then lost its
// graphics altogether.
const NOISE_SIZE = 256, NOISE_SHIFT = "37.0, 17.0";
function noiseTexture() {
  const data = new Uint8Array(NOISE_SIZE ** 2 * 4);
  for (let i = 0, seed = 12345; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  const texture = new THREE.DataTexture(data, NOISE_SIZE, NOISE_SIZE);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
let noise = null;

export function noiseMap() {
  return noise ??= noiseTexture();
}

// Shared by every material: the noise lookup, and a bump from a height in metres that does not depend on resolution.
// vBaked is what the model carries: the light that reaches a point, how thick hair grows there, and how it blushes.
const DETAIL = `
varying vec3 vRest, vBaked;
varying vec2 vChart;
uniform sampler2D uNoise;
// Each layer in depth is the same picture moved sideways by NOISE_SHIFT, and two layers are blended. textureGrad,
// because the jump from one layer to the next would otherwise pick the smallest mipmap along the seam.
vec4 lattice(vec3 p) {
  float layer = floor(p.z);
  vec2 here = (p.xy + layer * vec2(${NOISE_SHIFT})) / ${NOISE_SIZE}.0, next = vec2(${NOISE_SHIFT}) / ${NOISE_SIZE}.0;
  vec2 dx = dFdx(p.xy) / ${NOISE_SIZE}.0, dy = dFdy(p.xy) / ${NOISE_SIZE}.0;
  return mix(textureGrad(uNoise, here, dx, dy), textureGrad(uNoise, here + next, dx, dy), p.z - layer);
}
float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float spots(vec3 p, float keep, float radius) {
  vec3 i = floor(p), c = 0.25 + 0.5 * vec3(hash13(i + 1.7), hash13(i + 5.3), hash13(i + 9.1));
  float size = radius * (0.5 + 0.5 * hash13(i + 2.1));
  return step(keep, hash13(i + 3.3)) * (1.0 - smoothstep(0.15 * size, size, length(fract(p) - c)));
}
vec3 bumped(vec3 n, float height, float strength) {
  vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
  vec3 sx = normalize(px), sy = normalize(py), r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1);
  vec3 slope = dFdx(height) / length(px) * r1 + dFdy(height) / length(py) * r2;
  return normalize(abs(det) * n - sign(det) * strength * slope);
}
// Light in the folds turns warm before it goes dark.
vec3 folds(float light, vec3 power) { return pow(vec3(max(light, 0.001)), power); }`;

// The colour comes from a photograph of skin. Here come the roots and the shade under the fur, and the light in the folds.
const SKIN_COLOR = `
float tone = lattice(vRest * 26.0).r;
float grain = 0.55 * lattice(vRest.yzx * 260.0 + 11.0).r + 0.45 * lattice(vRest.zxy * 610.0 + 23.0).g;
diffuseColor.rgb *= mix(vec3(1.04, 0.95, 0.93), vec3(0.97, 1.04, 1.05), tone) * (0.95 + 0.10 * grain);
diffuseColor.rgb *= 1.0 - vec3(0.36, 0.40, 0.42) * smoothstep(0.05, 0.9, vBaked.g);
diffuseColor.rgb *= folds(vBaked.r, vec3(0.85, 1.18, 1.32));`;
const SKIN_ROUGHNESS = "roughnessFactor += 0.15 * (grain - 0.5) + 0.06 * (tone - 0.5) + 0.2 * vBaked.g;";
const SKIN_PORES = `
vec3 pores = lattice(vRest * 1500.0).rgb - 0.5;
normal = normalize(normal + 0.075 * pores);`;
// Approximate light scattering in skin by softening the transition into shade more for red than blue.
const SKIN_LIGHT = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
  "reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );",
  `vec3 width = vec3(0.54, 0.32, 0.26);
   vec3 falloff = max(width - abs(dot(geometryNormal, directLight.direction)), 0.0);
   vec3 soft = dotNL + 0.25 * falloff * falloff / width;
   reflectedLight.directDiffuse += directLight.color * soft * BRDF_Lambert(material.diffuseColor);`);

const VELVET_COLOR = `
vec2 lay = vRest.xy + vRest.z * vec2(0.31, 0.22);
vec2 pile = texture2D(uNoise, lay * vec2(1.6, 0.9)).rg - 0.5;
float nap = lattice(vRest * 62.0 + pile.g * 0.18).b - 0.5;
float grain = texture2D(uNoise, lay * vec2(9.0, 6.0)).b - 0.5;
float grazing = max(0.0, 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))));
float stroke = smoothstep(-0.4, 0.9, normalize(vNormal).y + 0.27 * nap);
diffuseColor.rgb *= (0.62 + 0.62 * stroke + 0.20 * nap + 0.20 * grain) * folds(vBaked.r, vec3(0.95, 1.2, 1.2));
diffuseColor.rgb += vec3(0.33, 0.007, 0.025) * pow(grazing, 1.85) * (1.0 + 0.27 * nap + 0.29 * grain) * vBaked.r;`;
const LEATHER_COLOR = `
float grain = lattice(vRest * 420.0).r - 0.5, wear = lattice(vRest * 90.0).g - 0.5;
diffuseColor.rgb *= (1.0 + 0.5 * wear) * vBaked.r;`;
const LEATHER_NORMAL = "normal = bumped(normal, 0.00016 * grain, 1.0 - smoothstep(0.0006, 0.0022, fwidth(vRest.x)));";
const PALE_COLOR = `
float grain = lattice(vRest * 300.0).r - 0.5, tuft = lattice(vRest * 70.0).g - 0.5;
diffuseColor.rgb *= (0.86 + 0.34 * tuft + 0.24 * grain) * folds(vBaked.r, vec3(1.25, 1.4, 1.5));`;
const BRASS_COLOR = "diffuseColor.rgb *= mix(0.35, 1.0, vBaked.r);";

const DETAILS = {
  skin: { color: SKIN_COLOR, roughness: SKIN_ROUGHNESS, normal: SKIN_PORES },
  beard: { color: PALE_COLOR }, fur: { color: PALE_COLOR }, cloth: { color: VELVET_COLOR },
  belt: { color: LEATHER_COLOR, normal: LEATHER_NORMAL }, gold: { color: BRASS_COLOR }, glass: {}, eyes: { color: BRASS_COLOR },
};

// The legs fade out toward the bottom of a tall picture: the last line of every shader multiplies the colour, and
// with it how much of the backdrop shows through, by 1 above uFade.x falling to 0 at uFade.y.
export const FADE = OFF.has("fade") ? "" : "gl_FragColor *= smoothstep(uFade.y, uFade.x, gl_FragCoord.y);";

// Finishes a standard material: the fade, and the detail code when there is any.
function finished(material, detail, lift) {
  const { color = "", roughness = "", normal = "" } = detail ?? {};
  // three.js shares one compiled program between materials whose onBeforeCompile source is the same text.
  material.customProgramCacheKey = () => (detail ? color + lift : "plain" + lift);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFade = fade;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec2 uFade;" + (detail ? "\n" + DETAIL : ""))
      .replace("#include <dithering_fragment>", "#include <dithering_fragment>\n" + FADE);
    shader.vertexShader = shader.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n"
      + `vec4 nearer = projectionMatrix * (mvPosition + vec4(0.0, 0.0, ${lift.toFixed(4)}, 0.0));\n`
      + "gl_Position.z = nearer.z / nearer.w * gl_Position.w;");
    if (!detail) return;
    if (color === SKIN_COLOR) {
      shader.fragmentShader = shader.fragmentShader.replace("#include <lights_physical_pars_fragment>", SKIN_LIGHT);
    }
    shader.uniforms.uNoise = { value: noiseMap() };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vRest, vBaked;\nvarying vec2 vChart;\nattribute vec3 baked;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest = position;\nvBaked = baked;\nvChart = uv;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <color_fragment>", "#include <color_fragment>\n" + color)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n" + roughness)
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n" + normal);
  };
  return material;
}

// What a mesh is made of, kept by its exported material name so the other looks can tell too.
export function surface(mesh) {
  const kind = mesh.userData.kind ??= mesh.material.name;
  return { kind, fabric: kind !== "skin" && kind !== "beard", lift: LIFT[kind] ?? 0 };
}

// Under ?off=shader every mesh gets its material with no detail code and no noise texture; under ?off=sheen, without
// the sheen layer.
export function materialFor(mesh, pictures) {
  const { kind, lift } = surface(mesh);
  const { sheen, sheenColor, sheenRoughness, ...plain } = LOOK[kind];
  const layered = sheen && !OFF.has("sheen");
  const material = layered ? new THREE.MeshPhysicalMaterial(LOOK[kind]) : new THREE.MeshStandardMaterial(plain);
  if (kind === "skin") {
    Object.assign(material, { map: pictures.color, normalMap: pictures.normal });
    material.normalScale.set(0.85, -0.85);
  }
  material.name = kind;
  return finished(material, OFF.has("shader") ? null : DETAILS[kind], lift);
}
