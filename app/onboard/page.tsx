"use client";
import { useState } from "react";
import Onboard from '@web3-onboard/core';
import injectedModule from '@web3-onboard/injected-wallets';
import walletConnectModule from '@web3-onboard/walletconnect';
import { ethers } from 'ethers';
import { createClient as createBrowserClient } from '@/lib/supabase-browser';
const supabase = createBrowserClient();
import { clearStoredLoginReturnPath, readStoredLoginReturnPath, safeLoginReturnPath } from '@/lib/auth/returnPath';

export default function OnboardLoginPage() {
  const [user, setUser] = useState<any>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleOnboardWeb3Login = async () => {
    setLoading(true);
    setError("");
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
      if (!wallets[0]) {
        setError('Кошелек не подключен');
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
    const nonceResponse = await fetch('/api/auth/wallet/nonce', { method: 'POST' });
    const nonceData = await nonceResponse.json().catch(() => ({}));
    if (!nonceResponse.ok || typeof nonceData.nonce !== 'string') {
      throw new Error(nonceData.error || 'Wallet sign-in is unavailable.');
    }
    const message = [
      `${domain} wants you to sign in with your Ethereum account:`,
      address,
      '',
      'Sign in to Merkurov Ecosystem',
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
    setUser(data.user ?? true);
    const next = safeLoginReturnPath(new URLSearchParams(window.location.search).get('next')) ?? readStoredLoginReturnPath() ?? '/';
    clearStoredLoginReturnPath();
    window.location.replace(next);
    } catch (e: any) {
      setError(e.message || String(e));
    }
    setLoading(false);
  };

  return (
    <div style={{ maxWidth: 400, margin: "40px auto", padding: 24, border: "1px solid #eee", borderRadius: 12 }}>
      <h1 style={{ fontSize: 28, marginBottom: 16 }}>Onboard Web3 Login</h1>
      <button onClick={handleOnboardWeb3Login} disabled={loading} style={{ width: '100%', padding: 12, fontSize: 18, background: '#00B386', color: '#fff', border: 'none', borderRadius: 8 }}>
        {loading ? 'Вход через Onboard...' : 'Войти через Onboard (Web3)'}
      </button>
        {/* Secret onboard helper link removed: /onboard is experimental and should not be linked from the app UI. */}
      {error && <div style={{ color: "red", marginTop: 16 }}>{error}</div>}
      {user && (
        <pre style={{ marginTop: 24, background: "#f8f8f8", padding: 12, borderRadius: 8 }}>{JSON.stringify(user, null, 2)}</pre>
      )}
    </div>
  );
}
