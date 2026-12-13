#version 300 es
out vec2 vUv;
void main() {
  vec2 point = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = point;
  gl_Position = vec4(point * 2.0 - 1.0, 0.0, 1.0);
}
