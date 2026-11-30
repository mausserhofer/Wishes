import type { Timestamp } from "firebase/firestore";

export type Status = "open" | "drawn";

export interface Settings {
  groupName: string;
  budget: string;
  drawAt: Timestamp;
  status: Status;
  adminUids: string[];
  drawnAt?: Timestamp;
  drawError?: string;
}

export interface Exclusion {
  a: string;
  b: string;
}

export interface AdminConfig {
  inviteCode: string;
  exclusions: Exclusion[];
}

export interface Member {
  displayName: string;
  joinedAt?: Timestamp;
  wishesUpdatedAt?: Timestamp | null;
}

export interface Wishes {
  text: string;
  updatedAt?: Timestamp;
}

export interface Assignment {
  recipientUid: string;
}

export type Role = "santa" | "recipient" | "system";

export interface Message {
  role: Role;
  text: string;
  createdAt?: Timestamp | null;
}

export type WithId<T> = T & { id: string };
