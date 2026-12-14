import { useState } from 'react'
import { currency } from '../../lib/format.js'
import { TextField, SelectField } from '../../components/FormFields.jsx'
import Modal from '../../components/Modal.jsx'

export default function RecordForm({ type, row, customers = [], products = [], onSave, onClose, currencyCode = 'KES', timezone = 'Africa/Nairobi' }) {
    const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [fields, setFields] = useState(() => ({
    name: row?.name || '', email: row?.email || '', phone: row?.phone || '', company: row?.company || '',
    sku: row?.sku || '', description: row?.description || '', quantity: row?.quantity ?? 0,
    unitPrice: row?.unit_price ?? '', category: row?.category || '', vendor: row?.vendor || '',
    amount: row?.amount ?? '', incurredOn: row?.incurred_on?.slice(0, 10) || dateInTimezone(timezone),
    customerId: customers[0]?.id || '', dueDate: '', tax: '0',
    itemDescription: products[0]?.name || '', itemProductId: products[0]?.id || '', itemQuantity: 1,
    itemPrice: products[0]?.unit_price || '',
  }))
  const set = (key) => (value) => setFields((current) => ({ ...current, [key]: value }))

  function chooseProduct(id) {
    const product = products.find((candidate) => candidate.id === id)
    setFields((current) => ({ ...current, itemProductId: id, itemDescription: product?.name || '', itemPrice: product?.unit_price || '' }))
  }

  async function submit(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      let payload
      if (type === 'customer') payload = { name: fields.name, email: fields.email, phone: fields.phone, company: fields.company }
      if (type === 'product') payload = { sku: fields.sku, name: fields.name, description: fields.description, quantity: Number(fields.quantity), unitPrice: Number(fields.unitPrice) }
      if (type === 'expense') payload = { description: fields.description, category: fields.category, vendor: fields.vendor, amount: Number(fields.amount), incurredOn: fields.incurredOn }
      if (type === 'invoice') payload = {
        customerId: fields.customerId,
        dueDate: fields.dueDate || null,
        tax: Number(fields.tax || 0),
        items: [{ productId: fields.itemProductId || null, description: fields.itemDescription, quantity: Number(fields.itemQuantity), unitPrice: Number(fields.itemPrice) }],
      }
      await onSave(payload)
      onClose()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  const title = `${row ? 'Update' : 'New'} ${type}`
  return <Modal title={title} onClose={onClose}><form className="form-stack" onSubmit={submit}>
    {type === 'customer' && <>
      <TextField label="Customer name" value={fields.name} onChange={set('name')} required />
      <TextField label="Email" type="email" value={fields.email} onChange={set('email')} />
      <TextField label="Phone" value={fields.phone} onChange={set('phone')} />
      <TextField label="Company" value={fields.company} onChange={set('company')} />
    </>}
    {type === 'product' && <>
      <TextField label="Product name" value={fields.name} onChange={set('name')} required />
      <TextField label="SKU" value={fields.sku} onChange={set('sku')} required />
      <TextField label="Description" value={fields.description} onChange={set('description')} />
      <div className="field-row"><TextField label="Quantity in stock" type="number" value={fields.quantity} onChange={set('quantity')} required min="0" step="1" /><TextField label={`Unit price (${currencyCode})`} type="number" value={fields.unitPrice} onChange={set('unitPrice')} required min="0" step="0.01" /></div>
    </>}
    {type === 'expense' && <>
      <TextField label="Description" value={fields.description} onChange={set('description')} required />
      <div className="field-row"><TextField label="Category" value={fields.category} onChange={set('category')} required /><TextField label="Vendor" value={fields.vendor} onChange={set('vendor')} /></div>
      <div className="field-row"><TextField label={`Amount (${currencyCode})`} type="number" value={fields.amount} onChange={set('amount')} required min="0.01" step="0.01" /><TextField label="Date incurred" type="date" value={fields.incurredOn} onChange={set('incurredOn')} required /></div>
    </>}
    {type === 'invoice' && <>
      <SelectField label="Customer" value={fields.customerId} onChange={set('customerId')} required>{customers.map((customer) => <option value={customer.id} key={customer.id}>{customer.name}</option>)}</SelectField>
      {customers.length === 0 && <p className="field-hint">Add a customer before creating an invoice.</p>}
      {products.length > 0 && <SelectField label="From inventory (optional)" value={fields.itemProductId} onChange={chooseProduct}><option value="">Custom line item</option>{products.map((product) => <option value={product.id} key={product.id}>{product.name} · {currency(product.unit_price, currencyCode)}</option>)}</SelectField>}
      <TextField label="Item description" value={fields.itemDescription} onChange={set('itemDescription')} required />
      <div className="field-row"><TextField label="Quantity" type="number" value={fields.itemQuantity} onChange={set('itemQuantity')} required min="1" step="1" /><TextField label={`Unit price (${currencyCode})`} type="number" value={fields.itemPrice} onChange={set('itemPrice')} required min="0" step="0.01" /></div>
      <div className="field-row"><TextField label={`Tax (${currencyCode})`} type="number" value={fields.tax} onChange={set('tax')} min="0" step="0.01" /><TextField label="Due date" type="date" value={fields.dueDate} onChange={set('dueDate')} /></div>
    </>}
    {error && <div className="alert error" role="alert">{error}</div>}
    <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button type="submit" className="primary-button" disabled={saving || (type === 'invoice' && customers.length === 0)}>{saving ? 'Saving…' : `Save ${type}`}</button></div>
  </form></Modal>
}


