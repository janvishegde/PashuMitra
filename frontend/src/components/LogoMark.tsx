/** The app mark: a cow's head on amber. Decorative, so hidden from screen readers. */
export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <rect width="48" height="48" rx="13" fill="#e9a34a" />
      <path d="M11 12c0 6 3.5 9 8 9M37 12c0 6-3.5 9-8 9" fill="none" stroke="#174d35" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M15 20h18v8.5a9 9 0 0 1-18 0z" fill="#174d35" />
      <ellipse cx="24" cy="32" rx="6.5" ry="4.5" fill="#f7f4ea" />
      <circle cx="21.5" cy="32" r="1.2" fill="#174d35" />
      <circle cx="26.5" cy="32" r="1.2" fill="#174d35" />
      <circle cx="20" cy="24.5" r="1.3" fill="#f7f4ea" />
      <circle cx="28" cy="24.5" r="1.3" fill="#f7f4ea" />
    </svg>
  )
}
