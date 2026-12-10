import { getServerEnv, isFirestoreConfigured } from "@/lib/env";
import { FirestoreRepository } from "./firestore-repository";
import { MemoryRepository } from "./memory-repository";
import type { LostFoundRepository } from "./repository";

let sharedRepo: LostFoundRepository | null = null;

export function getRepository(): LostFoundRepository {
  if (sharedRepo) {
    return sharedRepo;
  }
  const env = getServerEnv();
  sharedRepo = isFirestoreConfigured(env)
    ? new FirestoreRepository()
    : new MemoryRepository({ withSeed: true });
  return sharedRepo;
}

export function resetRepositoryForTests(customRepo?: LostFoundRepository): void {
  sharedRepo = customRepo ?? new MemoryRepository({ withSeed: true });
}

export type { LostFoundRepository };
export { MemoryRepository, FirestoreRepository };
