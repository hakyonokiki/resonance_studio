uniform sampler2D uSimulation;
uniform float uInject;
uniform float uReset;
void main() {
  vec2 d = 1.0 / uResolution;
  vec2 state = texture(uSimulation, vUv).rg;
  if (uReset > .5) {
    vec2 cell = fract(vUv * 8.0) - .5;
    vec2 id = floor(vUv * 8.0) + uSeed;
    float angle = hash(id) * TAU;
    cell = rotation(angle) * (cell + .21 * vec2(sin(angle),cos(angle)));
    float seed = (1.0 - smoothstep(.024, .079, length(cell * vec2(.57, 1.5)))) * step(.30, hash(id + 12.0));
    state = vec2(1.0 - .66 * seed, .86 * seed);
  } else {
    vec2 laplacian = -state;
    laplacian += .2 * (texture(uSimulation, vUv + vec2(d.x,0)).rg + texture(uSimulation, vUv - vec2(d.x,0)).rg
               + texture(uSimulation, vUv + vec2(0,d.y)).rg + texture(uSimulation, vUv - vec2(0,d.y)).rg);
    laplacian += .05 * (texture(uSimulation, vUv + d).rg + texture(uSimulation, vUv - d).rg
               + texture(uSimulation, vUv + vec2(d.x,-d.y)).rg + texture(uSimulation, vUv + vec2(-d.x,d.y)).rg);
    float mixRate = state.x * state.y * state.y;
    state += laplacian * vec2(1.0, .5) * uParams.z
      + vec2(-mixRate + uParams.x * (1.0 - state.x), mixRate - (uParams.y + uParams.x) * state.y);
    vec2 injection = vec2(.28 + .44 * hash(vec2(uInject + uSeed, 1)), .22 + .56 * hash(vec2(uInject, uSeed + 6.0)));
    float spot = (1.0 - smoothstep(.007, .023, distance(vUv,injection))) * step(.5,uInject);
    state = mix(state, vec2(.28, .71), spot);
  }
  outColor = vec4(clamp(state,0.0,1.0), 0.0, 1.0);
}
