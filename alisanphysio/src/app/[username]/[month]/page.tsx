import ClientAddressPage, { addressMetadata } from "@/components/sign-in/client-address-page";

type Props = { params: Promise<{ username: string; month: string }> };

export async function generateMetadata({ params }: Props) {
  const { username, month } = await params;
  return addressMetadata([username, month]);
}

export default async function Page({ params }: Props) {
  const { username, month } = await params;
  return <ClientAddressPage segments={[username, month]} />;
}
