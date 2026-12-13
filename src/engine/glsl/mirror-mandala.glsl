void main() {
  vec2 p = coordinates() * (1.04 - .095 * uBass);
  float angle = atan(p.y, p.x) + uTime * .19 * uParams.z + uSeed * .016;
  float radius = length(p);
  float wedge = TAU / max(3.0, uParams.x);
  float folded = abs(mod(angle + wedge * .5, wedge) - wedge * .5);
  vec2 plane = radius * vec2(cos(folded), sin(folded));
  float fine = .0025 * uParams.w + 1.1 * fwidth(radius);
  float light = 0.0, haze = 0.0;
  for (int layer = 0; layer < 5; layer++) {
    if (layer >= int(uParams.y)) break;
    float i = float(layer);
    float band = .24 + i * .176 + .021 * sin(uTime * .54 + i + uSeed);
    vec2 shift = plane - vec2(band * .92, band * .245);
    float petal = abs(length(shift * vec2(1.0, 1.44)) - (.15 + .014 * i));
    float radial = abs(radius - (band + .054 * cos(folded * uParams.x * 2.0)));
    float jewel = abs(abs(plane.x - band) + plane.y * .72 - band * .22);
    float trace = min(petal, min(radial, jewel));
    light += exp(-trace / fine) * (.48 + .15 * sin(i * 2.0 + uTime));
    haze += exp(-trace * 28.0) * .18;
  }
  float rays = exp(-abs(sin(angle * uParams.x * 2.0)) * 16.0) * exp(-radius * 1.8);
  float pulse = exp(-abs(radius - (.16 + 1.04 * (1.0 - uKick))) * 18.0) * uKick;
  vec3 color = palette(.13 + .22 * exp(-radius * radius * 2.0) + haze * .30);
  color += palette(.64 + .14 * cos(radius * 8.0 - uTime)) * (haze + rays * .22);
  color += palette(.89) * light * (.72 + uHigh * .36 + pulse * .34) * exp(-max(0.0, radius - .82) * 3.2);
  outColor = vec4(color, 1.0);
}
