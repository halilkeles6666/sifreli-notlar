import { useId, useState, type InputHTMLAttributes } from 'react'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'id'> & { label: string }

/**
 * Kasa parolası alanı: göster/gizle düğmesi var ve tarayıcının kayıtlı hesap
 * şifresini buraya otomatik doldurmasını engeller.
 */
export function SecretInput({ label, ...rest }: Props) {
  const id = useId()
  const [visible, setVisible] = useState(false)
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <span className="secret">
        <input
          {...rest}
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          data-1p-ignore
          data-lpignore="true"
        />
        <button
          type="button"
          className="secret-toggle"
          aria-pressed={visible}
          aria-label={visible ? 'Parolayı gizle' : 'Parolayı göster'}
          onClick={() => setVisible((v) => !v)}
        >
          {visible ? 'Gizle' : 'Göster'}
        </button>
      </span>
    </div>
  )
}
