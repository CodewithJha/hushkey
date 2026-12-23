import type { ReactNode } from 'react';

function Icon({ children, className = 'h-7 w-7' }: { children: ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {children}
    </svg>
  );
}

export const Logo = () => (
  <Icon className="logo h-6 w-6">
    <path d="M3 13c2-5 4.500-5 6.500 0s4.500 5 8 0c1.200-1.700 2.500-2 3.500-1" strokeWidth={2.4} />
  </Icon>
);

export const WORKSPACE_ICONS = {
  reading: (
    <Icon>
      <path d="M12 6.5C10 5 7 4.5 3 5v13c4-.5 7 0 9 1.5 2-1.5 5-2 9-1.500V5c-4-.5-7 0-9 1.500Zm0 0v13" />
    </Icon>
  ),
  phrases: (
    <Icon>
      <path d="M4 5h16v11H10l-5 4v-4H4zM8 9h8M8 12h5" />
    </Icon>
  ),
  media: (
    <Icon>
      <path d="M4 10v4M8 6v12M12 9v6M16 4v16M20 10v4" />
    </Icon>
  ),
  help: (
    <Icon>
      <path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4" />
    </Icon>
  ),
};
