import React from 'react';

interface ZendaZMarkProps {
  className?: string;
}

/**
 * Emblema "Z" de Zenda sin recuadro (cinta blanca plegada + cápsula verde esmeralda),
 * diseñado para integrarse directamente como la inicial del wordmark "Zenda" en la interfaz.
 */
export const ZendaZMark: React.FC<ZendaZMarkProps> = ({ className = 'w-7 h-7' }) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="8 8 84 82"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id="zendaTopFold" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#94A3B8" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#F8FAFC" />
        </linearGradient>
        <linearGradient id="zendaBottomFold" x1="100%" y1="100%" x2="0%" y2="0%">
          <stop offset="0%" stopColor="#94A3B8" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#F8FAFC" />
        </linearGradient>
        <linearGradient id="zendaCreaseShade" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#94A3B8" stopOpacity="0.55" />
          <stop offset="65%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="zendaCapsuleGrad" x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor="#00F08C" />
          <stop offset="50%" stopColor="#00DF80" />
          <stop offset="50.1%" stopColor="#09B872" />
          <stop offset="100%" stopColor="#069E61" />
        </linearGradient>
        <filter id="zendaCapsuleGlow" x="-40%" y="-40%" width="180%" height="180%">
          <feDropShadow dx="0" dy="0" stdDeviation="2.2" floodColor="#00F08C" floodOpacity="0.55" />
        </filter>
      </defs>

      {/* Pliegue inferior izquierdo bajo la barra superior */}
      <polygon points="12,35 28,35 28,48" fill="url(#zendaTopFold)" />

      {/* Barra horizontal superior plegada */}
      <path d="M 12,35 L 25,20 C 26.8,18 29,17 31.8,17 L 65,17 L 50,35 Z" fill="#FFFFFF" />

      {/* Pliegue superior derecho sobre la barra inferior */}
      <polygon points="72,52 72,65 88,65" fill="url(#zendaBottomFold)" />

      {/* Barra horizontal inferior plegada */}
      <path d="M 48,65 L 88,65 L 75,80 C 73.2,82 71,83 68.2,83 L 32,83 Z" fill="#FFFFFF" />

      {/* Sombra sutil de pliegue en la unión inferior */}
      <polygon points="32,83 48,65 58,65 43,83" fill="url(#zendaCreaseShade)" />

      {/* Diagonal principal blanca con muesca curva que abraza la cápsula */}
      <path
        d="M 16.5,71.5 L 58,26.5 C 59.5,24.8 61.6,25.8 60.4,28.4 A 10.6 10.6 0 0 0 69.2,42 C 71.4,42 71.8,43.8 70.1,45.6 L 34.5,82.5 C 31.5,85 24,85 18.5,80.5 C 14.5,77.2 14,74.2 16.5,71.5 Z"
        fill="#FFFFFF"
      />

      {/* Cápsula farmacéutica verde esmeralda en dos tonos */}
      <g transform="translate(74.5, 25.5) rotate(42)" filter="url(#zendaCapsuleGlow)">
        <rect x="-8" y="-14.5" width="16" height="29" rx="8" fill="url(#zendaCapsuleGrad)" />
      </g>
    </svg>
  );
};
