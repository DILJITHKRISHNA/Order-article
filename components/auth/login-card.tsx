"use client";

import { useState } from "react";
import { Eye, EyeOff, type LucideIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { LoginMode } from "@/lib/auth/config";
import { DEFAULT_ZONE, isZone, ZONES, type Zone } from "@/lib/zones";

interface LoginCardProps {
  title: string;
  description: string;
  icon: LucideIcon;
  endpoint: string;
  mode: LoginMode;
  /** Require the executive's name to sign in (user side). */
  askExecutiveName?: boolean;
  onSuccess: (zone: Zone, executiveName: string) => void | Promise<void>;
}

export function LoginCard({
  title,
  description,
  icon: Icon,
  endpoint,
  mode,
  askExecutiveName = false,
  onSuccess,
}: LoginCardProps) {
  const [executiveName, setExecutiveName] = useState("");
  const [zone, setZone] = useState<Zone>(DEFAULT_ZONE);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = executiveName.trim();
    if (askExecutiveName && !name) {
      toast.error("Enter your executive name to sign in");
      return;
    }
    setIsSubmitting(true);

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          zone,
          email: email.trim(),
          password,
          executiveName: name,
        }),
      });

      const data = (await response.json()) as { error?: string };

      if (!response.ok) {
        toast.error(data.error ?? "Login failed");
        return;
      }

      setPassword("");
      await onSuccess(zone, name);
    } catch {
      toast.error("Unable to reach the server. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Icon className="size-5" />
          {title}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
          {/* Nothing to choose while there is only one zone. */}
          {ZONES.length > 1 ? (
            <div className="space-y-2">
              <Label htmlFor="login-zone">Zone</Label>
              <select
                id="login-zone"
                value={zone}
                onChange={(event) => {
                  if (isZone(event.target.value)) setZone(event.target.value);
                }}
                className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
              >
                {ZONES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          {askExecutiveName ? (
            <div className="space-y-2">
              <Label htmlFor="login-executive">Executive Name</Label>
              <Input
                id="login-executive"
                value={executiveName}
                onChange={(event) => setExecutiveName(event.target.value)}
                placeholder="Enter your name"
                autoComplete="name"
                maxLength={80}
                required
              />
            </div>
          ) : null}
          {mode === "email-password" ? (
            <div className="space-y-2">
              <Label htmlFor="login-email">Email</Label>
              <Input
                id="login-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                autoComplete="username"
                required
              />
            </div>
          ) : null}
          {mode !== "zone" ? (
            <div className="space-y-2">
              <Label htmlFor="login-password">Password</Label>
              <div className="relative">
                <Input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Password"
                  autoComplete="current-password"
                  className="pr-10"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? (
                    <EyeOff className="size-4" />
                  ) : (
                    <Eye className="size-4" />
                  )}
                </button>
              </div>
            </div>
          ) : null}
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? "Signing in..." : "Sign In"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
