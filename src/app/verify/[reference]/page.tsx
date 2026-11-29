import { VerificationResultPage } from "./verification-result-page";

export default async function Page({
  params,
}: {
  params: Promise<{ reference: string }>;
}) {
  const { reference } = await params;
  return <VerificationResultPage reference={reference} />;
}