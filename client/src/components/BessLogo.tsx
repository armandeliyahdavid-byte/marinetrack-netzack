export default function BessLogo({ size = 50 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ display: "inline-block", verticalAlign: "middle" }} aria-label="Bess Radar">
      <circle cx="50" cy="50" r="48" fill="#0B192C" stroke="#D4AF37" strokeWidth="3" />
      <circle cx="50" cy="50" r="42" fill="#1E3E62" />
      <circle cx="50" cy="50" r="30" stroke="#48CAE4" strokeWidth="1" strokeDasharray="3 3" opacity="0.7" />
      <circle cx="50" cy="50" r="16" stroke="#48CAE4" strokeWidth="1" opacity="0.5" />
      <line x1="50" y1="8" x2="50" y2="14" stroke="#48CAE4" strokeWidth="2" strokeLinecap="round" />
      <line x1="50" y1="86" x2="50" y2="92" stroke="#48CAE4" strokeWidth="2" strokeLinecap="round" />
      <line x1="8" y1="50" x2="14" y2="50" stroke="#48CAE4" strokeWidth="2" strokeLinecap="round" />
      <line x1="86" y1="50" x2="92" y2="50" stroke="#48CAE4" strokeWidth="2" strokeLinecap="round" />
      <path d="M50 50 L78 22" stroke="#90E0EF" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
      <path d="M50 25 L58 58 L50 66 L42 58 Z" fill="url(#goldGradient)" stroke="#FFFFFF" strokeWidth="1" />
      <circle cx="70" cy="30" r="4" fill="#FFD700" />
      <circle cx="70" cy="30" r="7" stroke="#FFD700" strokeWidth="1" opacity="0.6" />
      <defs>
        <linearGradient id="goldGradient" x1="42" y1="25" x2="58" y2="66" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFF2B2" />
          <stop offset="50%" stopColor="#D4AF37" />
          <stop offset="100%" stopColor="#997A15" />
        </linearGradient>
      </defs>
    </svg>
  );
}
