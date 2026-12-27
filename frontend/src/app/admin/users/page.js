"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

const roles = ["customer", "seller", "admin"];

function roleLabel(role) {
  return role.charAt(0).toUpperCase() + role.slice(1);
}

export default function AdminUsersPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const user = session?.user;
  const currentUserId = user?.id;
  const isAdmin = String(user?.role || "").toLowerCase() === "admin";
  const [users, setUsers] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalUsers, setTotalUsers] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [updatingId, setUpdatingId] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setSearch(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (isPending) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (!isAdmin) router.replace("/dashboard");
  }, [isAdmin, isPending, router, user]);

  useEffect(() => {
    if (isPending || !currentUserId || !isAdmin) return undefined;

    let active = true;
    const loadUsers = async () => {
      setLoading(true);
      setError("");
      try {
        const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "");
        if (!apiBaseUrl) throw new Error("The backend API URL is not configured.");

        const params = new URLSearchParams({ page: String(page), limit: "20" });
        if (search) params.set("search", search);
        const response = await fetch(`${apiBaseUrl}/api/admin/users?${params}`, {
          credentials: "include",
          cache: "no-store"
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "Unable to load users.");

        if (active) {
          setUsers(result.users);
          setTotalPages(result.totalPages);
          setTotalUsers(result.total);
        }
      } catch (fetchError) {
        if (active) setError(fetchError.message || "Unable to load users.");
      } finally {
        if (active) setLoading(false);
      }
    };

    loadUsers();
    return () => {
      active = false;
    };
  }, [currentUserId, isAdmin, page, search, isPending]);

  async function updateRole(targetUser, nextRole) {
    if (targetUser.role === nextRole) return;
    setUpdatingId(targetUser.id);
    setError("");
    setNotice("");

    try {
      const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "");
      if (!apiBaseUrl) throw new Error("The backend API URL is not configured.");
      const response = await fetch(`${apiBaseUrl}/api/admin/users/${targetUser.id}/role`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: nextRole })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Unable to update role.");

      setUsers((currentUsers) => currentUsers.map((item) => item.id === result.user.id ? result.user : item));
      setNotice(`${result.user.name}'s role is now ${roleLabel(result.user.role)}.`);
    } catch (updateError) {
      setError(updateError.message || "Unable to update role.");
    } finally {
      setUpdatingId("");
    }
  }

  if (isPending || !user || !isAdmin) {
    return (
      <main className="flex min-h-[70vh] items-center justify-center">
        <div className="text-center">
          <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-blue-100 border-t-blue-600" />
          <p className="mt-4 text-sm text-slate-500">Loading user management...</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-[75vh] bg-slate-50 px-4 py-8 sm:px-8">
      <div className="mx-auto max-w-7xl">
        <Link href="/dashboard" className="text-sm font-semibold text-blue-700 hover:text-orange-600">← Back to dashboard</Link>
        <div className="mt-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.16em] text-orange-600">Administration</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#071b3b]">Manage users</h1>
            <p className="mt-2 text-sm text-slate-600">View every account and manage customer, seller, and admin roles.</p>
          </div>
          <p className="text-sm font-medium text-slate-500">{totalUsers.toLocaleString()} total users</p>
        </div>

        <section className="mt-7 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-4 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div>
              <h2 className="font-bold text-slate-900">All users</h2>
              <p className="mt-1 text-xs text-slate-500">Changing a role takes effect immediately.</p>
            </div>
            <label className="relative block w-full sm:max-w-xs">
              <span className="sr-only">Search users</span>
              <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">⌕</span>
              <input
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search name or email"
                className="w-full rounded-lg border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </label>
          </div>

          {error && <p role="alert" className="mx-4 mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 sm:mx-6">{error}</p>}
          {notice && <p role="status" className="mx-4 mt-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700 sm:mx-6">{notice}</p>}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-6 py-3 font-semibold">User</th>
                  <th className="px-6 py-3 font-semibold">Joined</th>
                  <th className="px-6 py-3 font-semibold">Email status</th>
                  <th className="px-6 py-3 font-semibold">Role</th>
                  <th className="px-6 py-3 text-right font-semibold">Manage role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((account) => (
                  <tr key={account.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-4">
                      <p className="font-semibold text-slate-900">{account.name}</p>
                      <p className="mt-1 text-xs text-slate-500">{account.email}</p>
                    </td>
                    <td className="px-6 py-4 text-slate-600">{account.createdAt ? new Date(account.createdAt).toLocaleDateString() : "—"}</td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center gap-2 text-xs font-semibold ${account.emailVerified ? "text-green-700" : "text-slate-500"}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${account.emailVerified ? "bg-green-500" : "bg-slate-400"}`} />
                        {account.emailVerified ? "Verified" : "Unverified"}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">{roleLabel(account.role)}</span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <select
                        aria-label={`Change role for ${account.name}`}
                        value={account.role}
                        disabled={Boolean(updatingId) || account.id === currentUserId}
                        onChange={(event) => updateRole(account, event.target.value)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-blue-500 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                      >
                        {roles.map((role) => <option key={role} value={role}>{roleLabel(role)}</option>)}
                      </select>
                      {account.id === currentUserId && <p className="mt-1 text-[10px] text-slate-400">Your role</p>}
                    </td>
                  </tr>
                ))}
                {!loading && users.length === 0 && (
                  <tr><td colSpan={5} className="px-6 py-12 text-center text-sm text-slate-500">{search ? "No users match your search." : "No users found."}</td></tr>
                )}
                {loading && users.length === 0 && (
                  <tr><td colSpan={5} className="px-6 py-12 text-center text-sm text-slate-500">Loading users...</td></tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-xs text-slate-500">Page {page} of {totalPages}</p>
            <div className="flex gap-2">
              <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((current) => Math.max(1, current - 1))} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">Previous</button>
              <button type="button" disabled={page >= totalPages || loading} onClick={() => setPage((current) => Math.min(totalPages, current + 1))} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">Next</button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
