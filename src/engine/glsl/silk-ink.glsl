float foldField(vec2 p, float t, float seed, float warp) {
  vec2 q = vec2(fbm(p * .9 + vec2(seed, t * .65)), fbm(p * .87 - vec2(t * .42, seed + 2.0)));
  vec2 r = vec2(fbm(p * 1.26 + q * 2.15 + vec2(4.2, t * .7)),
                fbm(p * 1.31 + q * 2.4 - vec2(t * .6, 8.3)));
  p += warp * (r - .47) * 1.65;
  return p.y + .40 * sin(p.x * 2.3 + .8 * cos(p.y * 1.6) + t + seed * .67)
             + .24 * sin(p.x * 3.1 - p.y * 1.7 + seed * .35 - t * .44)
             + .14 * sin(p.x * 6.4 + p.y * 2.5 + t * .91)
             + .12 * (q.x - q.y);
}

void main() {
  vec2 uv = coordinates();
  float t = uTime * uParams.x * .34;
  float seed = mod(uSeed, 97.0) * .117;
  vec2 p = rotation(-.35 + .10 * sin(t * .36)) * uv * uParams.z;
  p *= 1.0 - .18 * uBass;
  float radial = length(uv - vec2(.22, -.04));
  float wave = sin(radial * 9.0 - t * 5.0) * exp(-radial) * uKick;
  p += normalize(p + vec2(.001)) * wave * .075;
  float field = foldField(p, t + uMid * .12, seed, .31 + uParams.y * 1.14 + uChaos * .25);
  float bands = field * (2.8 + uParams.w * 2.8);
  float satin = cos(TAU * bands);
  float crest = pow(.5 + .5 * satin, 7.0 + uParams.w * 8.0);
  float hem = pow(.5 + .5 * sin(TAU * (bands * 2.0 + .11)), 11.0);
  float fine = pow(.5 + .5 * cos(TAU * (bands * 6.0 + .10 * sin(p.x * 14.0))), 9.0);
  vec2 slope = vec2(dFdx(field), dFdy(field)) * .45 * min(uResolution.x, uResolution.y);
  vec3 normal = normalize(vec3(slope * sin(bands * TAU) * 2.0, 1.0));
  float reflected = pow(max(0.0, dot(normal, normalize(vec3(.48, .53, .59)))), 9.0);
  float envelope = .45 + .40 * (1.0 - smoothstep(.1, 2.2, length(uv - vec2(.18,-.05))))
                 + .15 * sin(p.x * 2.1 + p.y * 2.0 + seed);
  float depth = noise(p * .85 + vec2(6.7, seed)) * .28 + .11;
  float level = depth + envelope * (.25 * crest + .33 * reflected + .095 * hem + .07 * fine);
  vec3 color = palette(level);
  color += palette(.79 + reflected * .17) * (crest * .67 + hem * .18 + fine * (.10 + uHigh * .24))
         * envelope * (.43 + uHeat * .62);
  color += palette(.46) * max(0.0, wave) * crest * .23;
  color *= .79 + .26 * exp(-abs(p.y) * .5);
  outColor = vec4(color, 1.0);
}
