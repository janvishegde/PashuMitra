import { describe, expect, it } from 'vitest'
import openapiRaw from '../../../contracts/openapi.json?raw'
import consumesRaw from '../../../contracts/frontend-consumes.json?raw'

// Contract test (BL-11.10): every field the frontend reads must exist in the backend's
// published API schema (contracts/openapi.json), and must really appear in the source file
// that reads it, so the manifest cannot drift from the code.
const sources = import.meta.glob('../**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>
const readSource = (repoPath: string): string => {
  const key = repoPath.replace('frontend/src/', '../')
  const text = sources[key]
  if (text === undefined) throw new Error(`source file not found: ${repoPath}`)
  return text
}

type Schema = {
  $ref?: string
  anyOf?: Schema[]
  type?: string
  properties?: Record<string, Schema>
  items?: Schema
  additionalProperties?: Schema
}
const spec = JSON.parse(openapiRaw) as {
  paths: Record<string, Record<string, { responses: Record<string, { content?: Record<string, { schema: Schema }> }> }>>
  components: { schemas: Record<string, Schema> }
}
interface Consumer {
  method: string
  path: string
  status: string
  file: string
  fields?: string[]
  itemFile?: string
  items?: boolean
  itemsOf?: string
  itemFields?: string[]
  mapOf?: string
}
const consumers = (JSON.parse(consumesRaw) as { consumers: Consumer[] }).consumers

function resolve(s: Schema): Schema {
  let cur = s
  while (cur.$ref) cur = spec.components.schemas[cur.$ref.split('/').pop() as string]
  if (cur.anyOf) {
    const real = cur.anyOf.filter((o) => o.type !== 'null')
    return real.length ? resolve(real[0]) : {}
  }
  return cur
}
const responseSchema = (c: Consumer) =>
  resolve(spec.paths[c.path][c.method].responses[c.status].content!['application/json'].schema)

describe('API contract', () => {
  it('lists consumers', () => expect(consumers.length).toBeGreaterThan(15))

  for (const c of consumers) {
    it(`${c.method.toUpperCase()} ${c.path}: fields exist in the schema`, () => {
      expect(spec.paths[c.path]?.[c.method], 'endpoint exists').toBeTruthy()
      let schema = responseSchema(c)
      if (c.mapOf) {
        expect(resolve(schema.additionalProperties ?? {}).type).toBe(c.mapOf)
        return
      }
      if (c.items) {
        expect(schema.type).toBe('array')
        schema = resolve(schema.items as Schema)
      }
      const props = Object.keys(schema.properties ?? {})
      expect(props.length, 'response is typed').toBeGreaterThan(0)
      for (const f of c.fields ?? []) expect(props, `field ${f}`).toContain(f)
      if (c.itemsOf) {
        const itemProps = Object.keys(resolve((schema.properties as Record<string, Schema>)[c.itemsOf].items as Schema).properties ?? {})
        for (const f of c.itemFields ?? []) expect(itemProps, `${c.itemsOf}[].${f}`).toContain(f)
      }
    })

    it(`${c.method.toUpperCase()} ${c.path}: ${c.file} really reads these fields`, () => {
      const reads = (file: string, names: string[]) => {
        const source = readSource(file)
        for (const f of names) {
          expect(new RegExp(`\\b${f}\\b`).test(source), `${f} in ${file}`).toBe(true)
        }
      }
      reads(c.file, c.fields ?? [])
      reads(c.itemFile ?? c.file, c.itemFields ?? [])
    })
  }
})
