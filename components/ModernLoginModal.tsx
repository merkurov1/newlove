"use client";
import { useState, useEffect } from "react";
import { createPortal } from 'react-dom';
import { useAuth } from '@/components/AuthContext';
import { useRouter } from 'next/navigation';
import Onboard from '@web3-onboard/core';
import injectedModule from '@web3-onboard/injected-wallets';
import walletConnectModule from '@web3-onboard/walletconnect';
import { ethers } from 'ethers';
import { createClient as createBrowserClient } from '@/lib/supabase-browser';
import { clearStoredLoginReturnPath } from '@/lib/auth/returnPath';

const supabase = createBrowserClient();

type ModernLoginModalProps = {
  onClose?: () => void;
  /** Question is Russian-only; the default keeps every existing caller unchanged. */
  language?: 'en' | 'ru';
};

export default function ModernLoginModal({
  onClose,
  language = 'en',
}: ModernLoginModalProps = {}) {
  const copy =
    language === 'ru'
      ? {
          title: 'Вход',
          google: 'Войти через Google',
          googleLoading: 'Вход через Google…',
          web3: 'Войти через Web3',
          web3Loading: 'Вход через Web3…',
          close: 'Закрыть',
        }
      : {
          title: 'Sign In',
          google: 'Sign in with Google',
          googleLoading: 'Signing in with Google…',
          web3: 'Sign in with Web3',
          web3Loading: 'Signing in with Web3…',
          close: 'Close',
        };

  const { isLoading, session } = useAuth() as any;
  const status = isLoading ? 'loading' : (session ? 'authenticated' : 'unauthenticated');
  const auth = useAuth();
  const router = useRouter();
  const error = null; // ModernLoginModal shows supabase errors from signInWithOAuth; keep placeholder
  const [loading, setLoading] = useState(false);
  const [web3Error, setWeb3Error] = useState('');
  const [mounted, setMounted] = useState(false);
  const [portalEl, setPortalEl] = useState<HTMLElement | null>(null);

  // Mount portal only on client to avoid SSR issues and ensure fixed positioning
  useEffect(() => {
    setMounted(true);
    const el = document.createElement('div');
    el.setAttribute('data-modal-root', 'true');
    document.body.appendChild(el);
    setPortalEl(el);
    return () => {
      try { document.body.removeChild(el); } catch (e) { /* ignore */ }
    };
  }, []);

  if (!mounted || status === 'authenticated') return null;



  // Web3 login: supported here via Onboard (EIP-4361 SIWE flow)
  const handleWeb3 = async () => {
    // Close modal before launching Onboard UI so it won't be visually blocked
    if (typeof onClose === 'function') onClose();
    setLoading(true);
    setWeb3Error('');
    try {
      const walletConnect = walletConnectModule({
        projectId: '0083c29479d8ea22af3a3a44a447c439',
        requiredChains: [1],
      });
      const injected = injectedModule();
      const onboard = Onboard({
        wallets: [injected, walletConnect],
        chains: [
          {
            id: '0x1',
            token: 'ETH',
            label: 'Ethereum Mainnet',
            rpcUrl: 'https://mainnet.infura.io/v3/0083c29479d8ea22af3a3a44a447c439',
          },
        ],
        appMetadata: {
          name: 'newlove DApp',
          icon: '<svg></svg>',
          description: 'Авторизация через крипто-кошелек',
        },
      });
      const wallets = await onboard.connectWallet();
      if (!wallets || !wallets[0]) {
        setWeb3Error('Кошелек не подключен');
        setLoading(false);
        return;
      }
      const wallet = wallets[0];
      const address = wallet.accounts[0].address;
      const ethersProvider = (typeof (ethers as any).BrowserProvider === 'function')
        ? new (ethers as any).BrowserProvider(wallet.provider, 'any')
        : new (ethers as any).JsonRpcProvider();
      const signer = await ethersProvider.getSigner();

      const domain = window.location.host;
      const statement = 'Sign in to Merkurov Ecosystem';
      const nonceResponse = await fetch('/api/auth/wallet/nonce', { method: 'POST' });
      const nonceData = await nonceResponse.json().catch(() => ({}));
      if (!nonceResponse.ok || typeof nonceData.nonce !== 'string') {
        throw new Error(nonceData.error || 'Wallet sign-in is unavailable.');
      }
      const message = [
        `${domain} wants you to sign in with your Ethereum account:`,
        address,
        '',
        statement,
        '',
        `URI: ${window.location.origin}`,
        'Version: 1',
        'Chain ID: 1',
        `Nonce: ${nonceData.nonce}`,
        `Issued At: ${new Date().toISOString()}`,
      ].join('\n');
      const signature = await signer.signMessage(message);
      const res = await fetch('/api/auth/wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address, message, signature }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Authentication failed');
      if (data.session) {
        await supabase.auth.setSession({
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
        });
      }
      // Stay on the page that opened the modal; refresh server components.
      clearStoredLoginReturnPath();
      router.refresh();
    } catch (e: any) {
      setWeb3Error(e?.message || String(e));
    }
    setLoading(false);
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/40"
      onClick={(e) => {
        // close when clicking backdrop
        if (e.target === e.currentTarget && onClose) onClose();
      }}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl flex flex-col gap-6 items-center justify-center mx-auto relative"
        role="dialog"
        aria-modal="true"
        style={{
          minHeight: 320,
          minWidth: 320,
          maxWidth: 400,
          width: '100%',
          padding: '2.5rem',
          boxSizing: 'border-box',
        }}
      >
        <h2 className="text-2xl font-bold mb-4 text-center tracking-tight text-neutral-900">{copy.title}</h2>
        <button
          onClick={async () => { if (onClose) onClose(); setLoading(true); try { await auth.signInWithGoogle(); } catch (e:any) { setWeb3Error(e.message || String(e)); } setLoading(false); }}
          className="w-full bg-black text-white rounded px-6 py-3 font-semibold text-base hover:bg-neutral-800 transition mb-2 border border-neutral-300 shadow-none"
          disabled={loading}
        >
          {loading ? copy.googleLoading : copy.google}
        </button>
        <button
          onClick={async () => { try { if (typeof onClose === 'function') onClose(); await handleWeb3(); } catch (e){ /* ignore */ } }}
          className="w-full bg-white text-black rounded px-6 py-3 font-semibold text-base hover:bg-neutral-100 transition mb-2 border border-neutral-300 shadow-none"
          disabled={loading}
        >
          {loading ? copy.web3Loading : copy.web3}
        </button>
        {/* Web3 login intentionally removed — Google OAuth only */}
        {error && <div className="text-red-600 text-sm text-center mt-2">{error}</div>}
        {web3Error && <div className="text-red-600 text-sm text-center mt-2">{web3Error}</div>}
        <button
          onClick={onClose}
          className="absolute top-2 right-2 text-neutral-400 hover:text-neutral-700 text-2xl font-bold bg-transparent border-none cursor-pointer"
          style={{ background: 'none', border: 'none', padding: 0 }}
          aria-label={copy.close}
        >×</button>
      </div>
    </div>
  );

  if (portalEl) return createPortal(modalContent, portalEl);
  return null;
}
