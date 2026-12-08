import prisma from '@/lib/prisma';
import { INITIAL_ITEMS } from '@/lib/mockData';
import {
  AdaptiveUserProfile,
  createInitialProfile,
  InteractionEvent,
  updateAdaptiveProfile,
} from '@/lib/adaptiveMlEngine';
import { Item } from '@/types';

// In-memory adaptive profile cache per user/session key
const profileStore = new Map<string, AdaptiveUserProfile>();

export function getServerProfile(key: string): AdaptiveUserProfile {
  const existing = profileStore.get(key);
  if (existing) return existing;
  const fresh = createInitialProfile();
  profileStore.set(key, fresh);
  return fresh;
}

export function setServerProfile(key: string, profile: AdaptiveUserProfile): void {
  profileStore.set(key, profile);
}

export function applyServerFeedback(key: string, event: InteractionEvent): AdaptiveUserProfile {
  const current = getServerProfile(key);
  const updated = updateAdaptiveProfile(current, event);
  profileStore.set(key, updated);
  return updated;
}

export async function loadCatalogForMl(): Promise<Item[]> {
  try {
    const dbItems = await prisma.item.findMany({
      where: { isAvailable: true },
      include: {
        seller: {
          select: {
            id: true,
            name: true,
            email: true,
            university: true,
            role: true,
            avatarUrl: true,
            verifiedStudent: true,
            phone: true,
            dormLocation: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return dbItems.map((it) => ({
      ...it,
      createdAt: it.createdAt.toISOString(),
    })) as unknown as Item[];
  } catch {
    return INITIAL_ITEMS.filter((it) => it.isAvailable);
  }
}
