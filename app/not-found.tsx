import Link from "next/link";

export default function NotFound() {
  return (
    <div className="max-w-xl mx-auto px-4 py-24 text-center space-y-6">
      <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-white/5 border border-white/10 text-gray-400 text-2xl font-bold">
        404
      </div>
      <h1 className="text-3xl font-bold text-white">Page not found</h1>
      <p className="text-gray-400 text-sm">
        The product or receipt you are looking for does not exist in this testnet demo.
      </p>
      <Link
        href="/shop"
        className="inline-flex items-center justify-center bg-blue-600 hover:bg-blue-500 text-white font-semibold px-6 py-3 rounded-xl transition-colors text-sm"
      >
        Browse Demo Shop
      </Link>
    </div>
  );
}
