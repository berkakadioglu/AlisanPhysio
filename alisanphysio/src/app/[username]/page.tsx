import ClientAddressPage, { addressMetadata } from "@/components/sign-in/client-address-page";

type Props = { params: Promise<{ username: string }> };

export async function generateMetadata({ params }: Props) {
  return addressMetadata([(await params).username]);
}

export default async function Page({ params }: Props) {
  return <ClientAddressPage segments={[(await params).username]} />;
}
