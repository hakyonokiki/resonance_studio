uniform sampler2D uSimulation;
uniform float uGrid;
void main() {
  vec2 uv = rotation(uTime * .022) * coordinates() * .37 / uParams.w + .5;
  vec2 d = vec2(1.0 / uGrid, 0.0);
  float amount = texture(uSimulation, uv).g;
  vec2 slope = vec2(texture(uSimulation, uv + d.xy).g - texture(uSimulation, uv - d.xy).g,
                    texture(uSimulation, uv + d.yx).g - texture(uSimulation, uv - d.yx).g);
  vec3 normal = normalize(vec3(slope * 14.0, 1.0));
  float light = max(0.0, dot(normal, normalize(vec3(-.48,.65,.68))));
  float specular = pow(light, 9.0);
  float index = clamp(.09 + amount * 1.44 + specular * .22 + uMid * .07, 0.0, .99);
  vec3 color = palette(index) * (.76 + light * .52);
  color += palette(.89) * specular * smoothstep(.12, .43, amount) * (.51 + uHigh * .4 + uHeat * .23);
  outColor = vec4(color, 1.0);
}
