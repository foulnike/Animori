type Color = readonly [number, number, number]
export type InkPalette = readonly [Color, Color, Color]

const VORTICES = [
  [0.09, 0.52, 0.107, 0.56, 0.043],
  [0.33, 0.47, 0.147, 0.61, -0.048],
  [0.61, 0.53, 0.157, 0.59, 0.049],
  [0.88, 0.44, 0.128, 0.57, -0.044],
] as const
const CHANNELS = [0, 1, 2] as const

// Два пигмента движутся в общем поле. Расчёт ведётся на сетке меньшего размера,
// чем баннер, чтобы отрисовка не зависела от разрешения монитора.
export function createInkFlow(width: number, height: number) {
  const padding = Math.max(2, Math.round(height * 0.14))
  const gridHeight = height + 2 * padding
  const size = width * gridHeight
  const firstVisible = padding * width
  const lastVisible = firstVisible + width * height
  let ink = new Float32Array(size)
  let mist = new Float32Array(size)
  let nextInk = new Float32Array(size)
  let nextMist = new Float32Array(size)
  const flowX = new Float32Array(size)
  const flowY = new Float32Array(size)
  const grain = new Float32Array(width * height)
  let phase = 100

  for (const [centerX, centerY, spanX, spanY, turn] of VORTICES) {
    const radiusX = spanX * width
    const radiusY = spanY * height
    for (let y = 0; y < gridHeight; y++) {
      const dy = (y - padding - centerY * height) / radiusY
      for (let x = 0; x < width; x++) {
        const dx = (x - centerX * width) / radiusX
        const spin = turn * Math.exp(-(dx * dx + dy * dy))
        const index = y * width + x
        flowX[index] = flowX[index]! - dy * spin * radiusX
        flowY[index] = flowY[index]! + dx * spin * radiusY
      }
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      grain[y * width + x] = Math.sin(x * 73.11 + y * 31.32) * 0.025
    }
  }

  function sample(field: Float32Array, index: number, mixX: number, mixY: number): number {
    // В advance координаты зажаты так, чтобы у точки были правый и нижний соседи.
    const topLeft = field[index]!
    const bottomLeft = field[index + width]!
    const top = topLeft + (field[index + 1]! - topLeft) * mixX
    const bottom = bottomLeft + (field[index + width + 1]! - bottomLeft) * mixX
    return top + (bottom - top) * mixY
  }

  function feedEdges(): void {
    // Впуск с обеих сторон лежит за пределами видимого кадра.
    for (let x = 0; x < width; x++) {
      const position = (2 * Math.PI * x) / width
      const upper = 0.28 + 0.88 * (0.5 + 0.5 * Math.sin(position * 2 - phase * 0.021)) ** 2
      const lower = 0.24 + 0.85 * (0.5 + 0.5 * Math.cos(position * 2 + phase * 0.018)) ** 2
      for (let row = 0; row < padding; row++) {
        ink[row * width + x] = upper
        mist[lastVisible + row * width + x] = lower
      }
    }
  }

  function advance(): void {
    phase++
    const breathing = 0.86 + 0.13 * Math.sin(phase * 0.012)
    const drift = 0.0012 + 0.00055 * Math.sin(phase * 0.018)
    // Идём назад вдоль потока и берём пигмент из предыдущего кадра.
    for (let y = 0; y < gridHeight; y++) {
      const inward = padding + 0.5 * height - y
      const currentX = width * drift + (width / height) * inward * 0.0025
      const currentY = inward * 0.017
      for (let x = 0; x < width; x++) {
        const index = y * width + x
        const fromX = Math.max(0, Math.min(width - 1.001, x - currentX - flowX[index]! * breathing))
        const fromY = Math.max(
          0,
          Math.min(gridHeight - 1.001, y - currentY - flowY[index]! * breathing),
        )
        const left = Math.floor(fromX)
        const top = Math.floor(fromY)
        const source = top * width + left
        nextInk[index] = sample(ink, source, fromX - left, fromY - top) * 0.988
        nextMist[index] = sample(mist, source, fromX - left, fromY - top) * 0.986
      }
    }

    const previousInk = ink
    const previousMist = mist
    ink = nextInk
    mist = nextMist
    nextInk = previousInk
    nextMist = previousMist

    feedEdges()
  }

  function paint(pixels: Uint8ClampedArray, [first, second, rim]: InkPalette): void {
    for (let i = firstVisible, pixel = 0; i < lastVisible; i++, pixel += 4) {
      const mistValue = mist[i]!
      const total = ink[i]! + mistValue
      const blend = mistValue / Math.max(0.001, total)
      const right = i % width === width - 1 ? i : i + 1
      const below = i + width
      const edge =
        Math.abs(total - ink[right]! - mist[right]!) + Math.abs(total - ink[below]! - mist[below]!)
      const sheen = Math.min(0.36, Math.max(0, edge * 1.06 + 0.05 + grain[i - firstVisible]!))
      for (const channel of CHANNELS) {
        const pigment = first[channel] + (second[channel] - first[channel]) * blend
        pixels[pixel + channel] = pigment + (rim[channel] - pigment) * sheen
      }
      pixels[pixel + 3] = (220 * total) / (0.42 + total)
    }
  }

  return { advance, paint }
}
