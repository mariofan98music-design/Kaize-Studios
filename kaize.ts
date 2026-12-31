export type AccountType = 'artist' | 'producer';

export interface UserProfile {
  uid: string;
  username: string;
  usernameLower: string;
  displayName: string;
  photoURL: string;
  bio: string;
  accountType: AccountType;
  followersCount: number;
  followingCount: number;
  postsCount: number;
  projectsCount: number;
  createdAt: any;
  updatedAt: any;
}

export interface UserPrivate {
  uid: string;
  email: string;
  emailVerified: boolean;
  updatedAt: any;
}

export type PostType = 'song' | 'beat' | 'video' | 'update' | 'project';

export interface Post {
  id: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorPhotoURL: string;
  authorType: AccountType;
  type: PostType;
  title: string;
  description: string;
  genre: string;
  bpm?: number;
  keySignature?: string;
  mediaUrl: string;
  mediaType: string;
  mediaFileName: string;
  durationSec: number;
  waveformPeaks: number[];
  projectId: string;
  likesCount: number;
  commentsCount: number;
  repostsCount: number;
  playsCount: number;
  isPublic: boolean;
  createdAt: any;
  updatedAt: any;
}

export interface PostComment {
  id: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorPhotoURL: string;
  text: string;
  createdAt: any;
}

export type NotificationType =
  | 'follow'
  | 'like'
  | 'comment'
  | 'repost'
  | 'mention'
  | 'collab_invite'
  | 'collab_accepted'
  | 'project_update';

export interface AppNotification {
  id: string;
  recipientId: string;
  actorId: string;
  actorUsername: string;
  actorDisplayName: string;
  actorPhotoURL: string;
  type: NotificationType;
  targetId: string;
  targetTitle: string;
  message: string;
  read: boolean;
  createdAt: any;
}

// ------------------------------------------------------------------
// DAW, Mixer & Effects Engine Types
// ------------------------------------------------------------------
export type EffectType =
  | 'eq'
  | 'compressor'
  | 'limiter'
  | 'gate'
  | 'deesser'
  | 'pitch_correction'
  | 'reverb'
  | 'delay'
  | 'chorus'
  | 'distortion'
  | 'saturation'
  | 'stereo_widener'
  | 'vocal_doubler'
  | 'multiband_comp';

export interface AudioEffect {
  id: string;
  type: EffectType;
  name: string;
  enabled: boolean;
  params: Record<string, number | string | boolean>;
}

export interface AudioClip {
  id: string;
  name: string;
  startTime: number; // seconds on timeline
  duration: number; // seconds rendered
  offset: number; // source offset in seconds
  sourceDuration: number; // total source buffer length
  volume: number; // 0..2
  fadeIn: number; // seconds
  fadeOut: number; // seconds
  audioUrl?: string; // optional cloud URL (Firebase Storage)
  localKey: string; // IndexedDB blob/buffer key
  peaks: number[]; // cached normalized waveform peaks (<= 160 points)
  muted?: boolean;
  looped?: boolean;
  pitchShift?: number; // semitones (-12..12)
  timeStretch?: number; // speed/stretch ratio (0.5..2.0)
}

export interface Track {
  id: string;
  name: string;
  color: string;
  type: 'audio' | 'vocal' | 'beat' | 'instrument';
  volume: number; // 0..1.5 (1.0 = 0 dB)
  pan: number; // -1..1
  muted: boolean;
  solo: boolean;
  armed: boolean;
  monitor: boolean;
  inputGain: number; // 0..2
  routing: 'master' | 'vocal_bus' | 'drum_bus';
  effects: AudioEffect[];
  clips: AudioClip[];
}

export interface StudioProject {
  id: string;
  ownerId: string;
  ownerUsername: string;
  title: string;
  description: string;
  bpm: number;
  timeSignature: string;
  musicalKey: string;
  isPublic: boolean;
  collaboratorIds: string[];
  masterVolume: number;
  masterEffects: AudioEffect[];
  tracks: Track[];
  genre?: string;
  coverUrl?: string;
  durationSec?: number;
  version: number;
  lastEditedBy: string;
  lastEditedByName: string;
  createdAt: any;
  updatedAt: any;
}

export type CollaboratorRole = 'owner' | 'editor' | 'viewer';

export interface ProjectCollaborator {
  userId: string;
  username: string;
  displayName: string;
  photoURL: string;
  role: CollaboratorRole;
  addedBy: string;
  addedAt: any;
}

export interface ProjectComment {
  id: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  timeSec: number;
  text: string;
  createdAt: any;
}

export interface Invitation {
  id: string;
  projectId: string;
  projectTitle: string;
  inviterId: string;
  inviterUsername: string;
  inviteeId: string;
  inviteeUsername: string;
  inviteeEmail: string;
  role: 'editor' | 'viewer';
  status: 'pending' | 'accepted' | 'declined';
  inviteCode: string;
  createdAt: any;
  updatedAt: any;
}

export type PresetCategory = 'vocal' | 'rap' | 'singing' | 'mixing' | 'custom';

export interface AudioPreset {
  id: string;
  ownerId: string;
  ownerUsername: string;
  name: string;
  category: PresetCategory;
  description: string;
  effects: AudioEffect[];
  isPublic: boolean;
  isBuiltIn?: boolean;
  createdAt?: any;
  updatedAt?: any;
}

export type SampleCategory =
  | 'drum_kit'
  | '808'
  | 'kick'
  | 'snare'
  | 'hihat'
  | 'percussion'
  | 'melody'
  | 'loop'
  | 'fx'
  | 'sample';

export interface SoundSample {
  id: string;
  name: string;
  category: SampleCategory;
  packName: string;
  bpm: number;
  keySignature: string;
  durationSec: number;
  audioUrl?: string;
  synthType?: string; // built-in Web Audio synthesized studio sound engine
  ownerId?: string;
  localKey?: string;
  isUserSample?: boolean;
}

export type AppRoute =
  | 'home'
  | 'search'
  | 'community'
  | 'services'
  | 'studio'
  | 'sounds'
  | 'presets'
  | 'beat_packs'
  | 'projects'
  | 'project_detail'
  | 'notifications'
  | 'profile';
