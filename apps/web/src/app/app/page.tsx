import { redirect } from "next/navigation";

/** Phase 10: canonical workspace alias. */
export default function AppIndexPage() {
  redirect("/dashboard");
}
