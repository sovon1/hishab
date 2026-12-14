import MobileAuthClient from "./MobileAuthClient";

export default async function MobileAuthPage({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string }>;
}) {
  const params = await searchParams;
  return <MobileAuthClient inviteCode={params.invite?.trim() || undefined} />;
}
