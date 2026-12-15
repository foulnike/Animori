const UPSCALE_LIMITS = [1080, 1440, 2160] as const
export type UpscaleLimit = (typeof UPSCALE_LIMITS)[number]
export type UpscaleEngine = 'webgl' | 'anime4k'

export interface UpscaleRenderer {
  draw(video: HTMLVideoElement, resized: boolean): void
  stop(): void
}

export function qualityHeights(native: readonly number[]): number[] {
  const heights = new Set(native)
  for (const limit of UPSCALE_LIMITS) {
    if (native.some((height) => height > 0 && height < limit)) heights.add(limit)
  }
  return [...heights].sort((a, b) => b - a)
}

export function upscaleLimitFor(target: number, source: number): UpscaleLimit | null {
  if (source <= 0 || source >= target) return null
  return UPSCALE_LIMITS.find((limit) => limit === target) ?? null
}

// Бикубическая интерполяция Catmull–Rom и усиление контуров в одном проходе.
const VERTEX = `#version 300 es
out vec2 uv;
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  uv = vec2(corner.x, 1.0 - corner.y);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D frame;
in vec2 uv;
out vec4 color;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

vec4 cubicWeights(float f) {
  float f2 = f * f;
  float f3 = f2 * f;
  return vec4(-0.5 * f + f2 - 0.5 * f3,
              1.0 - 2.5 * f2 + 1.5 * f3,
              0.5 * f + 2.0 * f2 - 1.5 * f3,
              -0.5 * f2 + 0.5 * f3);
}

vec3 sampleRow(vec3 x, float y, vec3 weight) {
  return texture(frame, vec2(x.x, y)).rgb * weight.x
       + texture(frame, vec2(x.y, y)).rgb * weight.y
       + texture(frame, vec2(x.z, y)).rgb * weight.z;
}

vec3 bicubic(vec2 px) {
  vec2 position = uv / px - 0.5;
  vec2 pixel = floor(position);
  vec2 fraction = fract(position);
  vec4 wx = cubicWeights(fraction.x);
  vec4 wy = cubicWeights(fraction.y);
  // Соседние центральные отсчёты объединяем аппаратной линейной выборкой.
  vec2 middle = vec2(wx.y + wx.z, wy.y + wy.z);
  vec2 center = (pixel + vec2(wx.z, wy.z) / middle + 0.5) * px;
  vec2 start = (pixel - 0.5) * px;
  vec2 end = (pixel + 2.5) * px;
  vec3 xs = vec3(start.x, center.x, end.x);
  vec3 horizontal = vec3(wx.x, middle.x, wx.w);
  return sampleRow(xs, start.y, horizontal) * wy.x
       + sampleRow(xs, center.y, horizontal) * middle.y
       + sampleRow(xs, end.y, horizontal) * wy.w;
}

float luma(vec2 offset) { return dot(texture(frame, uv + offset).rgb, LUMA); }
void main() {
  vec2 px = 1.0 / vec2(textureSize(frame, 0));
  float center = luma(vec2(0.0));
  float left = luma(vec2(-px.x, 0.0));
  float right = luma(vec2(px.x, 0.0));
  float up = luma(vec2(0.0, -px.y));
  float down = luma(vec2(0.0, px.y));
  float lo = min(center, min(min(left, right), min(up, down)));
  float hi = max(center, max(max(left, right), max(up, down)));
  vec3 base = bicubic(px);
  float baseLuma = dot(base, LUMA);
  float strength = smoothstep(0.025, 0.15, hi - lo) * 0.88;
  float enhanced = clamp(baseLuma + (center - (left + right + up + down) * 0.25) * strength, lo, hi);
  color = vec4(clamp(base + vec3(enhanced - baseLuma), 0.0, 1.0), 1.0);
}`

export function upscaleSize(
  sourceWidth: number,
  sourceHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  limit: UpscaleLimit,
): { width: number; height: number } | null {
  if (sourceWidth <= 0 || sourceHeight <= 0) return null
  const scale = Math.min(
    viewportWidth / sourceWidth,
    viewportHeight / sourceHeight,
    (limit * 16) / 9 / sourceWidth,
    limit / sourceHeight,
  )
  if (scale <= 1) return null
  return { width: Math.floor(sourceWidth * scale), height: Math.floor(sourceHeight * scale) }
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type)
  if (!shader) throw new Error('Видеодрайвер не создал шейдер')
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader
  const error = gl.getShaderInfoLog(shader)
  gl.deleteShader(shader)
  throw new Error(error ?? 'Не удалось скомпилировать шейдер')
}

function webglRenderer(canvas: HTMLCanvasElement): UpscaleRenderer {
  const context = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    failIfMajorPerformanceCaveat: true,
    powerPreference: 'high-performance',
  })
  if (!context) throw new Error('WebGL 2 с аппаратным ускорением недоступен')
  const gl = context

  const program = gl.createProgram()
  const texture = gl.createTexture()
  if (!program || !texture) throw new Error('Не удалось создать ресурсы видеодрайвера')
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX)
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT)
  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  gl.linkProgram(program)
  gl.deleteShader(vertex)
  gl.deleteShader(fragment)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? 'Не удалось собрать программу обработки')
  }
  gl.useProgram(program)
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

  return {
    draw(video, resized) {
      if (resized) gl.viewport(0, 0, canvas.width, canvas.height)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      if (
        (resized || !canvas.hasAttribute('data-upscale-ready')) &&
        gl.getError() !== gl.NO_ERROR
      ) {
        throw new Error('WebGL не смог обработать кадр')
      }
    },
    stop() {
      gl.deleteTexture(texture)
      gl.deleteProgram(program)
    },
  }
}

export function attachUpscale(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  limit: UpscaleLimit,
  failed: (error: unknown) => void,
  renderer?: UpscaleRenderer,
): () => void {
  if (!video.requestVideoFrameCallback) throw new Error('WebView не предоставляет кадры видео')
  const output = renderer ?? webglRenderer(canvas)
  let running = true
  let frame = 0
  let lastFrame: number | undefined
  let examined = 0
  let missed = 0
  let droppedAtStart: number | undefined
  let viewportWidth = 0
  let viewportHeight = 0

  function invalidate(): void {
    canvas.removeAttribute('data-upscale-ready')
    resetMeasurement()
  }

  function draw(): boolean {
    if (!running || document.hidden || video.seeking || video.readyState < 2) {
      invalidate()
      return false
    }

    const sourceWidth = video.videoWidth
    const sourceHeight = video.videoHeight
    const size = upscaleSize(sourceWidth, sourceHeight, viewportWidth, viewportHeight, limit)
    if (!size) {
      invalidate()
      return false
    }
    const resized = canvas.width !== size.width || canvas.height !== size.height
    if (resized) {
      canvas.width = size.width
      canvas.height = size.height
    }
    output.draw(video, resized)
    if (!canvas.hasAttribute('data-upscale-ready')) canvas.setAttribute('data-upscale-ready', '')
    return true
  }

  function measure(presentedFrames: number): void {
    const dropped = video.getVideoPlaybackQuality?.().droppedVideoFrames
    if (lastFrame !== undefined) {
      const gap = presentedFrames - lastFrame
      examined += gap
      missed += Math.max(0, gap - 1)
    }
    lastFrame = presentedFrames
    droppedAtStart ??= dropped
    if (examined < 90) return
    const droppedDuring =
      dropped === undefined || droppedAtStart === undefined ? 0 : dropped - droppedAtStart
    if (Math.max(missed, droppedDuring) / examined > 0.08) {
      throw new Error('Обработка пропускает слишком много кадров')
    }
    examined = 0
    missed = 0
    droppedAtStart = dropped
  }

  function fail(error: unknown): void {
    if (!running) return
    stop()
    failed(error)
  }

  function refresh(): void {
    try {
      draw()
    } catch (error) {
      fail(error)
    }
  }

  function resize(): void {
    const density = window.devicePixelRatio || 1
    viewportWidth = canvas.clientWidth * density
    viewportHeight = canvas.clientHeight * density
    refresh()
  }

  function render(_now: number, metadata: VideoFrameCallbackMetadata): void {
    try {
      if (draw() && !video.paused) measure(metadata.presentedFrames)
      if (running) frame = video.requestVideoFrameCallback(render)
    } catch (error) {
      fail(error)
    }
  }

  function loseContext(): void {
    fail(new Error('Контекст WebGL потерян'))
  }

  const observer = new ResizeObserver(resize)
  const refreshEvents = ['loadeddata', 'seeked', 'resize'] as const
  const clearEvents = ['emptied', 'seeking'] as const

  function resetMeasurement(): void {
    lastFrame = undefined
    examined = 0
    missed = 0
    droppedAtStart = undefined
  }

  function stop(): void {
    if (!running) return
    running = false
    video.cancelVideoFrameCallback(frame)
    observer.disconnect()
    window.removeEventListener('resize', resize)
    document.removeEventListener('visibilitychange', refresh)
    canvas.removeEventListener('webglcontextlost', loseContext)
    for (const event of refreshEvents) video.removeEventListener(event, refresh)
    for (const event of clearEvents) video.removeEventListener(event, invalidate)
    video.removeEventListener('pause', resetMeasurement)
    output.stop()
    canvas.removeAttribute('data-upscale-ready')
  }

  observer.observe(canvas)
  window.addEventListener('resize', resize)
  document.addEventListener('visibilitychange', refresh)
  canvas.addEventListener('webglcontextlost', loseContext)
  for (const event of refreshEvents) video.addEventListener(event, refresh)
  for (const event of clearEvents) video.addEventListener(event, invalidate)
  video.addEventListener('pause', resetMeasurement)
  frame = video.requestVideoFrameCallback(render)
  resize()
  return stop
}
