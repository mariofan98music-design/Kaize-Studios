import React from 'react';
import { Bell, Check, CheckCheck, Users, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  markAllNotificationsRead,
  markNotificationRead,
  respondToInvitation,
} from '../lib/firestoreApi';
import { friendlyFirebaseError } from '../lib/validation';
import { AppNotification, Invitation } from '../types/kaize';
import { Avatar } from './Avatar';
import { useToast } from './Toast';

interface NotificationsViewProps {
  notifications: AppNotification[];
  invitations: Invitation[];
  onRefresh: () => void;
  onOpenProfile: (uid: string) => void;
  onOpenProject: (projectId: string) => void;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  notifications,
  invitations,
  onRefresh,
  onOpenProfile,
  onOpenProject,
}) => {
  const { profile } = useAuth();
  const { notify } = useToast();

  const pendingInvites = invitations.filter((i) => i.status === 'pending');

  const handleInviteResponse = async (inv: Invitation, accept: boolean) => {
    if (!profile) return;
    try {
      await respondToInvitation(profile, inv, accept);
      notify(accept ? `Joined "${inv.projectTitle}".` : 'Invitation declined.', 'success');
      onRefresh();
      if (accept) onOpenProject(inv.projectId);
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    }
  };

  const handleMarkRead = async (n: AppNotification) => {
    if (!n.read) {
      await markNotificationRead(n.id);
      onRefresh();
    }
    if (n.type === 'follow') onOpenProfile(n.actorId);
    else if (n.type === 'collab_invite' || n.type === 'collab_accepted' || n.type === 'project_update') {
      onOpenProject(n.targetId);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-display text-2xl font-bold tracking-tight">Notifications</h1>
        {notifications.some((n) => !n.read) && (
          <button
            type="button"
            onClick={async () => {
              await markAllNotificationsRead(notifications);
              onRefresh();
            }}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg bg-[#18181F] hover:bg-[#22222C] border border-[#2A2A35] text-xs font-medium cursor-pointer"
          >
            <CheckCheck className="w-3.5 h-3.5 text-orange-400" />
            Mark all read
          </button>
        )}
      </div>

      {/* Collaboration Invitations */}
      {pendingInvites.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Users className="w-4 h-4 text-orange-400" />
            <span>Collaboration Invitations</span>
          </div>
          <div className="space-y-2.5">
            {pendingInvites.map((inv) => (
              <div
                key={inv.id}
                className="bg-[#14141A] border border-orange-500/30 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold">{inv.projectTitle}</div>
                  <div className="text-xs text-[#A1A1AA]">
                    Invited by @{inv.inviterUsername} · Role: <span className="capitalize text-orange-300">{inv.role}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleInviteResponse(inv, true)}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Accept
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInviteResponse(inv, false)}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg bg-[#1D1D25] hover:bg-[#272733] border border-[#2F2F3B] text-xs text-[#A1A1AA] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Activity List */}
      {notifications.length === 0 ? (
        <div className="bg-[#121216] border border-[#24242D] rounded-xl p-10 text-center space-y-2">
          <Bell className="w-6 h-6 text-[#6B6B76] mx-auto" />
          <h2 className="font-display text-base font-semibold">No notifications yet</h2>
          <p className="text-xs text-[#8E8E99]">
            Real followers, likes, comments, reposts, and collaboration updates will appear here.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#1E1E26] bg-[#121216] border border-[#24242D] rounded-xl overflow-hidden">
          {notifications.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => handleMarkRead(n)}
              className={`w-full p-4 text-left flex items-center gap-3 hover:bg-[#18181F] transition-colors cursor-pointer ${
                !n.read ? 'bg-orange-500/5' : ''
              }`}
            >
              <Avatar src={n.actorPhotoURL} name={n.actorDisplayName} size="md" />
              <div className="flex-1 min-w-0">
                <p className="text-sm text-[#E4E4E7] leading-snug">{n.message}</p>
                <p className="text-xs text-[#71717A] mt-0.5 capitalize">
                  {n.type.replace('_', ' ')} {!n.read ? '· Unread' : ''}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
