

export function TextField({ label, type = 'text', value, onChange, required, min, max, minLength, maxLength, step, placeholder, autoComplete, disabled }) {
  return <label className="field">{label}<input type={type} value={value ?? ''} onChange={(event) => onChange(event.target.value)} required={required} min={min} max={max} minLength={minLength} maxLength={maxLength} step={step} placeholder={placeholder} autoComplete={autoComplete} disabled={disabled} /></label>
}

export function SelectField({ label, value, onChange, children, required }) {
  return <label className="field">{label}<select value={value} onChange={(event) => onChange(event.target.value)} required={required}>{children}</select></label>
}
