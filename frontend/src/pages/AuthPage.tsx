import React, { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { UserCheck, ChevronDown, ChevronUp } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { getApiError } from "../lib/api";
import type { PlayerProfile } from "../types/api";
import { LeatherBallEmblem, SeamDivider } from "../components/CricketMotifs";
import { PageTransition } from "../components/PageTransition";
import { GuestClaimPicker } from "../components/GuestClaimPicker";

export const AuthPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialMode = searchParams.get("mode") === "register" ? "register" : "login";
  const initialGuestId = searchParams.get("claimGuestId") ?? undefined;
  const redirectTarget = searchParams.get("redirect");
  const safeRedirect = redirectTarget && redirectTarget.startsWith("/") ? redirectTarget : null;

  const [mode, setMode] = useState<"login" | "register">(initialGuestId ? "register" : initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showClaimSection, setShowClaimSection] = useState(Boolean(initialGuestId));
  const [selectedGuest, setSelectedGuest] = useState<PlayerProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const { login, register } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === "login") {
        await login(email.trim(), password);
        navigate(safeRedirect ?? "/", { replace: true });
      } else {
        await register(name.trim(), email.trim(), password, selectedGuest?.player_id);
        if (selectedGuest) {
          navigate(safeRedirect ?? "/profile", { replace: true });
        } else {
          navigate(safeRedirect ?? "/onboarding", { replace: true });
        }
      }
    } catch (err) {
      setError(getApiError(err, "Authentication failed."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageTransition>
      <div className="min-h-[calc(100vh-5rem)] flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md ground-card rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-col items-center text-center gap-3">
            <LeatherBallEmblem size="lg" />
            <div>
              <h1 className="text-2xl font-black tracking-tight text-[#11311E]">Welcome to Pitchside</h1>
              <p className="text-xs text-[#4B6B58] mt-1">
                {mode === "login"
                  ? "Step onto the ground — sign in to host matches & score live"
                  : "Create your account and claim your spot (or past guest stats) in the pavilion"}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 bg-[#EBFFE7] p-1.5 rounded-2xl border border-[#9CE889]">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition-all ${
                mode === "login" ? "parrot-btn text-white shadow-sm" : "text-[#3B6B38] hover:text-[#11311E]"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className={`py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition-all ${
                mode === "register" ? "parrot-btn text-white shadow-sm" : "text-[#3B6B38] hover:text-[#11311E]"
              }`}
            >
              Create Account
            </button>
          </div>

          <SeamDivider />

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <div>
                <label className="block text-xs font-bold text-[#1B6B32] mb-1.5">Full Name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Aarav Sharma"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E] placeholder:text-slate-400 focus:outline-none focus:border-[#2EA44F]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-[#1B6B32] mb-1.5">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="captain@pitchside.com"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E] placeholder:text-slate-400 focus:outline-none focus:border-[#2EA44F]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#1B6B32] mb-1.5">Password</label>
              <input
                type="password"
                required
                minLength={mode === "register" ? 6 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === "register" ? "Minimum 6 characters" : "Enter your password"}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E] placeholder:text-slate-400 focus:outline-none focus:border-[#2EA44F]"
              />
            </div>

            {mode === "register" && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3 space-y-2.5">
                <button
                  type="button"
                  onClick={() => setShowClaimSection((v) => !v)}
                  className="w-full flex items-center justify-between text-left"
                >
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#1B6B32]">
                    <UserCheck className="w-4 h-4 text-[#2EA44F]" />
                    {selectedGuest
                      ? `Claiming Guest: ${selectedGuest.player_name}`
                      : "Played as a Guest before? Claim your guest stats"}
                  </span>
                  {showClaimSection ? (
                    <ChevronUp className="w-4 h-4 text-[#4B6B58]" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#4B6B58]" />
                  )}
                </button>

                {showClaimSection && (
                  <GuestClaimPicker
                    selectedGuest={selectedGuest}
                    onSelect={(guest) => {
                      setSelectedGuest(guest);
                      if (guest && !name.trim()) {
                        setName(guest.player_name);
                      }
                    }}
                    initialQuery={name}
                    initialGuestId={initialGuestId}
                    title="Select Guest Profile to Claim"
                    subtitle="Your career runs, wickets & match history will transfer immediately upon registration."
                  />
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="tactile-btn leather-ball w-full py-3 rounded-xl text-sm font-extrabold uppercase tracking-wider text-white"
            >
              {submitting
                ? "Entering Ground..."
                : mode === "login"
                ? "Sign In to Pitchside"
                : selectedGuest
                ? "Register & Claim Guest Stats"
                : "Register & Continue"}
            </button>
          </form>
        </div>
      </div>
    </PageTransition>
  );
};
