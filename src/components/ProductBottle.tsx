import { useId } from 'react';
import type { StepType } from '@/domain/routine';

/**
 * Neutral bottle illustration for a routine step without a product image (a generic cleanser, or a
 * product whose packshot is not supplied yet). Shape follows the step: pump bottle for a cleanser,
 * spray can for a mist, dropper for a treatment, jar for a moisturizer, tube for repair care.
 * Drawn in code, no brand mark, so it never passes for a real product photo.
 */
export function ProductBottle({ step, className }: { step: StepType; className?: string }) {
  const id = useId().replace(/:/g, '');
  const body = `pb-body-${id}`;
  const shine = `pb-shine-${id}`;
  return (
    <svg
      className={className ? `bottle ${className}` : 'bottle'}
      viewBox="0 0 60 96"
      role="img"
      aria-label="Ilustrasi botol"
    >
      <defs>
        <linearGradient id={body} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#d9ecfb" />
          <stop offset="0.45" stopColor="#ffffff" />
          <stop offset="1" stopColor="#bcd8f2" />
        </linearGradient>
        <linearGradient id={shine} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.9" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <ellipse cx="30" cy="92" rx="20" ry="3" fill="#0b2242" opacity="0.12" />
      {step === 'cleanse' && (
        <g>
          <path d="M26 6h12v4h-8v6h-4z" fill="#003a8c" />
          <rect x="24" y="15" width="12" height="9" rx="2" fill="#0a5bbf" />
          <rect x="14" y="24" width="32" height="66" rx="9" fill={`url(#${body})`} stroke="#9cc3e8" />
        </g>
      )}
      {step === 'mist' && (
        <g>
          <rect x="22" y="8" width="16" height="12" rx="4" fill="#0a5bbf" />
          <rect x="18" y="19" width="24" height="6" rx="2" fill="#003a8c" />
          <rect x="15" y="25" width="30" height="65" rx="7" fill={`url(#${body})`} stroke="#9cc3e8" />
        </g>
      )}
      {step === 'treat' && (
        <g>
          <ellipse cx="30" cy="10" rx="6" ry="6" fill="#0a5bbf" />
          <rect x="25" y="14" width="10" height="12" rx="2" fill="#003a8c" />
          <rect x="16" y="26" width="28" height="64" rx="8" fill={`url(#${body})`} stroke="#9cc3e8" />
        </g>
      )}
      {step === 'moisturize' && (
        <g>
          <rect x="9" y="40" width="42" height="12" rx="4" fill="#0a5bbf" />
          <rect x="10" y="51" width="40" height="39" rx="9" fill={`url(#${body})`} stroke="#9cc3e8" />
        </g>
      )}
      {step === 'protect' && (
        <g>
          <rect x="21" y="6" width="18" height="13" rx="3" fill="#0a5bbf" />
          <rect x="23" y="17" width="14" height="5" rx="1.5" fill="#003a8c" />
          <path d="M17 22h26l3 62a6 6 0 0 1-6 6H20a6 6 0 0 1-6-6z" fill={`url(#${body})`} stroke="#9cc3e8" />
          <circle cx="30" cy="34" r="4.5" fill="none" stroke="#f2a93b" strokeWidth="2" />
          <path
            d="M30 26.5v-2M30 43.5v-2M22.5 34h-2M39.5 34h-2M24.7 28.7l-1.4-1.4M36.7 40.7l-1.4-1.4M24.7 39.3l-1.4 1.4M36.7 27.3l-1.4 1.4"
            stroke="#f2a93b"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </g>
      )}
      {step === 'repair' && (
        <g>
          <path d="M17 14h26l-4 76H21z" fill={`url(#${body})`} stroke="#9cc3e8" />
          <rect x="23" y="6" width="14" height="9" rx="2" fill="#0a5bbf" />
        </g>
      )}
      <rect
        x={step === 'moisturize' ? 16 : 20}
        y={step === 'moisturize' ? 60 : 46}
        width={step === 'moisturize' ? 28 : 20}
        height={step === 'moisturize' ? 18 : 28}
        rx="3"
        fill="#003a8c"
        opacity="0.9"
      />
      <path
        d={step === 'moisturize' ? 'M20 66h20M20 71h14' : 'M24 54h12M24 60h12M24 66h8'}
        stroke="#ffffff"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.85"
      />
      <rect
        x={step === 'moisturize' ? 14 : 19}
        y={step === 'moisturize' ? 54 : 30}
        width="5"
        height={step === 'moisturize' ? 32 : 50}
        rx="2.5"
        fill={`url(#${shine})`}
        opacity="0.7"
      />
    </svg>
  );
}
