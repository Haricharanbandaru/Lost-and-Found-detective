import { DetectiveDashboard } from "@/components/DetectiveDashboard";
import { toPublicItem } from "@/domain/schemas";
import { getRepository } from "@/storage";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const repo = getRepository();
  const items = await repo.listItems();
  return <DetectiveDashboard initialItems={items.map(toPublicItem)} />;
}
