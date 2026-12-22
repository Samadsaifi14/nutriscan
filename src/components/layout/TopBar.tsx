"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import Logo from "@/components/Logo";
import { useSession } from "next-auth/react";
import { UserAvatar } from "@/components/UserAvatar";

interface TopBarProps {
  title?: string;
  left?: ReactNode;
  right?: ReactNode;
  showBack?: boolean;
  noBorder?: boolean;
  transparent?: boolean;
}

export function TopBar({
  title,
  left,
  right,
  showBack,
  noBorder,
  transparent,
}: TopBarProps) {
  const router = useRouter();
  const { data: session, status } = useSession();

  return (
    <header
      className={cn(
        "topbar px-page",
        transparent ? "topbar--transparent glass" : undefined,
        noBorder && "border-b-0"
      )}
    >
      <div className="row" style={{ height: "var(--topbar-h)", justifyContent: "space-between" }}>
        <div className="topbar__left">
          {showBack ? (
            <button
              aria-label="Go back"
              onClick={() => router.back()}
              className="icon-btn -ml-2"
            >
              <ArrowLeft size={20} />
            </button>
          ) : (
            left ?? <Logo size={40} />
          )}
        </div>

        {title && <h1 className="topbar__title truncate">{title}</h1>}

        <div className="topbar__right">
          {right ?? (status === "authenticated" ? (
            <button type="button" aria-label="Your profile" onClick={() => router.push("/profile")}>
              <UserAvatar name={session?.user?.name} email={session?.user?.email} imageUrl={session?.user?.image} size={36} />
            </button>
          ) : null)}
        </div>
      </div>
    </header>
  );
}
