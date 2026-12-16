import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function base(size: number, props: SVGProps<SVGSVGElement>) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'square' as const,
    'aria-hidden': true,
    ...props,
  };
}

export const ChevronDown = ({ size = 14, ...p }: IconProps) => (
  <svg {...base(size, p)}>
    <path d="M4 6l4 4 4-4" />
  </svg>
);

export const Close = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)}>
    <path d="M4 4l8 8M12 4l-8 8" />
  </svg>
);

export const Check = ({ size = 12, ...p }: IconProps) => (
  <svg {...base(size, p)} strokeWidth={2}>
    <path d="M3.5 8.5l3 3 6-7" />
  </svg>
);

export const Play = ({ size = 14, ...p }: IconProps) => (
  <svg {...base(size, p)} fill="currentColor" stroke="none">
    <path d="M4 2.5v11l9-5.5z" />
  </svg>
);

export const Code = ({ size = 14, ...p }: IconProps) => (
  <svg {...base(size, p)}>
    <path d="M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5" />
  </svg>
);

export const Copy = ({ size = 14, ...p }: IconProps) => (
  <svg {...base(size, p)}>
    <rect x="5.5" y="5.5" width="8" height="8" />
    <path d="M10.5 3V2.5h-8v8H3" />
  </svg>
);

export const Download = ({ size = 14, ...p }: IconProps) => (
  <svg {...base(size, p)}>
    <path d="M8 2v8M4.5 6.5L8 10l3.5-3.5M2.5 13.5h11" />
  </svg>
);

export const External = ({ size = 13, ...p }: IconProps) => (
  <svg {...base(size, p)}>
    <path d="M9 2.5h4.5V7M13.5 2.5L7 9M11.5 9.5v4h-9v-9h4" />
  </svg>
);

export const Sliders = ({ size = 14, ...p }: IconProps) => (
  <svg {...base(size, p)}>
    <path d="M2 4.5h7M12 4.5h2M2 11.5h2M7 11.5h7" />
    <rect x="9" y="3" width="3" height="3" />
    <rect x="4" y="10" width="3" height="3" />
  </svg>
);

export const Reset = ({ size = 14, ...p }: IconProps) => (
  <svg {...base(size, p)}>
    <path d="M3 3v3.5h3.5M3.4 6.3A5 5 0 1 1 3 8.5" />
  </svg>
);

export const Info = ({ size = 14, ...p }: IconProps) => (
  <svg {...base(size, p)}>
    <rect x="2.5" y="2.5" width="11" height="11" />
    <path d="M8 7.2v3.8M8 4.6v.9" />
  </svg>
);

export const ListTable = ({ size = 14, ...p }: IconProps) => (
  <svg {...base(size, p)}>
    <rect x="2" y="2.5" width="12" height="11" />
    <path d="M2 6.2h12M2 9.8h12M6.2 6.2v7.3" />
  </svg>
);

export const Database = ({ size = 14, ...p }: IconProps) => (
  <svg {...base(size, p)}>
    <ellipse cx="8" cy="4" rx="5.5" ry="2" />
    <path d="M2.5 4v8c0 1.1 2.5 2 5.5 2s5.5-.9 5.5-2V4M2.5 8c0 1.1 2.5 2 5.5 2s5.5-.9 5.5-2" />
  </svg>
);

export const Columns =({ size = 14, ...p }: IconProps) => (
  <svg {...base(size, p)}>
    <rect x="2" y="2.5" width="12" height="11" />
    <path d="M6 2.5v11M10 2.5v11" />
  </svg>
);

export const Upload = ({ size = 14, ...p }: IconProps) => (
  <svg {...base(size, p)}>
    <path d="M8 10V2M4.5 5.5L8 2l3.5 3.5M2.5 13.5h11" />
  </svg>
);

export const Pause = ({ size = 14, ...p }: IconProps) => (
  <svg {...base(size, p)} fill="currentColor" stroke="none">
    <path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z" />
  </svg>
);

export const Stop = ({ size = 14, ...p }: IconProps) => (
  <svg {...base(size, p)} fill="currentColor" stroke="none">
    <path d="M3 3h10v10H3z" />
  </svg>
);

export const Plus = ({ size = 14, ...p }: IconProps) => (
  <svg {...base(size, p)}>
    <path d="M8 3v10M3 8h10" />
  </svg>
);

export const Eye = ({ size = 14, ...p }: IconProps) => (
  <svg {...base(size, p)}>
    <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z" />
    <rect x="6.5" y="6.5" width="3" height="3" />
  </svg>
);

export const EyeOff = ({ size = 14, ...p }: IconProps) => (
  <svg {...base(size, p)}>
    <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z" />
    <path d="M2.5 13.5l11-11" />
  </svg>
);

export const Gear = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)}>
    <circle cx="8" cy="8" r="2.25" />
    <path d="M8 1.5v2.25M8 12.25v2.25M1.5 8h2.25M12.25 8h2.25M3.4 3.4l1.6 1.6M11 11l1.6 1.6M12.6 3.4L11 5M5 11l-1.6 1.6" />
  </svg>
);
