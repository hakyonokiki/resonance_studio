uniform float uTravel;
void main() {
  vec2 p = coordinates();
  vec2 center = .21 * vec2(sin(uTravel * .42 * uParams.w), cos(uTravel * .28) * uParams.w);
  p = rotation(uTravel * .063 * uParams.w + uSeed * .002) * (p - center);
  float bevel = mix(4.0, 12.0, clamp(uParams.y / 3.0, 0.0, 1.0));
  float radius = pow(pow(abs(p.x), bevel) + pow(abs(p.y), bevel), 1.0 / bevel);
  float angle = atan(p.y, p.x);
  float depth = .79 * uParams.z / max(.035, radius);
  float gate = depth * uParams.y - uTravel;
  float nearEdge = abs(fract(gate) - .5);
  float bars = 1.0 - smoothstep(.012, .035 + min(.34, fwidth(gate) * .52), nearEdge);
  float barGlow = exp(-nearEdge * (9.0 + radius * 6.0));
  float edge = exp(-abs(sin(angle * 2.0)) * 26.0);
  float seam = pow(.5 + .5 * cos(angle * 16.0), 19.0) * .45 + edge;
  float dash = smoothstep(.83, .95, hash(vec2(floor(gate), floor(angle * 13.0) + uSeed)));
  float visibility = exp(-depth * .21) * smoothstep(.06, .30, radius);
  float pulse = uKick * exp(-abs(depth - (1.0 + (1.0 - uKick) * 8.0)) * 1.6);
  vec3 color = palette(.12 + .15 * exp(-radius * .82)) * (1.0 + edge * .3);
  color += palette(.47 + .14 * sin(floor(gate) * .62)) * visibility * (barGlow * .83 + seam * .45);
  color += palette(.86) * visibility * (bars * (.43 + pulse * .41 + uHigh * .18) + dash * barGlow * .47);
  outColor = vec4(color, 1.0);
}
