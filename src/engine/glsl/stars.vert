#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uTime, uSeed, uBass, uMid, uHigh, uKick, uAccent, uHeat;
uniform vec4 uParams;
uniform vec3 uPalette[5];
out vec3 vColor;
out float vIntensity;
const float TAU = 6.28318530718;
float random(float x) { return fract(sin(x) * 43758.5453); }
mat2 rotate(float a) { return mat2(cos(a),sin(a),-sin(a),cos(a)); }

vec3 form(vec3 n, float mode) {
  float a = n.x * TAU, b = n.y * TAU;
  float z = n.y * 2.0 - 1.0;
  float circle = sqrt(1.0 - z * z);
  vec3 sphere = vec3(cos(a) * circle, z, sin(a) * circle);
  if (mode < .5) return sphere;
  if (mode < 1.5) return vec3(cos(a) * (1.0 + .31 * cos(b)), .31 * sin(b), sin(a) * (1.0 + .31 * cos(b)));
  if (mode < 2.5) {
    float side = mod(floor(n.z * 12.0), 4.0);
    vec3 edge = vec3(z, side < 2.0 ? -.66 : .66, mod(side,2.0) == 0.0 ? -.66 : .66);
    float axis = floor(n.z * 4.0);
    return axis < 1.0 ? edge.xyz : axis < 2.0 ? edge.yzx : edge.zxy;
  }
  if (mode < 3.5) return vec3(cos(a * 3.0 + b * .10) * .52, n.x * 2.3 - 1.15, sin(a * 3.0 + b * .10) * .52);
  if (mode < 4.5) {
    float ring = .78 + .31 * cos(a * 3.0);
    return vec3(ring * cos(a * 2.0), .43 * sin(a * 3.0), ring * sin(a * 2.0)) + .07 * sphere;
  }
  if (mode < 5.5) return vec3(n.xy * 2.25 - 1.125, .22 * sin(a * 2.0) * cos(b * 2.0)).xzy;
  if (mode < 6.5) return vec3(cos(a * 4.0) * n.x, (n.y - .5) * .17, sin(a * 4.0) * n.x);
  return sphere * (1.24 / dot(abs(sphere), vec3(1)));
}
void main() {
  float index = float(gl_VertexID) + uSeed * 33.1;
  vec3 n = vec3(random(index * .419 + 9.1), random(index * 2.17 + .51), random(index * .731 - 2.8));
  vec3 point = form(n, uParams.x);
  float t = uTime * (.49 - uParams.w * .26);
  vec3 disturbance = sin(point.yzx * 7.1 + vec3(t,-t*.73,t*.62) + n.z * 9.0);
  point += disturbance * (.031 + .065 * uMid + .119 * uAccent);
  point *= 1.0 + .23 * uBass + uKick * (.12 + n.z * .2) * (1.0 - uParams.w * .57);
  point.xz = rotate(t + .25) * point.xz;
  point.yz = rotate(.44 + .17 * sin(t * .8)) * point.yz;
  vec2 screen = point.xy * (1.55 / (2.55 - point.z));
  screen *= min(uResolution.x,uResolution.y) / uResolution;
  gl_Position = vec4(screen, point.z * .15, 1);
  gl_PointSize = clamp((1.1 + n.z * 1.9 + uHigh * .55) * uParams.z * (1.0 + point.z * .31)
                      * pow(uResolution.y / 720.0, .45), 1.0, 9.0);
  float tint = clamp((point.z + 1.1) / 2.2 + n.z * .1, 0.0, 1.0);
  vColor = mix(uPalette[2], uPalette[4], pow(tint, 2.7));
  vIntensity = (.059 + .23 * tint + .26 * pow(n.z,8.0)) * (.67 + uHeat * .65);
}
