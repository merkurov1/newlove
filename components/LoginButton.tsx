// components/LoginButton.tsx

"use client";
import { useState, useEffect, useCallback } from "react";
import { currentLoginReturnPath, rememberLoginReturnPath } from '@/lib/auth/returnPath';
import ModernLoginModal from "./ModernLoginModal";
import Image from "next/image";
import { useAuth } from '@/components/AuthContext';

export default function LoginButton() {
  const [modalOpen, setModalOpen] = useState(false);
  const { session, signOut } = useAuth() as any;

  // Open modal when other components dispatch a global login event
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handler = () => setModalOpen(true);
    window.addEventListener('newlove:open-login', handler);
    return () => {
      try { window.removeEventListener('newlove:open-login', handler); } catch (e) {}
    };
  }, []);

  if (session?.user) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
        {session.user?.image && (
          <Image
            src={session.user.image}
            alt={session.user.name || "User avatar"}
            width={32}
            height={32}
            style={{ borderRadius: "50%" }}
          />
        )}
        <span>{session.user?.name || session.user?.email}</span>
        <button onClick={async () => { if (signOut) await signOut(); }}>Выйти</button>
      </div>
    );
  }

  const handleOpen = () => {
    if (typeof window !== 'undefined') {
      rememberLoginReturnPath(currentLoginReturnPath('/'));
      // request header to close mobile menu if it's open
      try { window.dispatchEvent(new Event('newlove:close-mobile-menu')); } catch (e) {}
    }
    setModalOpen(true);
  };

  return (
    <>
      <button onClick={handleOpen} style={{ padding: 10, borderRadius: 8, fontWeight: 600, fontSize: 16 }}>
        Войти
      </button>
      {modalOpen && <ModernLoginModal onClose={() => setModalOpen(false)} />}
    </>
  );
}
