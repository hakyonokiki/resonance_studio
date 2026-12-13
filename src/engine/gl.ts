import common from './glsl/common.glsl?raw';
import fullscreen from './glsl/fullscreen.vert?raw';

export function webgl(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false,
    stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL 2 is unavailable. Enable graphics acceleration or switch to a browser with WebGL 2 support.');
  return gl;
}

export class Program {
  readonly program: WebGLProgram;
  private locations = new Map<string, WebGLUniformLocation | null>();

  constructor(private gl: WebGL2RenderingContext, fragment: string, vertex = fullscreen) {
    const shader = (type: number, source: string) => {
      const item = gl.createShader(type)!;
      gl.shaderSource(item, source);
      gl.compileShader(item);
      if (!gl.getShaderParameter(item, gl.COMPILE_STATUS)) {
        const message = gl.getShaderInfoLog(item);
        gl.deleteShader(item);
        throw new Error(message || 'Unable to compile the shader.');
      }
      return item;
    };
    const vert = shader(gl.VERTEX_SHADER, vertex);
    let frag: WebGLShader | undefined;
    try {
      frag = shader(gl.FRAGMENT_SHADER, fragment.startsWith('#version') ? fragment : '#version 300 es\n' + common + '\n' + fragment);
      const program = gl.createProgram()!;
      gl.attachShader(program, vert);
      gl.attachShader(program, frag);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        const message = gl.getProgramInfoLog(program);
        gl.deleteProgram(program);
        throw new Error(message || 'Unable to link the shader.');
      }
      this.program = program;
    } finally {
      gl.deleteShader(vert);
      if (frag) gl.deleteShader(frag);
    }
  }

  private uniform(name: string) {
    if (!this.locations.has(name)) this.locations.set(name, this.gl.getUniformLocation(this.program, name));
    return this.locations.get(name) ?? null;
  }

  use() { this.gl.useProgram(this.program); }
  f(name: string, value: number) { this.gl.uniform1f(this.uniform(name), value); }
  i(name: string, value: number) { this.gl.uniform1i(this.uniform(name), value); }
  v2(name: string, x: number, y: number) { this.gl.uniform2f(this.uniform(name), x, y); }
  v4(name: string, x: number, y: number, z: number, w: number) { this.gl.uniform4f(this.uniform(name), x, y, z, w); }
  colors(value: Float32Array) { this.gl.uniform3fv(this.uniform('uPalette[0]'), value); }
  texture(name: string, texture: WebGLTexture, unit: number) {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(this.gl.TEXTURE_2D, texture);
    this.i(name, unit);
  }
  dispose() { this.gl.deleteProgram(this.program); }
}

export function texture(gl: WebGL2RenderingContext, tiling = false, linear = true) {
  const item = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, item);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, tiling ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, tiling ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  return item;
}

export class Target {
  readonly frame: WebGLFramebuffer;
  readonly texture: WebGLTexture;

  constructor(private gl: WebGL2RenderingContext, readonly width: number, readonly height: number,
    hdr: boolean, tiling = false, linear = true) {
    this.frame = gl.createFramebuffer()!;
    this.texture = texture(gl, tiling, linear);
    gl.texImage2D(gl.TEXTURE_2D, 0, hdr ? gl.RGBA16F : gl.RGBA8, width, height, 0,
      gl.RGBA, hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    this.bind();
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      this.dispose();
      throw new Error('The GPU could not allocate a render target. Try a lower quality setting.');
    }
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  bind() {
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, this.frame);
    this.gl.viewport(0, 0, this.width, this.height);
  }

  dispose() {
    this.gl.deleteTexture(this.texture);
    this.gl.deleteFramebuffer(this.frame);
  }
}

export function upload(gl: WebGL2RenderingContext, target: WebGLTexture, source: TexImageSource) {
  gl.bindTexture(gl.TEXTURE_2D, target);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
}

export const colorValues = (colors: string[]) => new Float32Array(colors.flatMap(color =>
  [1, 3, 5].map(offset => (parseInt(color.slice(offset, offset + 2), 16) / 255) ** 2.2)));
