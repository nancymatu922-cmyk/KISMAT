import { z } from 'zod'

export const emailSchema = z.string().trim().pipe(z.email().max(254))
export const uuidSchema = z.uuid()
export const moneySchema = z.number().finite().min(0).max(999999999999)
export const roles = ['admin', 'accountant', 'staff']

export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}, 'Enter a valid calendar date.')

function validationError(error) {
  const problem = new Error('The request contains invalid fields.')
  problem.status = 400
  problem.details = error.issues.map(({ path, message }) => ({ field: path.join('.'), message }))
  return problem
}

export function validate(schema, input) {
  const result = schema.safeParse(input)
  if (!result.success) throw validationError(result.error)
  return result.data
}

export const customerInput = z.object({
  name: z.string().trim().min(1).max(160),
  email: emailSchema.optional().or(z.literal('')),
  phone: z.string().trim().max(40).optional(),
  company: z.string().trim().max(160).optional(),
  address: z.string().trim().max(500).optional(),
})

export const productInput = z.object({
  sku: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).optional(),
  quantity: z.number().int().min(0).max(100000000),
  unitPrice: moneySchema,
})

export const invoiceInput = z.object({
  customerId: uuidSchema,
  dueDate: dateSchema.optional().nullable(),
  notes: z.string().trim().max(4000).optional(),
  items: z.array(z.object({
    productId: uuidSchema.optional().nullable(),
    description: z.string().trim().min(1).max(240),
    quantity: z.number().int().min(1).max(100000),
    unitPrice: moneySchema,
  })).min(1).max(100),
  tax: moneySchema.optional().default(0),
})

export const expenseInput = z.object({
  description: z.string().trim().min(1).max(240),
  category: z.string().trim().min(1).max(80),
  vendor: z.string().trim().max(160).optional(),
  amount: z.number().finite().positive().max(999999999999),
  incurredOn: dateSchema.optional(),
  notes: z.string().trim().max(2000).optional(),
})
