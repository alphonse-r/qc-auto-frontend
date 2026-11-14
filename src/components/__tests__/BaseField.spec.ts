import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import BaseField from '@/components/base/BaseField.vue'

describe('BaseField', () => {
  it('relie le libellé au champ', () => {
    const wrapper = mount(BaseField, { props: { modelValue: '', label: 'E-mail' } })
    const input = wrapper.find('input')
    expect(wrapper.find('label').attributes('for')).toBe(input.attributes('id'))
    expect(input.attributes('aria-describedby')).toBeUndefined()
    expect(input.attributes('aria-invalid')).toBeUndefined()
  })

  it("annonce l'aide et l'erreur, et marque le champ en erreur", () => {
    const wrapper = mount(BaseField, {
      props: {
        modelValue: '',
        label: 'E-mail',
        help: 'Votre e-mail de travail.',
        error: 'Indiquez votre e-mail.',
      },
    })
    const input = wrapper.find('input')
    const ids = input.attributes('aria-describedby')!.split(' ')
    expect(ids).toHaveLength(2)
    expect(ids.map((id) => wrapper.find(`#${CSS.escape(id)}`).text())).toEqual([
      'Votre e-mail de travail.',
      'Indiquez votre e-mail.',
    ])
    expect(input.attributes('aria-invalid')).toBe('true')
  })

  it('renvoie la saisie (v-model)', async () => {
    const wrapper = mount(BaseField, { props: { modelValue: '', label: 'E-mail' } })
    await wrapper.find('input').setValue('admin.demo@exemple.test')
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['admin.demo@exemple.test'])
  })
})
