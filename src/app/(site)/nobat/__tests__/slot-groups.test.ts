import { describe, it, expect } from 'vitest'
import { groupSlots } from '../slot-groups'

describe('groupSlots', () => {
  it('keeps a morning-only day as one group', () => {
    expect(groupSlots([540, 600, 660])).toEqual([{ key: 'morning', label: 'صبح', slots: [540, 600, 660] }])
  })
  it('splits at 12:00 and 14:00, in order', () => {
    expect(groupSlots([540, 719, 720, 839, 840, 1000]).map((g) => [g.label, g.slots])).toEqual([
      ['صبح', [540, 719]], ['ظهر', [720, 839]], ['عصر', [840, 1000]],
    ])
  })
  it('drops empty groups', () => {
    expect(groupSlots([900]).map((g) => g.key)).toEqual(['evening'])
    expect(groupSlots([])).toEqual([])
  })
})
