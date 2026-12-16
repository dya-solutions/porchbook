import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Welcome } from "@/components/porch/auth-card";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export const Route = createFileRoute("/login")({
  component: Login,
});

function Login() {
  const { user, isPending } = useCurrentUserState();
  // 10 Dec 2026: the server can't know who is signed in, so it drew the welcome page while the
  // phone drew nothing (a "hydration" mismatch). Draw nothing until the page runs on the phone.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || isPending) return null;
  if (user) return <Navigate to="/" search={{ room: "all" }} />;
  return <Welcome />;
}
