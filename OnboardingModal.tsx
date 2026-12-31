import React, { useState } from 'react';
import { Mic, SlidersHorizontal, Upload, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { uploadFileToStorage, validateMediaFile } from '../lib/storage';
import { friendlyFirebaseError } from '../lib/validation';
import { AccountType } from '../types/kaize';
import { Avatar } from './Avatar';

export const OnboardingModal: React.FC = () => {
  const { firebaseUser, completeOnboarding, logout } = useAuth();
  const [username, setUsername] = useState(
    (firebaseUser?.email?.split('@')[0] || '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20)
  );
  const [displayName, setDisplayName] = useState(firebaseUser?.displayName || '');
  const [accountType, setAccountType] = useState<AccountType>('artist');
  const [bio, setBio] = useState('');
  const [photoURL, setPhotoURL] = useState(firebaseUser?.photoURL || '');
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    const err = validateMediaFile(file, 'image');
    if (err) {
      setError(err);
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const url = await uploadFileToStorage(`users/${firebaseUser.uid}/avatars`, file, file.name);
      setPhotoURL(url);
    } catch (uploadErr) {
      setError(friendlyFirebaseError(uploadErr));
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await completeOnboarding({
        username,
        displayName,
        accountType,
        bio,
        photoURL,
      });
    } catch (err) {
      setError(friendlyFirebaseError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-[#F5F5F7] flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-lg w-full bg-[#121216] border border-[#26262E] rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-bold tracking-tight">Set up your studio profile</h1>
          <p className="text-sm text-[#8E8E99]">
            Choose your unique handle so artists and producers can find and collaborate with you.
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="flex items-center gap-4">
            <Avatar src={photoURL} name={displayName || username || 'K'} size="xl" />
            <div className="space-y-1.5">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#1C1C24] hover:bg-[#252530] border border-[#2E2E3A] text-xs font-medium cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5 text-orange-400" />
                {uploading ? 'Uploading...' : 'Upload profile photo'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleAvatarUpload}
                  className="hidden"
                  disabled={uploading}
                />
              </label>
              <p className="text-xs text-[#71717A]">JPG, PNG, or WebP. Optional.</p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="onb-username" className="block text-xs font-medium text-[#A1A1AA]">
                Username
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[#71717A]">@</span>
                <input
                  id="onb-username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))}
                  maxLength={30}
                  placeholder="yourhandle"
                  className="w-full min-h-[44px] pl-7 pr-3 py-2 bg-[#18181F] border border-[#2B2B36] focus:border-orange-500 rounded-lg text-sm outline-none"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="onb-display" className="block text-xs font-medium text-[#A1A1AA]">
                Display name
              </label>
              <input
                id="onb-display"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={60}
                placeholder="Stage or studio name"
                className="w-full min-h-[44px] px-3 py-2 bg-[#18181F] border border-[#2B2B36] focus:border-orange-500 rounded-lg text-sm outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#A1A1AA]">Profile type</span>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setAccountType('artist')}
                className={`min-h-[48px] p-3 rounded-lg border text-left flex items-center gap-3 transition-colors cursor-pointer ${
                  accountType === 'artist'
                    ? 'bg-orange-500/15 border-orange-500 text-white'
                    : 'bg-[#18181F] border-[#2B2B36] text-[#A1A1AA] hover:text-white'
                }`}
              >
                <Mic className="w-4 h-4 text-orange-400 shrink-0" />
                <div>
                  <div className="text-sm font-medium leading-tight">Artist</div>
                  <div className="text-[11px] text-[#8E8E99]">Vocals &amp; releases</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setAccountType('producer')}
                className={`min-h-[48px] p-3 rounded-lg border text-left flex items-center gap-3 transition-colors cursor-pointer ${
                  accountType === 'producer'
                    ? 'bg-orange-500/15 border-orange-500 text-white'
                    : 'bg-[#18181F] border-[#2B2B36] text-[#A1A1AA] hover:text-white'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4 text-orange-400 shrink-0" />
                <div>
                  <div className="text-sm font-medium leading-tight">Producer</div>
                  <div className="text-[11px] text-[#8E8E99]">Beats &amp; mixing</div>
                </div>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="onb-bio" className="block text-xs font-medium text-[#A1A1AA]">
              Bio
            </label>
            <textarea
              id="onb-bio"
              rows={3}
              maxLength={500}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Genres, DAW setup, credits, or what you're looking to collaborate on..."
              className="w-full px-3 py-2.5 bg-[#18181F] border border-[#2B2B36] focus:border-orange-500 rounded-lg text-sm outline-none resize-none"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => logout()}
              className="px-4 py-2.5 text-xs text-[#8E8E99] hover:text-white cursor-pointer"
            >
              Sign out
            </button>
            <button
              type="submit"
              disabled={busy || uploading}
              className="min-h-[44px] px-6 py-2.5 bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
            >
              {busy ? 'Creating profile...' : 'Enter KAIZE STUDIOS'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
