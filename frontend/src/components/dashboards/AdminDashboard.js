
"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

const stats = [
  { key: "totalUsers", title: "Total Users", icon: "👥", color: "bg-blue-50 text-blue-600" },
  { key: "totalSellers", title: "Total Sellers", icon: "🏪", color: "bg-purple-50 text-purple-600" },
  { key: "totalProducts", title: "Total Products", icon: "📦", color: "bg-orange-50 text-orange-600" },
  { key: "totalOrders", title: "Total Orders", icon: "🛒", color: "bg-green-50 text-green-600" }
];

const navigation = [
  { label: "Overview", icon: "▦", href: "/dashboard", active: true },
  { label: "Users", icon: "♙", href: "/admin/users" },
  { label: "Products", icon: "▤", href: "/admin/products" },
  { label: "Orders", icon: "🛍", href: "/admin/orders" },
  { label: "Categories", icon: "◫", href: "/admin/categories" },
  { label: "Reports", icon: "▥", href: "/admin/reports" }
];

export default function AdminDashboard() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const user = session?.user;
  const userId = user?.id;
  const [dashboardData, setDashboardData] = useState(null);
  const [dataError, setDataError] = useState("");
  const [dataLoading, setDataLoading] = useState(true);

  useEffect(() => {
    if (isPending || !userId) return undefined;

    let active = true;
    const loadDashboard = async () => {
      try {
        const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "");
        if (!apiBaseUrl) throw new Error("The backend API URL is not configured.");

        const response = await fetch(`${apiBaseUrl}/api/admin/dashboard`, {
          credentials: "include",
          cache: "no-store"
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "Unable to load dashboard data.");

        if (active) {
          setDashboardData(result);
          setDataError("");
          setDataLoading(false);
        }
      } catch (error) {
        if (active) {
          setDataError(error.message || "Unable to load dashboard data.");
          setDataLoading(false);
        }
      }
    };

    loadDashboard();
    const refreshTimer = window.setInterval(loadDashboard, 30000);
    return () => {
      active = false;
      window.clearInterval(refreshTimer);
    };
  }, [isPending, userId]);

  const handleLogout = async () => {
    await authClient.signOut();
    router.replace("/login");
    router.refresh();
  };

  if (isPending || !user) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center">
        <div className="text-center">
          <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-blue-100 border-t-blue-600" />
          <p className="mt-4 text-sm text-gray-500">
            Loading admin dashboard...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f6f8fc] text-gray-800">
      <div className="flex">
        <aside className="hidden min-h-screen w-64 shrink-0 flex-col border-r border-gray-200 bg-white lg:flex">
          <div className="flex h-20 items-center gap-3 border-b border-gray-100 px-6">
            <Image
              src="/image/logo.png"
              alt="ShopSmart"
              width={40}
              height={40}
              className="h-10 w-10 object-contain"
            />
            <div>
              <h1 className="text-xl font-bold tracking-tight text-gray-900">
                ShopSmart
              </h1>
              <p className="text-xs text-gray-400">Administration</p>
            </div>
          </div>

          <div className="px-4 py-6">
            <p className="mb-3 px-3 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
              Main Menu
            </p>

            <nav className="space-y-1">
              {navigation.map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  className={`flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium transition ${
                    item.active
                      ? "bg-blue-50 text-blue-700"
                      : "text-gray-500 hover:bg-gray-50 hover:text-gray-900"
                  }`}
                >
                  <span className="w-5 text-center text-lg">{item.icon}</span>
                  {item.label}
                  {item.label === "Users" && dashboardData && (
                    <span className="ml-auto rounded-full bg-blue-100 px-2 py-0.5 text-xs text-blue-700">
                      {dashboardData.stats.totalUsers.toLocaleString()}
                    </span>
                  )}
                </Link>
              ))}
            </nav>

            <p className="mb-3 mt-9 px-3 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
              Preferences
            </p>

            <Link
              href="/admin/settings"
              className="flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium text-gray-500 transition hover:bg-gray-50 hover:text-gray-900"
            >
              <span className="w-5 text-center text-lg">⚙</span>
              Settings
            </Link>
          </div>

          <div className="mt-auto border-t border-gray-100 p-4">
            <div className="flex items-center gap-3 rounded-xl bg-gray-50 p-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-600 font-semibold text-white">
                {(user.name || "A").charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-gray-800">
                  {user.name}
                </p>
                <p className="text-xs text-gray-400">Administrator</p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="mt-3 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-gray-500 transition hover:bg-red-50 hover:text-red-600"
            >
              <span className="text-lg">↪</span>
              Sign out
            </button>
          </div>
        </aside>

        <main className="min-w-0 flex-1">
          <header className="flex min-h-20 items-center justify-between border-b border-gray-200 bg-white px-5 sm:px-8">
            <div>
              <p className="text-sm text-gray-400">Pages / Overview</p>
              <h2 className="mt-1 text-xl font-bold text-gray-900">
                Dashboard
              </h2>
            </div>

            <div className="flex items-center gap-3">
              <button
                aria-label="Notifications"
                className="relative flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 text-lg text-gray-500 hover:bg-gray-50"
              >
                ♧
                <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-red-500" />
              </button>
              <div className="hidden text-right sm:block">
                <p className="text-sm font-semibold text-gray-800">
                  {user.name}
                </p>
                <p className="text-xs text-gray-400">Admin</p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-600 font-semibold text-white">
                {(user.name || "A").charAt(0).toUpperCase()}
              </div>
            </div>
          </header>

          <div className="space-y-7 p-5 sm:p-8">
            <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <h3 className="text-2xl font-bold text-gray-900">
                  Welcome back, {user.name?.split(" ")[0] || "Admin"}!
                </h3>
                <p className="mt-1 text-sm text-gray-500">
                  Here&apos;s what&apos;s happening with your store today.
                </p>
              </div>
              <span className="w-fit rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm text-gray-500">
                ShopSmart Administration
              </span>
            </section>

            {dataError && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                Dashboard data could not be loaded: {dataError}
              </div>
            )}

            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {stats.map((stat) => (
                <div
                  key={stat.title}
                  className="rounded-xl border border-gray-200 bg-white p-5"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-gray-500">
                      {stat.title}
                    </p>
                    <span
                      className={`flex h-10 w-10 items-center justify-center rounded-lg text-lg ${stat.color}`}
                    >
                      {stat.icon}
                    </span>
                  </div>
                  <div className="mt-4 flex items-end justify-between">
                    <h3 className="text-2xl font-bold tracking-tight text-gray-900">
                      {dashboardData?.stats?.[stat.key]?.toLocaleString?.() ?? (dataLoading ? "…" : "—")}
                    </h3>
                  </div>
                  <p className="mt-1 text-xs text-gray-400">
                    Live database total
                  </p>
                </div>
              ))}
            </section>

            <p className="-mt-4 text-right text-[11px] text-gray-400">
              {dashboardData?.updatedAt
                ? `Last updated ${new Date(dashboardData.updatedAt).toLocaleTimeString()}`
                : dataLoading ? "Connecting to live data…" : "Live data unavailable"}
              {dashboardData?.updatedAt && " · refreshes every 30 seconds"}
            </p>

            <section className="grid gap-6 xl:grid-cols-3">
              <div className="overflow-hidden rounded-xl border border-gray-200 bg-white xl:col-span-2">
                <div className="flex items-center justify-between border-b border-gray-100 px-5 py-5">
                  <div>
                    <h3 className="font-bold text-gray-900">Recent Users</h3>
                    <p className="mt-1 text-xs text-gray-400">
                      Latest registered accounts
                    </p>
                  </div>
                  <Link
                    href="/admin/users"
                    className="text-sm font-semibold text-blue-600 hover:text-blue-700"
                  >
                    View all →
                  </Link>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] text-left text-sm">
                    <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-400">
                      <tr>
                        <th className="px-5 py-3 font-medium">User</th>
                        <th className="px-5 py-3 font-medium">Role</th>
                        <th className="px-5 py-3 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {(dashboardData?.recentUsers || []).map((userItem) => (
                        <tr key={userItem.email}>
                          <td className="px-5 py-4">
                            <div className="flex items-center gap-3">
                              <div
                                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${userItem.role === "seller" ? "bg-purple-100 text-purple-700" : "bg-blue-100 text-blue-700"}`}
                              >
                                {userItem.name.split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("").toUpperCase()}
                              </div>
                              <div>
                                <p className="font-semibold text-gray-800">
                                  {userItem.name}
                                </p>
                                <p className="mt-0.5 text-xs text-gray-400">
                                  {userItem.email}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-5 py-4">
                            <span className="rounded-md bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600">
                              {userItem.role.charAt(0).toUpperCase() + userItem.role.slice(1)}
                            </span>
                          </td>
                          <td className="px-5 py-4">
                            <span
                              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                                userItem.emailVerified
                                  ? "text-green-600"
                                  : "text-slate-500"
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  userItem.emailVerified
                                    ? "bg-green-500"
                                    : "bg-slate-400"
                                }`}
                              />
                              {userItem.emailVerified ? "Verified" : "Unverified"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!dataLoading && !dataError && (dashboardData?.recentUsers || []).length === 0 && (
                    <p className="px-5 py-8 text-center text-sm text-gray-500">No users have registered yet.</p>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-gray-200 bg-white">
                <div className="border-b border-gray-100 px-5 py-5">
                  <h3 className="font-bold text-gray-900">Recent Activity</h3>
                  <p className="mt-1 text-xs text-gray-400">
                    Latest platform updates
                  </p>
                </div>
                <div className="space-y-5 p-5">
                  {(dashboardData?.activities || []).map((activity, index) => (
                    <div key={activity.title} className="flex gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${activity.role === "seller" ? "bg-purple-50" : index % 2 === 0 ? "bg-blue-50" : "bg-orange-50"}`}
                      >
                        {activity.role === "seller" ? "🏪" : "👤"}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-800">
                          {activity.title}
                        </p>
                        <p className="mt-1 text-xs text-gray-500">
                          {activity.description}
                        </p>
                        <p className="mt-1 text-[11px] text-gray-400">
                          {activity.time}
                        </p>
                      </div>
                    </div>
                  ))}
                  {!dataLoading && !dataError && (dashboardData?.activities || []).length === 0 && (
                    <p className="py-3 text-sm text-gray-500">No recent activity yet.</p>
                  )}
                </div>
              </div>
            </section>

            <section className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <h3 className="font-bold text-gray-900">
                    User Management
                  </h3>
                  <p className="mt-1 text-sm text-gray-500">
                    Manage customer, seller and administrator accounts.
                  </p>
                </div>
                <Link
                  href="/admin/users"
                  className="w-fit rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700"
                >
                  Manage Users →
                </Link>
              </div>
            </section>

            <p className="pb-2 text-center text-xs text-gray-400">
              © {new Date().getFullYear()} ShopSmart. Admin Panel.
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
