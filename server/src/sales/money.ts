// Decimal strings at both boundaries. PostgreSQL rounds positive numeric ties up.
function scaled(value: string | number, precision: number, limit: bigint, label: string) {
  const input = String(value)
  if (!/^\d{1,14}(\.\d+)?$/.test(input) || input.length > 18)
    throw Error('Invalid ' + label)
  const [integer, fraction = ''] = input.split('.')
  if (fraction.length > precision)
    throw Error('Too many decimal places for ' + label)
  const result = BigInt(integer + fraction.padEnd(precision, '0'))
  if (result > limit) throw Error('Excessive ' + label)
  return result
}
const max = 99999999999999n
function format(value: bigint) {
  if (value > max) throw Error('Invoice amount exceeds storage limit')
  return String(value / 100n) + '.' + String(value % 100n).padStart(2, '0')
}
export const rate = (value: string | number) => scaled(value, 2, 10000n, 'percentage')
export function calculate(items: {quantity: string | number; unit_price: string | number}[], discount: string | number = '0', tax: string | number = '0') {
  let subtotal = 0n
  const lines = items.map(({ quantity, unit_price }) => {
    const qty = scaled(quantity, 3, max, 'quantity')
    if (!qty) throw Error('Quantity must be positive')
    const amount = (qty * scaled(unit_price, 2, max, 'price') + 500n) / 1000n
    subtotal += amount
    return format(amount)
  })
  const reduction = (subtotal * rate(discount) + 5000n) / 10000n
  const taxable = subtotal - reduction
  const charge = (taxable * rate(tax) + 5000n) / 10000n
  return {
    lines,
    subtotal: format(subtotal),
    discount_amount: format(reduction),
    taxable: format(taxable),
    tax_amount: format(charge),
    grand_total: format(taxable + charge),
  }
}
