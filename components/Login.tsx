"use client";

import Link from 'next/link';
import { currentLoginReturnPath } from '@/lib/auth/returnPath';

/** Legacy entry point kept for compatibility; all methods live on /login. */
export default function Login() {
  const next = typeof window === 'undefined' ? '/' : currentLoginReturnPath('/');
  return (
    <Link href={`/login?next=${encodeURIComponent(next)}`} className="border px-2 py-1 rounded mr-2">
      Login
    </Link>
  );
}
