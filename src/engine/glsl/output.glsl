uniform sampler2D uSource;
uniform sampler2D uOverlay;
uniform sampler2D uText;
uniform vec4 uOverlaySettings;
uniform float uOverlayRatio;
uniform float uOverlayAngle;
uniform float uTextRatio;
uniform float uHasOverlay;
uniform float uHasText;
uniform float uBlackout;
uniform float uSafe;
uniform float uClean;
uniform vec4 uGrade;
vec3 blendOverlay(vec3 color, sampler2D image, vec2 uv, float aspect, float scale) {
  uv.x *= uResolution.x / uResolution.y;
  uv = rotation(uOverlayAngle) * uv / scale;
  uv /= vec2(max(aspect,1.0),max(1.0/aspect,1.0));
  uv += .5;
  if (all(greaterThanEqual(uv,vec2(0))) && all(lessThanEqual(uv,vec2(1)))) {
    vec4 item = texture(image,uv);
    color = mix(color,linearColor(item.rgb),item.a*uOverlaySettings.w);
  }
  return color;
}
void main() {
  if (uBlackout > .5) { outColor = vec4(0,0,0,1); return; }
  vec3 color = texture(uSource,vUv).rgb;
  if (uClean < .5) {
    color *= exp2(uGrade.x);
    vec3 axis = normalize(vec3(1));
    float angle = uGrade.z * sin(uTime * .13) * 2.3;
    color = max(vec3(0), color*cos(angle)+cross(axis,color)*sin(angle)+axis*dot(axis,color)*(1.0-cos(angle)));
    color *= 1.0 - uGrade.y * smoothstep(.27,.75,length(vUv-.5));
    color = color / (1.0 + color * .46);
  }
  vec2 uv = vUv - uOverlaySettings.xy;
  if (uHasOverlay > .5) color = blendOverlay(color,uOverlay,uv,uOverlayRatio,uOverlaySettings.z);
  if (uHasText > .5) color = blendOverlay(color,uText,uv + vec2(0,uHasOverlay * uOverlaySettings.z*.7),uTextRatio,uOverlaySettings.z*.72);
  color *= uGrade.w;
  if (uSafe > .5 && uClean < .5) {
    float luma = dot(color,vec3(.2126,.7152,.0722));
    color *= 1.0 / (1.0 + max(0.0,luma-.56)*.6);
    color.r = min(color.r, max(color.b,color.g)*2.8 + .29);
  }
  float dither = (hash(gl_FragCoord.xy)-.5) / 255.0 * (1.0-step(uGrade.w, .001));
  outColor = vec4(pow(clamp(color,0.0,1.0),vec3(1.0/2.2)) + (uClean < .5 ? dither : 0.0),1.0);
}
