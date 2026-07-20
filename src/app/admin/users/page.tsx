import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import UsersClient from "./UsersClient";

export default async function AdminUsersPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "admin") redirect("/");
  return <UsersClient currentUserId={user.id} />;
}
