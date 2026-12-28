"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { apiRequest, ApiError } from "@/lib/api";

const availabilityMessages = {
  inactive: "This product is inactive.",
  deleted: "This product is no longer in the catalog.",
  out_of_stock: "This product is out of stock.",
  insufficient_stock: "Available stock is lower than your cart quantity."
};

export default function CartPage() {
  const [cart, setCart] = useState({ items: [], itemCount: 0 });
  const [loading, setLoading] = useState(true);
  const [busyProduct, setBusyProduct] = useState(null);
  const [error, setError] = useState("");
  const [needsSignIn, setNeedsSignIn] = useState(false);

  useEffect(() => {
    let active = true;
    async function fetchCart() {
      try {
        const result = await apiRequest("/api/cart");
        if (active) {
          setCart(result.cart);
          setNeedsSignIn(false);
          setError("");
        }
      } catch (requestError) {
        if (active) {
          setError(requestError.message || "Unable to load your cart.");
          setNeedsSignIn(requestError instanceof ApiError && requestError.status === 401);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchCart();
    return () => {
      active = false;
    };
  }, []);

  async function changeQuantity(item, quantity) {
    setBusyProduct(item.productId);
    setError("");
    try {
      const result = await apiRequest(`/api/cart/items/${item.productId}`, {
        method: "PATCH",
        body: JSON.stringify({ quantity })
      });
      setCart(result.cart);
    } catch (requestError) {
      setError(requestError.message || "Unable to update this item.");
      try {
        const refreshed = await apiRequest("/api/cart");
        setCart(refreshed.cart);
      } catch {}
    } finally {
      setBusyProduct(null);
    }
  }

  async function removeItem(item) {
    setBusyProduct(item.productId);
    setError("");
    try {
      const result = await apiRequest(`/api/cart/items/${item.productId}`, { method: "DELETE" });
      setCart(result.cart);
    } catch (requestError) {
      setError(requestError.message || "Unable to remove this item.");
    } finally {
      setBusyProduct(null);
    }
  }

  return (
    <main className="min-h-[70vh] bg-slate-50 px-5 py-10 sm:px-8 sm:py-14">
      <section className="mx-auto max-w-5xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.16em] text-orange-600">Your selections</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#071b3b]">Shopping cart</h1>
          </div>
          <Link href="/products" className="text-sm font-semibold text-[#102d58] hover:text-orange-600">Continue shopping</Link>
        </div>

        {error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}{needsSignIn && <> <Link href="/login" className="font-bold underline">Sign in</Link> to view your cart.</>}</p>}

        {loading ? (
          <p className="mt-10 text-sm text-slate-500">Loading your cart...</p>
        ) : needsSignIn ? null : cart.items.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <h2 className="text-lg font-semibold text-[#071b3b]">Your cart is empty</h2>
            <p className="mt-2 text-sm text-slate-500">Browse the catalog and add something you like.</p>
            <Link href="/products" className="mt-5 inline-flex rounded-xl bg-[#071b3b] px-5 py-3 text-sm font-bold text-white hover:bg-orange-500">Browse products</Link>
          </div>
        ) : (
          <div className="mt-8 space-y-3">
            {cart.items.map((item) => {
              const isBusy = busyProduct === item.productId;
              const canAdjust = item.availability === "available" || item.availability === "insufficient_stock";
              return (
                <article key={item.productId} className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
                  <div className="relative h-24 w-full shrink-0 overflow-hidden rounded-xl bg-slate-100 sm:w-28">
                    {item.image ? <Image src={item.image} alt={item.name} fill unoptimized className="object-cover" /> : <div className="flex h-full items-center justify-center text-xs text-slate-400">No image</div>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{item.category} · Seller {item.sellerId}</p>
                    <h2 className="mt-1 truncate text-sm font-bold text-[#071b3b]">{item.name}</h2>
                    <p className="mt-1 text-sm font-semibold text-slate-700">৳{Number(item.unitPrice).toLocaleString()} each</p>
                    {item.availability !== "available" && <p className="mt-2 text-xs font-semibold text-red-600">{availabilityMessages[item.availability] || "This product is unavailable."}</p>}
                  </div>
                  <div className="flex items-center gap-2 sm:justify-end">
                    <div className="flex items-center rounded-lg border border-slate-200">
                      <button type="button" aria-label={`Decrease ${item.name} quantity`} disabled={isBusy || !canAdjust || item.quantity <= 1} onClick={() => changeQuantity(item, item.quantity - 1)} className="px-3 py-2 text-sm font-bold text-slate-700 disabled:text-slate-300">−</button>
                      <span className="min-w-8 text-center text-sm font-semibold text-slate-800">{item.quantity}</span>
                      <button type="button" aria-label={`Increase ${item.name} quantity`} disabled={isBusy || !canAdjust || item.quantity >= item.availableStock} onClick={() => changeQuantity(item, item.quantity + 1)} className="px-3 py-2 text-sm font-bold text-slate-700 disabled:text-slate-300">+</button>
                    </div>
                    <button type="button" disabled={isBusy} onClick={() => removeItem(item)} className="rounded-lg px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:text-slate-300">Remove</button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {!loading && !needsSignIn && cart.items.length > 0 && <div className="mt-6 flex justify-end">
          <Link href="/checkout" className="inline-flex rounded-xl bg-orange-500 px-6 py-3 text-sm font-bold text-white transition hover:bg-orange-400">Review checkout</Link>
        </div>}
      </section>
    </main>
  );
}
