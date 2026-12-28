"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, LockKeyhole } from "lucide-react";
import { useSession } from "@/components/SessionProvider";
import { getHomeForRole } from "@/components/shell/shell-config";
import { useDemo } from "@/lib/store";
import { t } from "@/lib/i18n";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";

/**
 * Role gates. They read the real session (`/api/auth/me`), the same source the
 * header uses, so navigation and access checks can never disagree.
 */
function RoleGate({
  allow,
  signInMessage,
  signInLabel = "Sign in",
  children,
}: {
  allow: (role: string) => boolean;
  signInMessage: string;
  signInLabel?: string;
  children: React.ReactNode;
}) {
  const { status, account } = useSession();
  const { locale } = useDemo();
  const pathname = usePathname();

  if (status === "checking") {
    return <LoadingSkeleton label="Checking your session…" rows={2} compact />;
  }

  if (!account) {
    return (
      <section className="card access-denied">
        <LockKeyhole size={27} aria-hidden="true" />
        <h1>Sign in required</h1>
        <p>{signInMessage}</p>
        <Link className="btn btn-primary" href={`/login?redirect=${encodeURIComponent(pathname || "/")}`}>
          {signInLabel} <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </section>
    );
  }

  if (!allow(account.role)) {
    return (
      <section className="card access-denied">
        <LockKeyhole size={27} aria-hidden="true" />
        <h1>{t("accessDenied", locale)}</h1>
        <p>You do not have permission to view this page.</p>
        <Link className="btn btn-primary" href={getHomeForRole(account.role)}>
          {t("backHome", locale)} <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </section>
    );
  }

  return <>{children}</>;
}

export function CustomerGate({ children }: { children: React.ReactNode }) {
  return (
    <RoleGate allow={(r) => r === "user"} signInMessage="Sign in to view your bookings, inquiries, payments, and profile.">
      {children}
    </RoleGate>
  );
}

export function VendorGate({ children }: { children: React.ReactNode }) {
  return (
    <RoleGate allow={(r) => r === "vendor"} signInMessage="Sign in with your vendor account to continue.">
      {children}
    </RoleGate>
  );
}

export function AdminGate({ children }: { children: React.ReactNode }) {
  return (
    <RoleGate
      allow={(r) => r === "super_admin" || r === "ops_admin"}
      signInMessage="Sign in with an admin account to continue."
    >
      {children}
    </RoleGate>
  );
}

export function ManagerGate({ children }: { children: React.ReactNode }) {
  return (
    <RoleGate
      allow={(r) => r === "venue_manager" || r === "super_admin" || r === "ops_admin"}
      signInMessage="Sign in with your venue manager account to continue."
    >
      {children}
    </RoleGate>
  );
}

/** Any signed-in account, regardless of role (profile, settings, notifications). */
export function SignedInGate({ children }: { children: React.ReactNode }) {
  return (
    <RoleGate
      allow={() => true}
      signInMessage="Create an account or sign in to view full listing details and contact information."
      signInLabel="Sign in or create account"
    >
      {children}
    </RoleGate>
  );
}
