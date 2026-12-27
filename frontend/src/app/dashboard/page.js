"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import AdminDashboard from "@/components/dashboards/AdminDashboard";

function DashboardLoading() {
  return (
    <div className="flex min-h-[70vh] items-center justify-center">
      <div className="text-center">
        <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-blue-100 border-t-blue-600" />
        <p className="mt-4 text-sm text-slate-500">Loading your dashboard...</p>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const user = session?.user;
  const role = String(user?.role || "customer").toLowerCase();

  useEffect(() => {
    if (!isPending && !user) router.replace("/login");
  }, [isPending, router, user]);

  if (isPending || !user) return <DashboardLoading />;
  if (role === "admin") return <AdminDashboard />;

  if (role === "seller") {
    return (
      <main className="min-h-[70vh] bg-slate-50 px-5 py-12 sm:px-8">
        <section className="mx-auto max-w-5xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-[.16em] text-orange-600">Seller workspace</p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-[#071b3b]">Seller Dashboard</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">Welcome back, {user.name || "Seller"}. Your store tools will be available here.</p>
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {["Manage products", "Review orders", "View store performance"].map((item) => (
              <div key={item} className="rounded-xl border border-slate-200 bg-slate-50 p-5">
                <p className="text-sm font-semibold text-slate-800">{item}</p>
                <p className="mt-2 text-xs text-slate-500">Seller tools are coming soon.</p>
              </div>
            ))}
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-[70vh] bg-slate-50 px-5 py-12 sm:px-8">
      <section className="mx-auto max-w-5xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="text-xs font-bold uppercase tracking-[.16em] text-orange-600">Your ShopSmart account</p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-[#071b3b]">Customer Dashboard</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">Welcome back, {user.name || "Shopper"}!</p>
        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          {["Your orders", "Saved items", "Account details"].map((item) => (
            <div key={item} className="rounded-xl border border-slate-200 bg-slate-50 p-5">
              <p className="text-sm font-semibold text-slate-800">{item}</p>
              <p className="mt-2 text-xs text-slate-500">Your shopping tools will be available here.</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
