import React from 'react';
import { render, screen } from '@testing-library/react';
import AbsolutionClient from '@/app/absolution/AbsolutionClient';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';

jest.mock('@/components/AuthContext', () => ({
  useAuth: () => ({ user: null, profile: null, session: null }),
}));

jest.mock('@/hooks/useTempleIdentity', () => ({
  __esModule: true,
  default: () => ({
    displayName: '',
    source: null,
    status: 'anonymous',
    isLoading: false,
    error: null,
    isTelegram: false,
    refresh: async () => false,
    getAuthToken: () => null,
  }),
}));

jest.mock('@/lib/templeLogger', () => ({
  logTempleEvent: async () => true,
}));

describe('Absolution localized system copy', () => {
  it('renders the Russian ceremony without English fallback', () => {
    render(
      <TempleLocaleProvider language="ru">
        <AbsolutionClient />
      </TempleLocaleProvider>
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'ОТПУЩЕНИЕ'
    );
    expect(
      screen.getByRole('button', { name: 'ПОЛУЧИТЬ ОТПУЩЕНИЕ' })
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Имя на сертификате')).toBeInTheDocument();
    expect(screen.getByText(/Приватность по замыслу/)).toBeInTheDocument();
  });

  it('renders the German ceremony without English fallback', () => {
    render(
      <TempleLocaleProvider language="de">
        <AbsolutionClient />
      </TempleLocaleProvider>
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'ABSOLUTION'
    );
    expect(
      screen.getByRole('button', { name: 'ABSOLUTION EMPFANGEN' })
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Name auf dem Zertifikat')).toBeInTheDocument();
    expect(screen.getByText(/Privat durch Gestaltung/)).toBeInTheDocument();
  });

  it('renders the French ceremony without English fallback', () => {
    render(
      <TempleLocaleProvider language="fr">
        <AbsolutionClient />
      </TempleLocaleProvider>
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'ABSOLUTION'
    );
    expect(
      screen.getByRole('button', { name: 'RECEVOIR L’ABSOLUTION' })
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Nom sur le certificat')).toBeInTheDocument();
    expect(screen.getByText(/Privé par conception/)).toBeInTheDocument();
  });

  it('renders the Spanish ceremony without English fallback', () => {
    render(
      <TempleLocaleProvider language="es">
        <AbsolutionClient />
      </TempleLocaleProvider>
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'ABSOLUCIÓN'
    );
    expect(
      screen.getByRole('button', { name: 'RECIBIR LA ABSOLUCIÓN' })
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Nombre en el certificado')).toBeInTheDocument();
    expect(screen.getByText(/Privado por diseño/)).toBeInTheDocument();
  });
});
