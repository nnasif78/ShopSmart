"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiError, apiRequest } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { getOrderStatusPresentation } from "@/lib/order-status";

const PAGE_SIZE = 10;

function formatPrice(value) {
  return `৳${Number(value).toLocaleString()}`;
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleString();
}

export default function OrdersPage() {
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const user = session?.user;
  const role = String(user?.role || "customer").toLowerCase();
  const [page, setPage] = useState(1);
  const [orders, setOrders] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: PAGE_SIZE, total: 0, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [signedOut, setSignedOut] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadOrders() {
      if (sessionPending) return;
      if (!user) {
        if (active) {
          setSignedOut(true);
          setLoading(false);
        }
        return;
      }
      if (role !== "customer") {
        if (active) {
          setError("Order history is available to customer accounts.");
          setLoading(false);
        }
        return;
      }

      setLoading(true);
      setOrders([]);
      setError("");
      setSignedOut(false);
      try {
        const result = await apiRequest(`/api/orders?page=${page}&limit=${PAGE_SIZE}`);
        if (active) {
          setOrders(Array.isArray(result.orders) ? result.orders : []);
          setPagination(result.pagination || { page, limit: PAGE_SIZE, total: 0, totalPages: 0 });
        }
      } catch (requestError) {
        if (active) {
          setError(requestError.message || "Unable to load your orders.");
          setSignedOut(requestError instanceof ApiError && requestError.status === 401);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    loadOrders();
    return () => { active = false; };
  }, [page, role, sessionPending, user]);

  if (sessionPending || loading) {
    return <main className="flex min-h-[70vh] items-center justify-center bg-slate-50 px-5"><p className="text-sm text-slate-500">Loading your orders...</p></main>;
  }

  if (!user || role !== "customer" || signedOut) {
    return (
      <main className="min-h-[70vh] bg-slate-50 px-5 py-12 sm:px-8">
        <section className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <h1 className="text-2xl font-bold tracking-tight text-[#071b3b]">Order history</h1>
          <p role="alert" className="mt-3 text-sm text-slate-600">{error || (signedOut ? "Sign in to view your orders." : "Sign in with a customer account to continue.")}</p>
          {(!user || signedOut) && <Link href="/login" className="mt-6 inline-flex rounded-xl bg-[#071b3b] px-5 py-3 text-sm font-bold text-white hover:bg-orange-500">Sign in</Link>}
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-[70vh] bg-slate-50 px-5 py-10 sm:px-8 sm:py-14">
      <section className="mx-auto max-w-5xl">
        <p className="text-xs font-bold uppercase tracking-[.16em] text-orange-600">Your purchases</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#071b3b]">Order history</h1>
        <p className="mt-2 text-sm text-slate-600">Review your orders and saved item details.</p>

        {error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

        {!error && orders.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <h2 className="text-lg font-semibold text-[#071b3b]">No orders yet</h2>
            <p className="mt-2 text-sm text-slate-500">Orders you place will appear here.</p>
            <Link href="/products" className="mt-5 inline-flex rounded-xl bg-[#071b3b] px-5 py-3 text-sm font-bold text-white hover:bg-orange-500">Browse products</Link>
          </div>
        ) : orders.length > 0 && (
          <div className="mt-8 space-y-4">
            {orders.map((order) => (
              <article key={order.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">Order ID</p>
                    <h2 className="mt-1 break-all text-sm font-bold text-[#071b3b]">{order.id}</h2>
                    <p className="mt-1 text-xs text-slate-500">{formatDate(order.createdAt)}</p>
                  </div>
                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    {(() => {
                      const status = getOrderStatusPresentation(order.status);
                      return <span className={`rounded-full px-3 py-1 text-xs font-bold ${status.className}`} aria-label={`Order status: ${status.label}`}>{status.label}</span>;
                    })()}
                    <span className="text-base font-bold text-[#071b3b]">{formatPrice(order.total)}</span>
                  </div>
                </div>
                <div className="divide-y divide-slate-100">
                  {(order.items || []).map((item) => (
                    <div key={`${order.id}-${item.productId}`} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-800">{item.productName}</p>
                        <p className="mt-1 break-all text-xs text-slate-500">Seller {item.sellerId} · Qty {item.quantity}</p>
                      </div>
                      <p className="text-sm font-semibold text-slate-700">{formatPrice(item.subtotal)}</p>
                    </div>
                  ))}
                </div>
                <Link href={`/orders/${encodeURIComponent(order.id)}`} className="mt-3 inline-flex text-sm font-bold text-[#102d58] hover:text-orange-600">View order details <span aria-hidden="true" className="ml-1">→</span></Link>
              </article>
            ))}
          </div>
        )}

        {pagination.totalPages > 1 && !error && (
          <nav aria-label="Order history pages" className="mt-6 flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3">
            <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)} className="rounded-lg px-3 py-2 text-sm font-semibold text-[#102d58] hover:bg-slate-50 disabled:text-slate-300">Previous</button>
            <span className="text-xs text-slate-500">Page {pagination.page} of {pagination.totalPages}</span>
            <button type="button" disabled={page >= pagination.totalPages || loading} onClick={() => setPage((current) => current + 1)} className="rounded-lg px-3 py-2 text-sm font-semibold text-[#102d58] hover:bg-slate-50 disabled:text-slate-300">Next</button>
          </nav>
        )}
      </section>
    </main>
  );
}
