import { describe, expect, it } from 'vitest'
import { fetchPendingApprovals, submitDecision, type ApprovalClient } from './approvalsApi'

const item = {
  run_id: 'r1', case_id: 'c1', objective: 'Prepare claim', action_id: 'a1',
  action_type: 'claim_prepare', is_simulated: true, case_context: 'Cannot stand',
}

describe('approvals api', () => {
  it('returns valid pending items and drops malformed ones', async () => {
    const client = { getJson: async () => [item, { run_id: 5 }, null] } as unknown as ApprovalClient
    expect(await fetchPendingApprovals(client)).toEqual([item])
  })
  it('throws on a non-list response', async () => {
    const client = { getJson: async () => ({}) } as unknown as ApprovalClient
    await expect(fetchPendingApprovals(client)).rejects.toThrow()
  })
  it('sends the action id with the decision and the approver name', async () => {
    let seen: { path: string; body: unknown } | null = null
    const client = {
      postJson: async (path: string, body: unknown) => { seen = { path, body }; return {} },
    } as unknown as ApprovalClient
    await submitDecision(item, true, '  Asha ', client)
    expect(seen).toEqual({
      path: '/api/v1/agent/runs/r1/approval',
      body: { action_id: 'a1', approved: true, approver_label: 'Asha' },
    })
  })
  it('refuses a decision without a name and sends nothing', async () => {
    let called = false
    const client = { postJson: async () => { called = true } } as unknown as ApprovalClient
    await expect(submitDecision(item, false, '   ', client)).rejects.toBeInstanceOf(RangeError)
    expect(called).toBe(false)
  })
})
