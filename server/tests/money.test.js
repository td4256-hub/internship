import { expect, it } from 'vitest'
import { calculate } from '../src/sales/money.js'
const line = (quantity, unit_price) => ({ quantity, unit_price })
it('discounts once before demo tax', () => {
  expect(calculate([line(3, 100), line(2, 250), line(1, 200)], 10, 5)).toEqual({
    lines: ['300.00', '500.00', '200.00'],
    subtotal: '1000.00',
    discount_amount: '100.00',
    taxable: '900.00',
    tax_amount: '45.00',
    grand_total: '945.00',
  })
})
it('rounds lines like generated numeric columns', () => {
  expect(
    calculate([line('0.005', 1), line('0.004', 1), line(3, '0.10')])
      .grand_total,
  ).toBe('0.31')
  expect(calculate([line(1, '0.05')], 10).discount_amount).toBe('0.01')
})
it.each([
  [0, 1],
  [-1, 1],
  [1, -1],
  [1, 1, 101],
  [1, 1, -1],
  [1, 1, 0, 101],
  [1, 1, 0, 'NaN'],
  ['1.0012', 2],
  [100, '999999999999.99'],
])('rejects invalid values %s', (q, p, d, t) =>
  expect(() => calculate([line(q, p)], d, t)).toThrow(),
)
