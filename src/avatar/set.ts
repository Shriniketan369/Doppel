import * as THREE from 'three';

/** The space around the counterpart: a dark hall with distant light, and motes in holographic mode. */
export function buildSet() {
  const group = new THREE.Group();
  const u = { uTime: { value: 0 }, uHolo: { value: 0 } };
  const back = new THREE.Mesh(new THREE.PlaneGeometry(16, 8), new THREE.ShaderMaterial({
    uniforms: u, depthWrite: false,
    vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: /* glsl */`
      varying vec2 p; uniform float uTime, uHolo;
      float h(float n){ return fract(sin(n * 91.7) * 43758.5); }
      float slat(float x, float s, float w, float blur, float seed){ float c = floor(x / s), f = (fract(x / s) - .5) * s;
        float on = step(.45, h(c + seed)); return on * (.35 + .65 * h(c * 3.1 + seed)) * smoothstep(w + blur, w, abs(f)); }
      void main(){
        float r = length((p - vec2(0., .1)) * vec2(.75, 1.));
        vec3 col = mix(vec3(.016,.034,.075), vec3(.003,.006,.014), smoothstep(.0, 2.6, r));
        col += vec3(.012,.075,.13) * exp(-r * r * 1.7) * (1. + uHolo * .9);
        float v = smoothstep(-1.9, .1, p.y) * smoothstep(2.6, .5, p.y);
        float far = slat(p.x + .07, .46, .004, .028, 3.) + slat(p.x, 1.13, .012, .10, 9.) * .7;
        float side = smoothstep(.25, 1.5, abs(p.x));
        vec3 tint = mix(vec3(.03,.42,.66), vec3(.22,.14,.62), smoothstep(-.4, 2.6, p.x));
        col += tint * far * v * side * (.34 + .05 * sin(uTime * .4 + p.x * 3.));
        float hor = exp(-abs(p.y + 1.02) * 9.); col += vec3(.02,.16,.27) * hor * .55 * side;
        col += (h(dot(gl_FragCoord.xy, vec2(.7, 1.3))) - .5) * .006;
        gl_FragColor = vec4(col, 1.);
      }`,
  }));
  back.position.set(0, 1.5, -3); back.renderOrder = -10; group.add(back);

  const N = 420, pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) { const a = Math.random() * 6.283, r = 0.18 + Math.random() ** 0.6 * 0.75; pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = Math.random(); pos[i * 3 + 2] = Math.sin(a) * r * 0.7 - 0.1; seed[i] = Math.random(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const motes = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float seed; uniform float uTime, uHolo; varying float a; varying float s;
      void main(){ s = seed; float y = fract(position.y + uTime * (.012 + seed * .02)); vec3 q = vec3(position.x + sin(uTime * .3 + seed * 30.) * .02, .95 + y * 1.05, position.z);
        a = smoothstep(0., .2, y) * smoothstep(1., .55, y) * uHolo * (.35 + .65 * sin(uTime * (.6 + seed) + seed * 40.) * .5 + .3);
        vec4 mv = modelViewMatrix * vec4(q, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = (2.2 + seed * 3.6) / -mv.z * 1.7; }`,
    fragmentShader: `varying float a; varying float s; void main(){ float d = length(gl_PointCoord - .5); float k = smoothstep(.5, .05, d); gl_FragColor = vec4(mix(vec3(.25,.85,1.), vec3(.6,.45,1.), step(.82, s)) * k * a * .7, k * a); }`,
  }));
  motes.frustumCulled = false; motes.renderOrder = 5; group.add(motes);
  return { group, update(t: number, holo: number, calm: number) { u.uTime.value = t * (0.3 + 0.7 * calm); u.uHolo.value = holo; motes.visible = holo > 0; } };
}
