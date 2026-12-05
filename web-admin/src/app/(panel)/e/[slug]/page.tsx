import { redirect } from "next/navigation";

export default async function TenantHome({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  redirect(`/e/${encodeURIComponent(slug)}/inicio`);
}
