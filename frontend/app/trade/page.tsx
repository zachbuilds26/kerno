import { redirect } from "next/navigation";

/** Old /trade link kept working for bookmarks. */
export default function TradeRedirect() {
  redirect("/markets");
}
