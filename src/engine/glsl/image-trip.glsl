uniform sampler2D uMedia;
uniform float uHasMedia;
uniform float uMediaRatio;
vec3 imageAt(vec2 uv) {
  if (uHasMedia > .5) {
    if (any(lessThan(uv,vec2(0))) || any(greaterThan(uv,vec2(1)))) return vec3(.005);
    vec4 media = texture(uMedia, uv);
    return mix(vec3(.005), linearColor(media.rgb), media.a);
  }
  vec2 p = uv - .5;
  float angle = atan(p.y, p.x);
  float radii = length(p);
  float shell = sin(32.0 * radii + 2.5 * cos(angle * 5.0) + 4.0 * fbm(p * 7.0 + uSeed * .01));
  float hair = pow(.5 + .5 * sin(shell * 9.0 + angle * 9.0), 5.0);
  return palette(.24 + .16 * shell + .46 * hair) * (.58 + .53 * exp(-radii));
}
vec2 wrapped(vec2 p) { return abs(mod(p, 2.0) - 1.0); }
void main() {
  int mode = int(uParams.x + .5);
  vec2 p = coordinates() * .5;
  float time = uTime * uParams.w * .44;
  float warp = uParams.z + uMid * .2;
  float radius = length(p);
  float angle = atan(p.y, p.x);
  float ratio = uResolution.x / uResolution.y;
  vec2 fitted = vUv - .5;
  if (uHasMedia > .5) fitted *= max(vec2(1.0), vec2(ratio / uMediaRatio, uMediaRatio / ratio));
  vec2 uv = fitted + .5;
  if (mode == 1) {
    float curl = fbm(p * 3.1 + vec2(time,-time * .38));
    uv = wrapped(uv + vec2(sin(curl * 7.0 + p.y * 4.5), cos(curl * 5.0 + p.x * 4.0)) * warp * .21);
  } else if (mode == 2) {
    float folded = abs(mod(angle + time * .24, TAU / 6.0) - TAU / 12.0);
    float depth = -log(max(.022, radius)) * uParams.y + time + uKick * .12;
    uv = vec2(folded * 2.0, fract(depth));
  } else if (mode == 3) {
    float depth = uParams.y / max(.026, max(abs(p.x) * .80, abs(p.y)));
    uv = vec2(fract(angle / TAU * 4.0 + .55), fract(depth * .21 - time + uKick * .11));
  } else if (mode == 4) {
    float flow = fbm(vec2(p.x * 4.0, p.y * 2.0 - time));
    uv = wrapped(uv + vec2(sin(p.y * 5.0 + flow * 5.0) * .14, (flow - .42) * .73) * warp);
  }
  vec3 color = imageAt(uv);
  if (mode == 5) {
    vec2 offset = (p * .07 + vec2(.006, -.004)) * warp * (1.0 + uHigh + uKick * .4);
    vec2 oscillation = .012 * warp * vec2(sin(time + p.y * 4.0), cos(time + p.x * 4.0));
    color = vec3(imageAt(uv + offset + oscillation).r, imageAt(uv + oscillation).g, imageAt(uv - offset + oscillation).b);
  }
  if (mode == 2 || mode == 3) {
    color *= smoothstep(.024, .17, radius) * (1.0 + uHeat * .25);
    color += palette(.62) * exp(-min(uv.y, 1.0 - uv.y) * 31.0) * .18;
  }
  outColor = vec4(color, 1.0);
}
