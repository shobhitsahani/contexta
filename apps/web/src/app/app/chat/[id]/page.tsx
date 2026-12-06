import { redirect } from "next/navigation";

interface PageProps {
  params: Promise<{ id: string }>;
}

/** Phase 10: canonical chat alias used by the landing page and docs. */
export default async function AppChatPage({ params }: PageProps) {
  const { id } = await params;
  redirect(`/dashboard/${encodeURIComponent(id)}`);
}
