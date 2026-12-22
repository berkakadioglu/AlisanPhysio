import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/admin-auth";

/** The old client data page: what it held is on the client's page, so existing links lead there. */
export default async function AdminClientDataPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requireStaff();
  redirect(`/admin/clients/${id}`);
}
