import { customer } from './customer.js'
import { directory } from './store.js'
export const salesService = {
  customers: q => directory.customers(q),
  customer: id => directory.customer(id),
  products: q => directory.products(q),
  product: id => directory.product(id),
  categories: () => directory.categories(),
  save(body, id) {
    const schema = id ? customer.partial().refine(v => Object.keys(v).length > 0) : customer
    return directory.save(schema.parse(body), id)
  },
}
