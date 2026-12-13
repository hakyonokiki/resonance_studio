uniform sampler2D uSource;
uniform sampler2D uSecond;
uniform sampler2D uPrevious;
uniform float uTrail;
uniform float uLayerMix;
uniform int uBlend;
uniform vec4 uTransform;
uniform vec4 uLens;
uniform vec4 uGrade;
uniform int uLensMode;
uniform float uSafe;
vec2 mirrored(vec2 p) { return 1.0 - abs(mod(p, 2.0) - 1.0); }
void main() {
  vec2 p = vUv - .5;
  float aspect = uResolution.x / uResolution.y;
  p.x *= aspect;
  float radius = length(p);
  float angle = atan(p.y,p.x);
  float fold = uTransform.x;
  if (fold >= 3.0) {
    float wedge = TAU / fold;
    angle = abs(mod(angle + wedge * .5, wedge) - wedge * .5);
  } else if (fold > .5) {
    angle = atan(fold > 1.5 ? abs(p.y) : p.y, abs(p.x));
  }
  angle += uTransform.z * radius * 1.8 + uTime * uLens.y * .16;
  p = radius * vec2(cos(angle), sin(angle));
  p.x /= aspect;
  float lens = uLens.x;
  float chroma = 0.0;
  if (uLensMode == 0) p *= 1.0 + radius * radius * lens * .77;
  if (uLensMode == 1) chroma = lens * .035;
  if (uLensMode == 2) p += vec2(sin(p.y*18.0),cos(p.x*17.0)) * lens * .059;
  if (uLensMode == 3) p.x += (hash(vec2(floor(vUv.y*19.0),floor(uTime*3.0)))-.5) * lens * mix(.2,.07,uSafe);
  if (uLensMode == 4) p *= vec2(1.0+lens*.85,1.0-lens*.34);
  if (uLensMode == 5) p.y += noise(vec2(p.x*12.0,p.y*3.0-uTime*.35)) * lens * .32;
  if (uLensMode == 6) p = mix(p, (floor(p*12.0)+.5)/12.0+sin(p*73.0)*.021, lens*.9);
  p.x += sin(floor(vUv.y * 24.0) * 13.3 + uTime * .63) * uTransform.w * .080;
  vec2 uv = mirrored((p+.5) * max(1.0,uTransform.y));
  vec3 color = texture(uSource, uv).rgb;
  if (chroma > 0.0) color.rb = vec2(texture(uSource, mirrored(uv + p * chroma)).r,
                                    texture(uSource, mirrored(uv - p * chroma)).b);
  if (uLayerMix > .0) {
    vec3 layer = texture(uSecond,uv).rgb;
    if (uBlend == 1) layer += color;
    if (uBlend == 2) layer = 1.0 - (1.0-min(color,1.0))*(1.0-min(layer,1.0));
    if (uBlend == 3) layer *= color;
    if (uBlend == 4) layer = abs(color - layer);
    color = mix(color,layer,uLayerMix);
  }
  if (uHeat > .01) {
    vec2 pixel = (3.0 + uHeat * 5.0) / uResolution;
    vec3 bloom = max(vec3(0),texture(uSource,uv+pixel).rgb-.16)
      + max(vec3(0),texture(uSource,uv-pixel).rgb-.16)
      + max(vec3(0),texture(uSource,uv+pixel*vec2(1,-1)).rgb-.16)
      + max(vec3(0),texture(uSource,uv+pixel*vec2(-1,1)).rgb-.16);
    color += bloom * uHeat * .16;
  }
  if (uTrail > .0001) {
    vec2 previousUv = rotation(-.0014) * (vUv-.5) / 1.003 + .5;
    vec3 previous = texture(uPrevious,previousUv).rgb;
    color = max(color * (1.0 - uTrail*.33), previous * uTrail);
  }
  outColor = vec4(clamp(color,0.0,6.0),1.0);
}
