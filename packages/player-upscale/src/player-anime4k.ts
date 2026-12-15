import { CNNx2M } from 'anime4k-webgpu'

import type { UpscaleRenderer } from './player-upscale'

const PRESENT = `
struct Vertex {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> Vertex {
  let uv = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return Vertex(vec4f(uv * vec2f(2, -2) + vec2f(-1, 1), 0, 1), uv);
}

@group(0) @binding(0) var frame: texture_2d<f32>;
@group(0) @binding(1) var linearSampler: sampler;

@fragment
fn fragment(vertex: Vertex) -> @location(0) vec4f {
  return vec4f(textureSample(frame, linearSampler, vertex.uv).rgb, 1);
}
`

export async function makeAnime4k(
  canvas: HTMLCanvasElement,
  failed: (failure: unknown) => void,
): Promise<UpscaleRenderer> {
  const gpu = navigator.gpu
  const adapter = await gpu?.requestAdapter({ powerPreference: 'high-performance' })
  if (!gpu || !adapter || adapter.info?.isFallbackAdapter) {
    throw new Error('Видеокарта с WebGPU недоступна')
  }
  const device = await adapter.requestDevice()
  const context = canvas.getContext('webgpu')
  if (!context) {
    device.destroy()
    throw new Error('Не удалось создать контекст WebGPU')
  }

  const format = gpu.getPreferredCanvasFormat()
  context.configure({ device, format, alphaMode: 'opaque' })
  const module = device.createShaderModule({ code: PRESENT })
  const display = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'vertex' },
    fragment: { module, entryPoint: 'fragment', targets: [{ format }] },
  })
  const sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear' })
  let image: { input: GPUTexture; model: CNNx2M; binding: GPUBindGroup } | undefined
  let stopped = false

  function releaseImage(): void {
    if (!image) return
    const textures = new Set([
      image.input,
      ...image.model.pipelines.map((pass) => pass.getOutputTexture()),
    ])
    for (const texture of textures) texture.destroy()
    image = undefined
  }

  device.addEventListener('uncapturederror', (event) => {
    if (!stopped) failed(event.error)
  })
  void device.lost.then((info) => {
    if (!stopped) failed(new Error(info.message || 'Устройство WebGPU отключилось'))
  })

  return {
    draw(video) {
      const { videoWidth: width, videoHeight: height } = video
      if (!image || image.input.width !== width || image.input.height !== height) {
        releaseImage()
        const input = device.createTexture({
          size: { width, height },
          format: 'rgba8unorm',
          usage:
            GPUTextureUsage.TEXTURE_BINDING |
            GPUTextureUsage.COPY_DST |
            GPUTextureUsage.RENDER_ATTACHMENT,
        })
        const model = new CNNx2M({ device, inputTexture: input })
        const binding = device.createBindGroup({
          layout: display.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: model.getOutputTexture().createView() },
            { binding: 1, resource: sampler },
          ],
        })
        image = { input, model, binding }
      }

      device.queue.copyExternalImageToTexture(
        { source: video },
        { texture: image.input },
        { width, height },
      )
      const encoder = device.createCommandEncoder()
      image.model.pass(encoder)
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          { view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' },
        ],
      })
      pass.setPipeline(display)
      pass.setBindGroup(0, image.binding)
      pass.draw(3)
      pass.end()
      device.queue.submit([encoder.finish()])
    },
    stop() {
      stopped = true
      releaseImage()
      context.unconfigure()
      device.destroy()
    },
  }
}
