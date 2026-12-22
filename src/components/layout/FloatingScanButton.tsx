"use client";

import { usePathname, useRouter } from "next/navigation";
import { Camera, Search, Image as ImageIcon, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { motion } from "framer-motion";

const HIDDEN = ["/scan", "/auth", "/signin"];

export function FloatingScanButton() {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  // Close the speed-dial whenever navigation lands somewhere new.
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) { setLastPath(pathname); if (open) setOpen(false); }

  if (HIDDEN.some((p) => pathname.startsWith(p))) return null;

  return (
    <>
    {open && (
      <div className="fab-menu" style={{ bottom: "calc(var(--nav-h) + 22px + var(--safe-bottom))" }}>
        <Link href="/scan" onClick={() => setOpen(false)}><Camera size={16} /> Scan</Link>
        <Link href="/search" onClick={() => setOpen(false)}><Search size={16} /> Search</Link>
        <Link href="/scan?mode=photo" onClick={() => setOpen(false)}><ImageIcon size={16} /> Photo</Link>
      </div>
    )}
    <motion.button
      onClick={() => setOpen((v) => !v)}
      aria-label={open ? "Close scan options" : "Scan a product"}
      aria-expanded={open}
      className="fixed z-fab left-1/2 flex items-center justify-center rounded-full"
      style={{
        width: "var(--fab-size)",
        height: "var(--fab-size)",
        bottom: "calc(var(--nav-h) - var(--fab-lift) + var(--safe-bottom))",
        marginLeft: "calc(var(--fab-size) / -2)",
        background: "var(--clay)",
        border: "6px solid var(--bg)",
        boxShadow: "0 12px 30px rgba(201,111,74,0.35)",
      }}
      whileTap={{ scale: 0.88 }}
      whileHover={{ scale: 1.04 }}
    >
      {open ? <X size={24} color="#ffffff" strokeWidth={2.3} /> : <Camera size={24} color="#ffffff" strokeWidth={2.3} />}
    </motion.button>
    </>
  );
}
