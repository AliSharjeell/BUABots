import type { SVGProps } from "react";

export function T3Wordmark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect
        x="3"
        y="5"
        width="18"
        height="15"
        rx="5"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path d="M12 2.25V5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="9.25" cy="12.25" r="1.45" fill="currentColor" />
      <circle cx="14.75" cy="12.25" r="1.45" fill="currentColor" />
      <path d="M9.5 16H14.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
