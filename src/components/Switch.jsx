import { Icon } from './Icon.jsx';

/**
 * Interruptor no estilo do site: trilho de papel e um puxador de porcelana
 * (o mesmo material da cordinha do abajur). Por baixo é um checkbox com role="switch",
 * então funciona no teclado (espaço) e nos leitores de tela.
 */
export function Switch({ checked, onChange, label, hint, icon }) {
  return (
    <label className={`switch${checked ? ' is-on' : ''}`}>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch__track" aria-hidden="true">
        <span className="switch__thumb">{icon && <Icon name={icon} size={12} />}</span>
      </span>
      <span className="switch__text">
        <span className="switch__label">{label}</span>
        {hint && <span className="switch__hint">{hint}</span>}
      </span>
    </label>
  );
}
