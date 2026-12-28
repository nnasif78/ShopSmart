"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { apiRequest, ApiError } from "@/lib/api";

export default function ProductsPage() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyProduct, setBusyProduct] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    apiRequest("/api/products")
      .then((result) => {
        if (active) setProducts(result.products || []);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || "Unable to load products.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function addToCart(product) {
    setBusyProduct(product._id);
    setMessage("");
    setError("");
    try {
      await apiRequest("/api/cart/items", {
        method: "POST",
        body: JSON.stringify({ productId: product._id, quantity: 1 })
      });
      setMessage(`${product.name} added to your cart.`);
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        setError("Sign in as a customer to add products to your cart.");
      } else {
        setError(requestError.message || "Unable to add this product.");
      }
    } finally {
      setBusyProduct(null);
    }
  }

  return (
    <main className="min-h-[70vh] bg-slate-50 px-5 py-10 sm:px-8 sm:py-14">
      <section className="mx-auto max-w-7xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.16em] text-orange-600">Shop the catalog</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#071b3b]">Products</h1>
            <p className="mt-2 text-sm text-slate-600">Browse available products from ShopSmart sellers.</p>
          </div>
          <Link href="/cart" className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#071b3b] hover:border-orange-300">
            View cart
          </Link>
        </div>

        {message && <p role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message} <Link href="/cart" className="font-bold underline">View cart</Link></p>}
        {error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

        {loading ? (
          <p className="mt-10 text-sm text-slate-500">Loading products...</p>
        ) : products.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <h2 className="text-lg font-semibold text-[#071b3b]">No active products yet</h2>
            <p className="mt-2 text-sm text-slate-500">Products will appear here when sellers add them to the catalog.</p>
          </div>
        ) : (
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {products.map((product) => (
              <article key={product._id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <div className="relative aspect-[4/3] bg-slate-100">
                  {product.image ? <Image src={product.image} alt={product.name} fill unoptimized className="object-cover" /> : <div className="flex h-full items-center justify-center text-sm text-slate-400">No image</div>}
                </div>
                <div className="p-4">
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-400">{product.category}</p>
                  <h2 className="mt-2 min-h-10 text-sm font-bold leading-5 text-slate-900">{product.name}</h2>
                  <p className="mt-2 line-clamp-2 min-h-10 text-xs leading-5 text-slate-500">{product.description}</p>
                  <div className="mt-4 flex items-center justify-between gap-3">
                    <span className="text-base font-bold text-[#071b3b]">৳{Number(product.price).toLocaleString()}</span>
                    <button type="button" onClick={() => addToCart(product)} disabled={busyProduct === product._id || product.stock < 1} className="rounded-lg bg-[#071b3b] px-3 py-2 text-xs font-bold text-white transition hover:bg-orange-500 disabled:cursor-not-allowed disabled:bg-slate-300">
                      {busyProduct === product._id ? "Adding..." : product.stock < 1 ? "Out of stock" : "Add to cart"}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
