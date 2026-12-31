import React, { useState } from 'react';
import { MailWarning, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from './Toast';
import { friendlyFirebaseError } from '../lib/validation';

export const VerifyEmailBanner: React.FC = () => {
  const { firebaseUser, emailVerified, resendVerification, refreshVerificationStatus } = useAuth();
  const { notify } = useToast();
  const [busy, setBusy] = useState(false);

  if (!firebaseUser || emailVerified) return null;

  const handleResend = async () => {
    setBusy(true);
    try {
      await resendVerification();
      notify('Verification email sent. Check your inbox.', 'success');
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRefresh = async () => {
    setBusy(true);
    try {
      const verified = await refreshVerificationStatus();
      if (verified) notify('Email verified! All studio features are unlocked.', 'success');
      else notify('Not verified yet. Open the link in your email inbox first.', 'info');
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-orange-500/10 border-b border-orange-500/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
      <div className="flex items-center gap-2 text-orange-100">
        <MailWarning className="w-4 h-4 text-orange-400 shrink-0" />
        <span>
          Verify your email ({firebaseUser.email}) to publish posts, save cloud projects, and collaborate.
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={handleResend}
          className="px-3 py-1.5 rounded-md bg-[#1C1C24] hover:bg-[#262632] border border-[#323240] text-[#F5F5F7] font-medium cursor-pointer disabled:opacity-60 whitespace-nowrap"
        >
          Resend email
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={handleRefresh}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-orange-500 hover:bg-orange-600 text-white font-medium cursor-pointer disabled:opacity-60 whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Check status
        </button>
      </div>
    </div>
  );
};
