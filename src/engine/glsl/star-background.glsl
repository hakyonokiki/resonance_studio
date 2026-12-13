void main() {
  vec2 p = coordinates();
  vec2 star = p * 110.0;
  vec2 id = floor(star);
  float point = exp(-length(fract(star) - .5) * 11.0) * step(.989, hash(id + uSeed)) * .5;
  float mist = fbm(p * 2.0 + vec2(uTime * .021, 0)) * exp(-dot(p,p) * .51);
  outColor = vec4(palette(.13 + .22 * mist) + palette(.86) * point, 1.0);
}
