import * as THREE from 'three';

/** Uniforms shared by every material, so one value drives the whole figure. */
export const shared = {
  uSweep: { value: 0 }, uTime: { value: 0 }, uFlicker: { value: 1 },
};

const NOISE = /* glsl */`
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
`;

type Patch = (s: THREE.WebGLProgramParametersWithUniforms) => void;

/** Adds the mode sweep: the realistic figure shows above the line, the hologram below it. */
function withSweep(m: THREE.Material, key: string, side: 'real' | 'holo', patch?: Patch) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = 'varying vec3 vW;\nattribute vec4 aMask;\nvarying vec4 vMask;\nvarying vec2 vSkinUv;\n' + s.vertexShader
      .replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix * vec4(transformed, 1.)).xyz; vMask = clamp(aMask, 0., 1.);\n#ifdef USE_UV\nvSkinUv = uv;\n#endif');
    s.fragmentShader = 'varying vec3 vW;\nvarying vec4 vMask;\nvarying vec2 vSkinUv;\nuniform float uSweep, uTime, uFlicker;\n' + NOISE + s.fragmentShader
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float edge = vW.y - uSweep + (h21(floor(vW.xy * 420.)) - .5) * .022;
        if (${side === 'real' ? 'edge < 0.' : 'edge >= 0.'}) discard;`)
      .replace('#include <opaque_fragment>', side === 'real'
        ? 'outgoingLight = min(max(outgoingLight, vec3(0.)), vec3(2.2));\noutgoingLight += vec3(.12,.75,1.) * exp(-edge * 70.) * step(.01, uSweep) * 1.6;\n#include <opaque_fragment>'
        : '#include <opaque_fragment>');
    patch?.(s);
  };
  m.customProgramCacheKey = () => key + side;
  return m;
}

export function skinMaterial(map: THREE.Texture | null) {
  const u = { uSkin: { value: new THREE.Color() }, uHair: { value: new THREE.Color() }, uBeard: { value: 0 }, uScalp: { value: 1 }, uAge: { value: 0 } };
  const m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.52, specularIntensity: 0.75, sheen: 0.18, sheenRoughness: 0.45, sheenColor: new THREE.Color('#ffb9a0') });
  m.defines = { ...m.defines, USE_UV: '' };
  withSweep(m, 'skin', 'real', (s) => {
    Object.assign(s.uniforms, u);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSkin, uHair; uniform float uBeard, uScalp, uAge;\nfloat poreH;')
      .replace('#include <map_fragment>', `
        vec3 tex = texture2D(map, vMapUv).rgb;
        vec3 avg = vec3(.60, .345, .235);
        float deep = 1. - smoothstep(.12, .55, dot(uSkin, vec3(.33)));
        vec3 detail = pow(max(tex, vec3(.002)) / avg, vec3(mix(1.12, .8, deep)));
        vec3 soft0 = textureLod(map, vMapUv, 4.2).rgb;
        float painted = vMask.r * (1. - smoothstep(.36, .47, dot(soft0, vec3(.3, .55, .15))));
        vec3 plain = uSkin * mix(detail, vec3(1.), painted);
        plain = mix(plain, uSkin * vec3(.92, .62, .6) * mix(1., dot(detail, vec3(.33)), .7), vMask.b * .4);
        float mott = vnoise(vSkinUv * 160.) * .5 + vnoise(vSkinUv * 420.) * .5;
        plain *= 1. + (mott - .5) * .1;
        float cell = vnoise(vSkinUv * 2100.);
        float stub = (.5 + .5 * smoothstep(.2, .8, vnoise(vSkinUv * 3300.))) * smoothstep(.05, .8, vMask.g + (vnoise(vSkinUv * 110.) - .5) * .25);
        plain = mix(plain, mix(uHair, uSkin * .4, .3) * .8, .82 * uBeard * stub * (1. - vMask.b));
        float strandN = vnoise(vec2(vSkinUv.x * 90., vSkinUv.y * 900.)) * .5 + cell * .5;
        plain = mix(plain, uHair * (.3 + strandN * .5), painted * (1. - uScalp) * mix(.72, 1., strandN));
        plain *= mix(1., .16, vMask.a);
        diffuseColor.rgb = plain;
        poreH = vnoise(vSkinUv * 900.) * .6 + vnoise(vSkinUv * 1900.) * .4;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor += (poreH - .5) * .22 - vMask.b * .16 + vMask.g * uBeard * .25 + vMask.a * .5; roughnessFactor = clamp(roughnessFactor, .28, 1.);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
          float fade = 1. - smoothstep(.25, 1.1, fwidth(vSkinUv.x) * 1900.);
          vec3 r1 = cross(dy, normal), r2 = cross(normal, dx); float det = dot(dx, r1); if (abs(det) > 1e-9) {
          vec3 grad = sign(det) * (dFdx(poreH) * r1 + dFdy(poreH) * r2) * .00016 * fade;
          normal = normalize(abs(det) * normal - clamp(grad, -.35 * abs(det), .35 * abs(det))); } }`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(.34));')
      // Light scatters through skin: red travels furthest past the edge of a shadow.
      .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace(
        'vec3 irradiance = dotNL * directLight.color;',
        `vec3 wrap = vec3(.34, .13, .07); vec3 soft = saturate((vec3(dot(geometryNormal, directLight.direction)) + wrap) / (1. + wrap));
         vec3 irradiance = soft * directLight.color;`));
  });
  return { material: m, u };
}

export function hairMaterial(map: THREE.Texture | null, color: { value: THREE.Color }, uTail: { value: number }) {
  const m = new THREE.MeshPhysicalMaterial({ map, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.5, specularIntensity: 0.5 });
  withSweep(m, 'hair', 'real', (s) => {
    s.uniforms.uHair = color; s.uniforms.uTail = uTail;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uHair; uniform float uTail; float strand;')
      .replace('#include <map_fragment>', `
        vec4 t = texture2D(map, vMapUv); diffuseColor.a = t.a;
        if (uTail < .5 && vMask.r > .5) discard;
        float l = dot(t.rgb, vec3(.3, .5, .2));
        strand = clamp(sqrt(l) * 3.4 - .12, .12, 1.6);
        diffuseColor.rgb = uHair * strand * 1.15;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(.85, .36, clamp(strand - .2, 0., 1.));')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular *= strand * strand * vec3(.8); reflectedLight.indirectSpecular *= strand;');
  });
  return m;
}

const CROP_CUT = /* glsl */`
        vec2 q = vSkinUv * 620.; vec2 id = floor(q); float r = h21(id);
        vec2 c = fract(q) - .5 - (vec2(h21(id + 7.), h21(id + 13.)) - .5) * .5;
        float hgt = vMask.g;
        vec3 ln = textureLod(uLine, vSkinUv, 4.2).rgb; ln = ln.r < .001 ? vec3(1.) : ln;
        float dens = vMask.r * (1. - smoothstep(.36, .47, dot(ln, vec3(.3, .55, .15))));
        float len = mix(.45, 1., r) * smoothstep(.1, .6, dens + (vnoise(vSkinUv * 90.) - .5) * .25);
        if (hgt > .02 && (length(c) > mix(.62, .2, hgt) || hgt > len)) discard;
        if (dens < .12 + r * .3) discard;
`;

/** Short hair as thin shells over the scalp; each shell keeps fewer strands than the one below. */
export function cropMaterial(color: { value: THREE.Color }, line: THREE.Texture | null) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.62, specularIntensity: 0.25, side: THREE.DoubleSide });
  m.defines = { ...m.defines, USE_UV: '' };
  withSweep(m, 'crop', 'real', (s) => {
    s.uniforms.uHair = color; s.uniforms.uLine = { value: line };
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uHair; uniform sampler2D uLine;')
      .replace('#include <map_fragment>', `
        ${CROP_CUT}
        diffuseColor.rgb = (uHair + .006) * (.22 + hgt * 1.25) * (.55 + r * .9) * (.7 + .6 * vnoise(vSkinUv * vec2(60., 240.)));`);
  });
  return m;
}

export function eyeMaterial(map: THREE.Texture | null) {
  const u = { uIris: { value: new THREE.Color() } };
  const m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.03, specularIntensity: 0.4 });
  withSweep(m, 'eye', 'real', (s) => {
    Object.assign(s.uniforms, u);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uIris;')
      .replace('#include <map_fragment>', `
        vec4 t = texture2D(map, vMapUv); if (t.a < .5) discard;
        float red = t.r / (t.r + t.g + t.b + .001);
        float iris = smoothstep(.4, .6, red) * (1. - smoothstep(.2, .4, t.g));
        float l = clamp(t.r * 9., 0., 1.8);
        diffuseColor.rgb = mix(t.rgb * vec3(.86, .84, .84), uIris * (.25 + l * 1.25), iris);`);
  });
  return { material: m, u };
}

export function clothMaterial() {
  const u = { uCloth: { value: new THREE.Color() } };
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.82, side: THREE.DoubleSide, sheen: 0.5, sheenRoughness: 0.5, sheenColor: new THREE.Color('#28415f') });
  m.defines = { ...m.defines, USE_UV: '' };
  withSweep(m, 'cloth', 'real', (s) => {
    Object.assign(s.uniforms, u);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uCloth;')
      .replace('#include <map_fragment>', `
        vec2 q = vSkinUv * 700.; float knit = sin(q.x * 3.14 + sin(q.y * 6.28) * .6) * .5 + .5;
        diffuseColor.rgb = uCloth * (.72 + .4 * knit) * (.92 + .16 * vnoise(vSkinUv * 40.));`);
  });
  return { material: m, u };
}

export function plainMaterial(params: THREE.MeshPhysicalMaterialParameters, key: string) {
  return withSweep(new THREE.MeshPhysicalMaterial(params), key, 'real') as THREE.MeshPhysicalMaterial;
}

/** Teeth and tongue: rim lights cannot reach inside a mouth, so light falls off with depth instead. */
export function mouthMaterial(map: THREE.Texture | null, tint: string, alphaTest: number) {
  const m = new THREE.MeshPhysicalMaterial({ map, alphaTest, color: tint, roughness: 0.3 });
  return withSweep(m, 'mouth', 'real', (s) => {
    s.fragmentShader = s.fragmentShader.replace('outgoingLight += vec3(.12', `
      float inside = smoothstep(.095, .15, vW.z);
      outgoingLight = diffuseColor.rgb * inside * (.25 + .75 * saturate(dot(normal, vec3(-.35, .35, .87)))) * .8 + pow(saturate(dot(normal, normalize(vec3(-.3, .45, 1.)))), 40.) * .12 * inside;
      outgoingLight += vec3(.12`);
  }) as THREE.MeshPhysicalMaterial;
}

/** Depth first, so the hologram shows only its front surface. */
export function holoDepthMaterial(src: THREE.Material & { map?: THREE.Texture | null }, crop: THREE.Texture | null) {
  const m = new THREE.MeshBasicMaterial({ colorWrite: false, side: src.side, map: src.alphaTest ? src.map : null, alphaTest: src.alphaTest });
  if (!crop) return withSweep(m, 'depth' + (src.alphaTest ? 'a' : ''), 'holo');
  m.defines = { ...m.defines, USE_UV: '' };
  return withSweep(m, 'depthcrop', 'holo', (s) => {
    s.uniforms.uLine = { value: crop };
    s.fragmentShader = 'uniform sampler2D uLine;\n' + s.fragmentShader.replace('#include <map_fragment>', CROP_CUT);
  });
}

export function holoMaterial(src: THREE.Material & { map?: THREE.Texture | null }, kind: 'skin' | 'eye' | 'hair' | 'crop' | 'cloth' | 'other', uTail: { value: number }, line: THREE.Texture | null) {
  const m = new THREE.MeshStandardMaterial({
    map: src.map ?? null, alphaTest: src.alphaTest, side: src.side, transparent: true, depthWrite: false, color: kind === 'cloth' ? '#24303c' : kind === 'other' ? '#30363c' : kind === 'eye' ? '#8a939a' : '#d8d8d8',
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, roughness: 0.5,
  });
  if (kind === 'crop') m.defines = { ...m.defines, USE_UV: '' };
  return withSweep(m, 'holo' + kind, 'holo', (s) => {
    s.uniforms.uTail = uTail; s.uniforms.uLine = { value: line };
    s.fragmentShader = 'uniform sampler2D uLine;\nuniform float uTail;\n' + s.fragmentShader
      .replace('#include <alphatest_fragment>', `${kind === 'hair' ? 'if (uTail < .5 && vMask.r > .5) discard;' : ''}${kind === 'crop' ? CROP_CUT : ''}\n#include <alphatest_fragment>`)
      .replace('#include <opaque_fragment>', `
        float nv = abs(dot(normal, normalize(vViewPosition)));
        float fres = pow(1. - nv, 2.6);
        float lum = dot(outgoingLight, vec3(.3, .55, .15));
        lum = smoothstep(.0, .8, lum${kind === 'hair' ? ' * 3.2' : kind === 'crop' ? ' * .55' : kind === 'cloth' ? ' * 1.6' : ''});
        float line = .86 + .14 * sin(vW.y * 1500. - uTime * 2.);
        float band = exp(-pow((fract(vW.y * .9 - uTime * .09) - .5) * 16., 2.));
        vec3 cyan = vec3(.10, .74, 1.), violet = vec3(.42, .26, 1.);
        vec3 col = mix(violet * .16, cyan, smoothstep(.04, .5, lum)) * (.10 + lum * 1.05);
        col = mix(col, vec3(.72, .95, 1.), smoothstep(.62, 1.1, lum) * .55);
        col += mix(cyan, violet, smoothstep(-.12, .2, vW.x) * .55) * fres * 1.05;
        col += cyan * band * .16;
        col *= line * uFlicker;
        col += vec3(.2, .85, 1.) * exp(edge * 60.) * step(uSweep, 1.93) * 1.6;
        float fade = smoothstep(.98, 1.3, vW.y);
        gl_FragColor = vec4(col * fade, (.30 + lum * .35 + fres * .3) * fade);`)
      .replace('#include <tonemapping_fragment>', '');
  });
}
