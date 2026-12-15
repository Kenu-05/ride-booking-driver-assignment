export default function Input({ icon: Icon, className = '', ...props }) {
  return <span className={`input-control${className ? ` ${className}` : ''}`}>
    {Icon && <Icon className="input-control-icon" size={18} aria-hidden="true" />}
    <input {...props} />
  </span>
}
