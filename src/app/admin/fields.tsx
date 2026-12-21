/**
 * The labelled inputs every admin form is built from. No directive: these
 * render on the server and are passed to the client `AdminForm` as children,
 * so a page keeps its data fetching and the form keeps its inline errors.
 *
 * Every text input is `type="text"` — no native date, time or number
 * control on a Persian screen (the browser draws its own English inside).
 * Numeric fields get `inputMode="numeric"` for the keyboard and nothing
 * else; the parser accepts Persian digits and normalises them.
 */

const INPUT_CLASS =
  'w-full min-w-0 rounded-card border border-line bg-ground px-3 py-2 text-ink outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent'

export function Field({
  label,
  name,
  placeholder,
  unit,
  defaultValue,
  required,
  numeric,
  dir,
  inputMode,
  maxLength,
  help,
}: {
  label: string
  name: string
  placeholder?: string
  unit?: string
  defaultValue?: string
  required?: boolean
  numeric?: boolean
  dir?: 'ltr' | 'rtl'
  inputMode?: 'numeric' | 'url' | 'text' | 'tel'
  maxLength?: number
  help?: string
}) {
  return (
    <div className="flex w-full min-w-0 flex-col gap-1">
      <label htmlFor={name} className="text-sm font-medium text-ink">
        {label}
      </label>
      <div className="flex min-w-0 items-center gap-2">
        <input
          id={name}
          name={name}
          type="text"
          defaultValue={defaultValue}
          placeholder={placeholder}
          required={required}
          dir={dir}
          inputMode={numeric ? 'numeric' : inputMode}
          maxLength={maxLength}
          className={INPUT_CLASS}
        />
        {unit && <span className="shrink-0 text-sm text-soft">{unit}</span>}
      </div>
      {help && <p className="text-xs text-soft">{help}</p>}
    </div>
  )
}

export function SelectField({
  label,
  name,
  defaultValue,
  options,
}: {
  label: string
  name: string
  defaultValue?: string
  options: { value: string; label: string }[]
}) {
  return (
    <div className="flex w-full min-w-0 flex-col gap-1">
      <label htmlFor={name} className="text-sm font-medium text-ink">
        {label}
      </label>
      <select id={name} name={name} defaultValue={defaultValue} className={INPUT_CLASS}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </div>
  )
}

export function TextareaField({
  label,
  name,
  placeholder,
  defaultValue,
  maxLength,
  help,
}: {
  label: string
  name: string
  placeholder?: string
  defaultValue?: string
  maxLength?: number
  help?: string
}) {
  return (
    <div className="flex w-full min-w-0 flex-col gap-1">
      <label htmlFor={name} className="text-sm font-medium text-ink">
        {label}
      </label>
      <textarea
        id={name}
        name={name}
        rows={2}
        defaultValue={defaultValue}
        placeholder={placeholder}
        maxLength={maxLength}
        className={INPUT_CLASS}
      />
      {help && <p className="text-xs text-soft">{help}</p>}
    </div>
  )
}
