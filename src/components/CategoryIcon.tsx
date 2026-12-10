import type { ReactNode, SVGProps } from "react";

interface CategoryIconProps extends SVGProps<SVGSVGElement> {
  category?: string;
}

const CATEGORY_ICON_SHAPES: Record<string, ReactNode> = {
  bag: (
    <>
      <path d="M8 7V5a4 4 0 0 1 8 0v2" />
      <rect x="4" y="7" width="16" height="14" rx="3" />
      <path d="M8 13h8" />
    </>
  ),
  electronics: (
    <>
      <rect x="7" y="2.5" width="10" height="19" rx="2" />
      <path d="M11 18h2" />
    </>
  ),
  bottle: (
    <>
      <path d="M9 3h6v3l2 2.5V20a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V8.5L9 6V3z" />
      <path d="M7 12h10" />
    </>
  ),
  keys: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12l8-8m0 0h-3m3 0v3" />
    </>
  ),
  wallet: (
    <>
      <rect x="3" y="6" width="18" height="13" rx="2" />
      <path d="M16 12h5v3h-5a1.5 1.5 0 0 1 0-3z" />
    </>
  ),
  clothing: <path d="M8 4l4 2 4-2 5 3-2 4-3-1v10H8V10l-3 1-2-4 5-3z" />,
  documents: (
    <>
      <path d="M6 3h9l4 4v14H6V3z" />
      <path d="M15 3v4h4M9 12h6M9 16h6" />
    </>
  ),
};

const DEFAULT_ICON_SHAPE: ReactNode = (
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.5-3.5" />
  </>
);

export function CategoryIcon({ category = "other", ...props }: CategoryIconProps) {
  const normalized = category.trim().toLowerCase();
  const shape = CATEGORY_ICON_SHAPES[normalized] ?? DEFAULT_ICON_SHAPE;

  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}>
      {shape}
    </svg>
  );
}
