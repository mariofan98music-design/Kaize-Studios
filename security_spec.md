# KAIZE STUDIOS Security Specification

## 1. Data Invariants
1. Public user profiles (`/users/{userId}`) never contain private PII (`email`, `phone`, `address`). Private account email resides solely in `/users_private/{userId}`, readable and writable only by `request.auth.uid == userId`.
2. Usernames are globally unique via `/usernames/{usernameLower}` where `uid == request.auth.uid`.
3. Every post (`/posts/{postId}`) has an immutable `authorId` matching `request.auth.uid` on creation. Non-authors can only adjust aggregate counter fields (`likesCount`, `commentsCount`, `repostsCount`, `playsCount`) through action-scoped updates.
4. Every DAW project (`/projects/{projectId}`) enforces ownership (`ownerId`) and collaborator roles via `/projects/{projectId}/collaborators/{uid}` (`owner`, `editor`, `viewer`). Only owners can delete a project or modify collaborator permissions.
5. Notifications (`/notifications/{notificationId}`) can only be read, listed, updated (`read` toggle), or deleted by `recipientId == request.auth.uid`. Actors can create notifications where `actorId == request.auth.uid`.
6. Invitations (`/invitations/{invitationId}`) can only be read/updated by the inviter or invitee.
7. Every timestamp field (`createdAt`, `updatedAt`, `addedAt`) must equal `request.time`.
8. Every document ID path variable is validated with `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Cross-user profile overwrite**: User A attempts to update `/users/userB`.
2. **PII snooping**: User A attempts to read `/users_private/userB`.
3. **Username hijack**: User A creates `/usernames/takenname` already owned by User B.
4. **Post author spoofing**: User A creates `/posts/p1` with `authorId: "userB"`.
5. **Shadow field injection**: User A updates `/posts/p1` adding `isVerified: true`.
6. **Counter poisoning**: User B updates `/posts/p1` setting `likesCount: 999999` or changing `title`.
7. **Unauthorized project read**: User C (not owner, not collaborator) reads a private project (`isPublic: false`).
8. **Viewer write escalation**: Collaborator with `role: "viewer"` updates `/projects/p1` tracks.
9. **Notification eavesdropping**: User A queries `/notifications` with `recipientId == "userB"`.
10. **Forged notification actor**: User A creates a notification with `actorId: "userB"`.
11. **ID poisoning**: User A writes `/posts/` with a 1500-character or punctuation-filled document ID.
12. **Client timestamp forgery**: User A creates `/posts/p2` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
