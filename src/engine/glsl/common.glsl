precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform vec2 uResolution;
uniform float uTime;
uniform float uDelta;
uniform float uSeed;
uniform float uBass;
uniform float uMid;
uniform float uHigh;
uniform float uKick;
uniform float uAccent;
uniform float uEnergy;
uniform float uChaos;
uniform float uHeat;
uniform float uQuality;
uniform vec4 uParams;
uniform vec3 uPalette[5];
const float PI = 3.14159265359;
const float TAU = 6.28318530718;

mat2 rotation(float angle) {
  float s = sin(angle), c = cos(angle);
  return mat2(c, s, -s, c);
}
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1,0)), f.x),
             mix(hash(i + vec2(0,1)), hash(i + 1.0), f.x), f.y);
}
float fbm(vec2 p) {
  float value = 0.0, amplitude = .54;
  for (int i = 0; i < 4; i++) {
    value += amplitude * noise(p);
    p = rotation(.49) * p * 2.06 + vec2(7.5, 3.1);
    amplitude *= .48;
  }
  return value;
}
vec3 palette(float value) {
  float v = clamp(value, 0.0, .99999) * 4.0;
  int i = int(v);
  return mix(uPalette[i], uPalette[i + 1], smoothstep(0.0, 1.0, fract(v)));
}
vec2 coordinates() {
  vec2 p = (vUv - .5) * 2.0;
  return p * (uResolution / min(uResolution.x, uResolution.y));
}
vec3 linearColor(vec3 color) { return pow(max(color, vec3(0)), vec3(2.2)); }
