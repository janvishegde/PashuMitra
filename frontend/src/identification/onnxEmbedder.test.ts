import { describe, expect, it } from 'vitest'
import { INPUT_SIZE, l2Normalise, toChw } from './onnxEmbedder'

describe('onnx preprocessing', () => {
  it('normalises pixels to CHW with ImageNet mean/std', () => {
    const rgba = new Uint8ClampedArray(INPUT_SIZE * INPUT_SIZE * 4).fill(255)
    const t = toChw(rgba)
    expect(t).toHaveLength(3 * INPUT_SIZE * INPUT_SIZE)
    expect(t[0]).toBeCloseTo((1 - 0.485) / 0.229, 4)
    expect(t[INPUT_SIZE * INPUT_SIZE]).toBeCloseTo((1 - 0.456) / 0.224, 4)
  })
  it('L2-normalises vectors', () => {
    const v = l2Normalise([3, 4])
    expect(v[0]).toBeCloseTo(0.6)
    expect(Math.hypot(...v)).toBeCloseTo(1)
    expect(l2Normalise([0, 0])).toEqual([0, 0])
  })
})
