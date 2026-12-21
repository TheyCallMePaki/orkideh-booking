import { describe, it, expect } from 'vitest'
import { pickStaff } from '@/app/admin/hours/pick-staff'

const people = [
  { id: '11111111-1111-1111-1111-111111111111', name: 'الف' },
  { id: '22222222-2222-2222-2222-222222222222', name: 'ب' },
]

describe('pickStaff', () => {
  it('returns the matching person for a known id', () => {
    expect(pickStaff(people, '22222222-2222-2222-2222-222222222222')).toBe(people[1])
  })

  it('falls back to the first person for an unknown well-formed id', () => {
    expect(pickStaff(people, '00000000-0000-0000-0000-000000000000')).toBe(people[0])
  })

  it('falls back to the first person for a malformed id', () => {
    expect(pickStaff(people, 'not-a-uuid')).toBe(people[0])
  })

  it('falls back to the first person when no id is given', () => {
    expect(pickStaff(people, undefined)).toBe(people[0])
  })

  it('returns undefined when the list is empty', () => {
    expect(pickStaff([], undefined)).toBeUndefined()
    expect(pickStaff([], 'not-a-uuid')).toBeUndefined()
  })
})
