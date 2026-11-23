// The old /landing route now redirects to the real landing page at /.
import { redirect } from "next/navigation";

export default function LegacyLandingPage() {
  redirect("/");
}
