import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { pageTitle } from "@/lib/brand";
import { t } from "@/lib/i18n";
import { loadNutritionPlan, nutritionEnabled } from "@/lib/nutrition";
import { getLang } from "@/lib/i18n-server";
import { ClientNutritionView } from "./nutrition-content";

export async function generateMetadata(): Promise<Metadata> {
  return { title: pageTitle(t(await getLang(), "dash.tab.nutrition")) };
}

export default async function ClientNutritionPage() {
  const supabase = await createClient();
  const lang = await getLang();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (!await nutritionEnabled(supabase, user.id)) redirect("/dashboard");

  // RLS scopes the plan (and its meals/items) to the signed-in user only.
  const plan = await loadNutritionPlan(supabase, user.id);
  return <ClientNutritionView plan={plan} lang={lang} />;
}
