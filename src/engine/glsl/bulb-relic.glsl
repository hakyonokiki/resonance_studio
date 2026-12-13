float bulb(vec3 p, float power) {
  vec3 z = p;
  float derivative = 1.0;
  float radius = 0.0;
  for (int iteration = 0; iteration < 7; iteration++) {
    radius = length(z);
    if (radius > 2.4) break;
    float safe = max(radius, 1e-5);
    float theta = acos(clamp(z.z / safe, -1.0, 1.0)) * power;
    float phi = atan(z.y, z.x) * power;
    derivative = pow(safe, power - 1.0) * power * derivative + 1.0;
    float radial = pow(safe, power);
    z = radial * vec3(sin(theta) * cos(phi), sin(theta) * sin(phi), cos(theta)) + p;
  }
  return .5 * log(max(radius, 1e-5)) * radius / derivative;
}
void main() {
  vec2 p = coordinates();
  float power = clamp(uParams.x + .26 * uAccent, 6.0, 10.1);
  float time = uTime * .15 + uSeed * .0107;
  vec3 origin = vec3(cos(time) * 3.05, .24 + uParams.y, sin(time) * 3.05);
  vec3 forward = normalize(-origin);
  vec3 right = normalize(cross(forward, vec3(0,1,0)));
  vec3 up = cross(right, forward);
  vec3 ray = normalize(forward * (2.0 * uParams.z + .22 * uBass) + p.x * right + p.y * up);
  float b = dot(origin, ray);
  float discriminant = b * b - dot(origin, origin) + 1.42 * 1.42;
  vec3 color = palette(.16 + .10 * exp(-dot(p,p) * 1.3));
  if (discriminant > 0.0) {
    float depth = max(0.0, -b - sqrt(discriminant));
    float farDepth = -b + sqrt(discriminant);
    vec3 surface = origin + ray * depth;
    float epsilon = mix(.0032, .0013, uQuality);
    bool hit = false;
    for (int step = 0; step < 104; step++) {
      if (step > int(mix(43.0, 103.0, uQuality)) || depth > farDepth) break;
      surface = origin + ray * depth;
      float distance = bulb(surface, power);
      if (distance < epsilon) { hit = true; break; }
      depth += max(distance * .83, epsilon * .5);
    }
    if (hit) {
      vec2 e = vec2(epsilon * 1.7, 0.0);
      vec3 normal = normalize(vec3(bulb(surface + e.xyy, power) - bulb(surface - e.xyy, power),
        bulb(surface + e.yxy, power) - bulb(surface - e.yxy, power),
        bulb(surface + e.yyx, power) - bulb(surface - e.yyx, power)) + vec3(1e-6));
      vec3 light = normalize(right * -.56 + up * .78 - forward * .55);
      float diffuse = max(dot(normal, light), 0.0);
      float rim = pow(1.0 - max(dot(-ray, normal), 0.0), 2.8);
      float cavity = clamp(bulb(surface + normal * .105, power) / .094, .14, 1.0);
      float shadow = clamp(bulb(surface + light * .18 + normal * .01, power) * 9.0, .22, 1.0);
      float gloss = pow(max(0.0, dot(normal, normalize(light - ray))), mix(58.0, 9.0, uParams.w));
      float tint = .47 + .13 * sin(surface.y * 5.0 + uSeed) + .13 * uMid;
      color = palette(tint) * (.21 + diffuse * shadow * 1.12) * cavity;
      color += palette(.84) * (rim * .56 + gloss * (.40 + uHigh * .3))
        * (.55 + cavity * .45) * (.70 + uHeat * .55);
      color += palette(.65) * uKick * .13 * rim;
    }
  }
  outColor = vec4(color, 1.0);
}
