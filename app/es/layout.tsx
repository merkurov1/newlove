import type { ReactNode } from 'react';

/**
 * Localized Temple routes keep the same intercepted ritual modals as the
 * English tree. The slot is empty unless a ritual is opened from the Sanctuary.
 */
export default function LocaleLayout({
  children,
  modal,
}: {
  children: ReactNode;
  modal: ReactNode;
}) {
  return (
    <>
      {children}
      {modal}
    </>
  );
}
