import { describe, it, expect } from 'vitest'
import { parseClinicForm } from '@/app/admin/clinic/parse-clinic'
import { FormError } from '@/lib/admin-forms'

function form(entries: Record<string, string>) {
  const fd = new FormData()
  for (const [k, v] of Object.entries(entries)) fd.set(k, v)
  return fd
}

const full = { name: 'ارکیده', phone: '021 1234 5678', instagram: 'orkideh.clinic', address: 'تهران، ولیعصر' }

describe('parseClinicForm', () => {
  it('returns all four fields for a complete form', () => {
    expect(parseClinicForm(form(full))).toEqual(full)
  })

  it('stores null for every blank optional field', () => {
    expect(parseClinicForm(form({ name: 'ارکیده', phone: ' ', instagram: '', address: '' })))
      .toEqual({ name: 'ارکیده', phone: null, instagram: null, address: null })
    expect(parseClinicForm(form({ name: 'ارکیده' })))
      .toEqual({ name: 'ارکیده', phone: null, instagram: null, address: null })
  })

  it('refuses a blank name with a FormError', () => {
    expect(() => parseClinicForm(form({ ...full, name: '  ' }))).toThrow(FormError)
  })

  it('refuses a 121-character name and a 201-character address', () => {
    expect(() => parseClinicForm(form({ ...full, name: 'x'.repeat(121) }))).toThrow('متن طولانی‌تر از حد مجاز است')
    expect(() => parseClinicForm(form({ ...full, address: 'x'.repeat(201) }))).toThrow('متن طولانی‌تر از حد مجاز است')
  })

  it('normalises Persian and Arabic-Indic digits in the phone to Latin', () => {
    expect(parseClinicForm(form({ ...full, phone: '۰۲۱ ۱۲۳۴ ٥٦٧٨' })).phone).toBe('021 1234 5678')
  })

  it('refuses letters in the phone and a phone over 20 characters', () => {
    expect(() => parseClinicForm(form({ ...full, phone: '021 abc' }))).toThrow('شماره تلفن نامعتبر است')
    expect(() => parseClinicForm(form({ ...full, phone: '1'.repeat(21) }))).toThrow(FormError)
  })

  it('refuses a phone with no digit in it, which would render as a dead tel: link', () => {
    for (const phone of ['+', '---', '( )']) {
      expect(() => parseClinicForm(form({ ...full, phone })), phone).toThrow('شماره تلفن نامعتبر است')
    }
  })

  it('strips a leading @ from the Instagram handle', () => {
    expect(parseClinicForm(form({ ...full, instagram: '@orkideh.clinic' })).instagram).toBe('orkideh.clinic')
  })

  it('refuses a handle with a space, a Persian letter, or over 30 characters', () => {
    expect(() => parseClinicForm(form({ ...full, instagram: 'or kideh' }))).toThrow('نام کاربری اینستاگرام نامعتبر است')
    expect(() => parseClinicForm(form({ ...full, instagram: 'ارکیده' }))).toThrow('نام کاربری اینستاگرام نامعتبر است')
    expect(() => parseClinicForm(form({ ...full, instagram: 'a'.repeat(31) }))).toThrow(FormError)
  })

  it('never returns a Persian digit — in any field, the address renders in the public footer', () => {
    const parsed = parseClinicForm(form({ ...full, name: 'ارکیده ۲', phone: '۰۹۱۲', address: 'پلاک ۱۲' }))
    expect(parsed.phone).toBe('0912')
    expect(parsed.address).toBe('پلاک 12')
    expect(parsed.name).toBe('ارکیده 2')
    expect(JSON.stringify(parsed)).not.toMatch(/[۰-۹٠-٩]/)
  })
})
