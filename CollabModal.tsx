import React, { useEffect, useState } from 'react';
import { Copy, MessageSquare, Send, UserPlus, Users, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  addProjectComment,
  fetchProjectCollaborators,
  fetchProjectComments,
  sendCollaborationInvite,
  updateCollaboratorRole,
} from '../lib/firestoreApi';
import { formatDuration, friendlyFirebaseError } from '../lib/validation';
import { ProjectCollaborator, ProjectComment, StudioProject } from '../types/kaize';
import { Avatar } from './Avatar';
import { useToast } from './Toast';

interface CollabModalProps {
  project: StudioProject;
  currentTimeSec: number;
  onClose: () => void;
}

export const CollabModal: React.FC<CollabModalProps> = ({
  project,
  currentTimeSec,
  onClose,
}) => {
  const { profile, emailVerified } = useAuth();
  const { notify } = useToast();
  const [collaborators, setCollaborators] = useState<ProjectCollaborator[]>([]);
  const [comments, setComments] = useState<ProjectComment[]>([]);
  const [inviteTarget, setInviteTarget] = useState('');
  const [inviteRole, setInviteRole] = useState<'editor' | 'viewer'>('editor');
  const [commentText, setCommentText] = useState('');
  const [busy, setBusy] = useState(false);

  const isOwner = profile?.uid === project.ownerId;

  useEffect(() => {
    Promise.all([
      fetchProjectCollaborators(project.id),
      fetchProjectComments(project.id),
    ])
      .then(([collabs, cmts]) => {
        setCollaborators(collabs);
        setComments(cmts);
      })
      .catch((err) => notify(friendlyFirebaseError(err), 'error'));
  }, [project.id, notify]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !inviteTarget.trim()) return;
    if (!emailVerified) {
      notify('Verify your email to invite collaborators.', 'error');
      return;
    }
    setBusy(true);
    try {
      const inv = await sendCollaborationInvite(profile, project, {
        usernameOrEmail: inviteTarget.trim(),
        role: inviteRole,
      });
      setInviteTarget('');
      notify(
        inv.inviteeUsername
          ? `Invitation sent to @${inv.inviteeUsername}.`
          : `Invitation recorded for ${inv.inviteeEmail}.`,
        'success'
      );
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyInviteLink = async () => {
    const link = `${window.location.origin}/?project=${encodeURIComponent(project.id)}`;
    try {
      await navigator.clipboard.writeText(link);
      notify('Project collaboration link copied.', 'success');
    } catch {
      notify('Unable to copy link automatically.', 'info');
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !commentText.trim()) return;
    if (!emailVerified) {
      notify('Verify your email to post comments.', 'error');
      return;
    }
    const text = commentText.trim();
    setCommentText('');
    try {
      const id = await addProjectComment(profile, project.id, currentTimeSec, text);
      setComments((prev) => [
        ...prev,
        {
          id,
          authorId: profile.uid,
          authorUsername: profile.username,
          authorDisplayName: profile.displayName,
          timeSec: currentTimeSec,
          text,
          createdAt: null,
        },
      ]);
    } catch (err) {
      setCommentText(text);
      notify(friendlyFirebaseError(err), 'error');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl max-h-[90vh] bg-[#131318] border border-[#2A2A35] rounded-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-[#24242E] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-orange-400" />
            <h2 className="font-display text-base font-semibold">Collaborate — {project.title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-[#8E8E99] hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Invite Form */}
          {isOwner && (
            <form onSubmit={handleInvite} className="space-y-2.5">
              <label className="text-xs font-semibold block">Invite by @username or email</label>
              <div className="flex flex-wrap sm:flex-nowrap gap-2">
                <input
                  value={inviteTarget}
                  onChange={(e) => setInviteTarget(e.target.value)}
                  placeholder="@producer or name@email.com"
                  className="flex-1 min-h-[42px] px-3 bg-[#191921] border border-[#2B2B37] focus:border-orange-500 rounded-lg text-sm outline-none"
                />
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as 'editor' | 'viewer')}
                  className="min-h-[42px] px-3 bg-[#191921] border border-[#2B2B37] rounded-lg text-xs outline-none"
                >
                  <option value="editor">Editor</option>
                  <option value="viewer">Viewer</option>
                </select>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Invite
                </button>
              </div>
            </form>
          )}

          {/* Share Link */}
          <button
            type="button"
            onClick={handleCopyInviteLink}
            className="w-full min-h-[40px] px-4 rounded-lg bg-[#1A1A23] hover:bg-[#23232F] border border-[#2C2C38] text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-orange-400" />
            Copy session link
          </button>

          {/* Collaborators List */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-[#A1A1AA]">
              Collaborators ({collaborators.length})
            </h3>
            <div className="divide-y divide-[#202029] bg-[#17171E] border border-[#262632] rounded-xl">
              {collaborators.map((c) => (
                <div key={c.userId} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar src={c.photoURL} name={c.displayName} size="sm" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{c.displayName}</div>
                      <div className="text-[11px] text-[#8E8E99] truncate">@{c.username}</div>
                    </div>
                  </div>

                  {isOwner && c.userId !== project.ownerId ? (
                    <select
                      value={c.role}
                      onChange={async (e) => {
                        const role = e.target.value as 'editor' | 'viewer';
                        await updateCollaboratorRole(project.id, c, role);
                        setCollaborators((prev) =>
                          prev.map((x) => (x.userId === c.userId ? { ...x, role } : x))
                        );
                        notify(`Updated @${c.username} to ${role}.`, 'success');
                      }}
                      className="h-8 px-2 bg-[#111116] border border-[#2C2C38] rounded-md text-xs outline-none"
                    >
                      <option value="editor">Editor</option>
                      <option value="viewer">Viewer</option>
                    </select>
                  ) : (
                    <span className="text-[11px] text-orange-300 capitalize font-medium">
                      {c.role}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Time-stamped Comments */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-[#A1A1AA] flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-orange-400" />
              Session Notes
            </h3>
            <form onSubmit={handlePostComment} className="flex gap-2">
              <input
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                maxLength={1000}
                placeholder={`Leave note at ${formatDuration(currentTimeSec)}...`}
                className="flex-1 min-h-[40px] px-3 bg-[#191921] border border-[#2B2B37] focus:border-orange-500 rounded-lg text-xs outline-none"
              />
              <button
                type="submit"
                disabled={!commentText.trim()}
                className="min-w-[40px] min-h-[40px] rounded-lg bg-orange-500 hover:bg-orange-600 disabled:opacity-40 text-white flex items-center justify-center cursor-pointer"
                aria-label="Add session note"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>

            {comments.length === 0 ? (
              <p className="text-xs text-[#71717A]">No session notes yet.</p>
            ) : (
              <div className="space-y-2">
                {comments.map((cm) => (
                  <div key={cm.id} className="p-3 rounded-lg bg-[#17171E] text-xs space-y-1">
                    <div className="flex items-center justify-between text-[#8E8E99]">
                      <span className="font-semibold text-[#E4E4E7]">@{cm.authorUsername}</span>
                      <span className="font-mono tabular-nums text-orange-400">
                        {formatDuration(cm.timeSec)}
                      </span>
                    </div>
                    <p className="text-[#C4C4CC]">{cm.text}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
