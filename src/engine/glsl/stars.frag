#version 300 es
precision highp float;
in vec3 vColor;
in float vIntensity;
out vec4 outColor;
void main() {
  float r = length(gl_PointCoord - .5) * 2.0;
  float falloff = exp(-r * r * 4.2) * (1.0 - smoothstep(.7, 1.0, r));
  outColor = vec4(vColor * vIntensity * falloff, falloff);
}
