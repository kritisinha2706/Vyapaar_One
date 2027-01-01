export function BrandMark({ size = 32, bordered = false }) {
  return (
    <div
      style={{ width: size, height: size }}
      className={`rounded-control bg-primary-emerald flex items-center justify-center shrink-0 shadow-sm ${
        bordered ? 'border border-accent-lime' : ''
      }`}
    >
      <svg width={Math.round(size * 0.56)} height={Math.round(size * 0.56)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M4 5L10.5 19H13.5L20 5H16.5L12 15.2L7.5 5H4Z" fill="#C5EF78" />
        <rect x="9" y="5" width="6" height="3" rx="1" fill="#FFFFFF" />
      </svg>
    </div>
  );
}

export function Icon({ name, className = 'text-title-lg', filled = false }) {
  return (
    <span
      className={`material-symbols-outlined ${className}`}
      style={filled ? { fontVariationSettings: "'FILL' 1, 'wght' 500, 'GRAD' 0, 'opsz' 24" } : undefined}
      aria-hidden="true"
    >
      {name}
    </span>
  );
}
