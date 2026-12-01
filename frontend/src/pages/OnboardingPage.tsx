import React, { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { UserCheck, UserPlus } from "lucide-react";
import { api, getApiError } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import type { BattingStyle, BowlingStyle, PlayerProfile, PlayerRole } from "../types/api";
import { LeatherBallEmblem, SeamDivider } from "../components/CricketMotifs";
import { PageTransition } from "../components/PageTransition";
import { GuestClaimPicker } from "../components/GuestClaimPicker";

const ROLES: { value: PlayerRole; label: string }[] = [
  { value: "BATSMAN", label: "Batsman" },
  { value: "BOWLER", label: "Bowler" },
  { value: "ALL_ROUNDER", label: "All-Rounder" },
  { value: "WICKET_KEEPER", label: "Wicket-Keeper" },
];

const BOWLING_STYLES: { value: BowlingStyle; label: string }[] = [
  { value: "NONE", label: "None / Non-Bowler" },
  { value: "RIGHT_ARM_FAST", label: "Right-Arm Fast" },
  { value: "RIGHT_ARM_MEDIUM", label: "Right-Arm Medium" },
  { value: "RIGHT_ARM_OFFBREAK", label: "Right-Arm Offbreak" },
  { value: "RIGHT_ARM_LEGBREAK", label: "Right-Arm Legbreak" },
  { value: "LEFT_ARM_FAST", label: "Left-Arm Fast" },
  { value: "LEFT_ARM_MEDIUM", label: "Left-Arm Medium" },
  { value: "LEFT_ARM_ORTHODOX", label: "Left-Arm Orthodox" },
  { value: "LEFT_ARM_CHINAMAN", label: "Left-Arm Chinaman" },
];

export const OnboardingPage: React.FC = () => {
  const { user, playerProfile, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const claimIdParam = searchParams.get("claim") ?? undefined;

  const [mode, setMode] = useState<"create" | "claim">(claimIdParam ? "claim" : "create");
  const [selectedGuest, setSelectedGuest] = useState<PlayerProfile | null>(null);

  const [playerName, setPlayerName] = useState(user?.name ?? "");
  const [playerRole, setPlayerRole] = useState<PlayerRole>("ALL_ROUNDER");
  const [specialization, setSpecialization] = useState("");
  const [battingStyle, setBattingStyle] = useState<BattingStyle>("RIGHT_HANDED");
  const [bowlingStyle, setBowlingStyle] = useState<BowlingStyle>("NONE");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSelectGuest = (guest: PlayerProfile | null) => {
    setSelectedGuest(guest);
    if (guest) {
      setPlayerName(guest.player_name);
      setPlayerRole(guest.player_role);
      setBattingStyle(guest.batting_style ?? "RIGHT_HANDED");
      setBowlingStyle(guest.bowling_style ?? "NONE");
      setSpecialization(guest.specialization ?? "");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === "claim" && !selectedGuest) {
      setError("Please select a guest player profile to claim.");
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "claim" && selectedGuest) {
        await api.post<{ player: PlayerProfile }>("/players/claim-guest", {
          guest_player_id: selectedGuest.player_id,
          player_name: playerName.trim() || undefined,
          player_role: playerRole,
          specialization: specialization.trim() || undefined,
          batting_style: battingStyle,
          bowling_style: bowlingStyle,
        });
        await refreshProfile();
        navigate("/profile");
      } else {
        await api.post<{ player: PlayerProfile }>("/players/profile", {
          player_name: playerName.trim() || undefined,
          player_role: playerRole,
          specialization: specialization.trim() || undefined,
          batting_style: battingStyle,
          bowling_style: bowlingStyle,
        });
        await refreshProfile();
        navigate("/");
      }
    } catch (err) {
      setError(getApiError(err, "Failed to save player profile."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageTransition>
      <div className="max-w-xl mx-auto px-4 py-10">
        <div className="ground-card rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-3.5">
            <LeatherBallEmblem size="md" />
            <div>
              <h1 className="text-xl font-black text-[#11311E]">
                {mode === "claim" ? "Claim Your Guest Player Stats" : "Complete Your Player Card"}
              </h1>
              <p className="text-xs text-[#4B6B58]">
                {playerProfile
                  ? "Link and merge another guest profile's career stats into your registered player card."
                  : "Create a brand-new player card or claim aggregate stats from a guest profile."}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 bg-[#EBFFE7] p-1.5 rounded-2xl border border-[#9CE889]">
            <button
              type="button"
              onClick={() => {
                setMode("create");
                setError(null);
              }}
              className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 transition-all ${
                mode === "create" ? "parrot-btn text-white shadow-sm" : "text-[#3B6B38] hover:text-[#11311E]"
              }`}
            >
              <UserPlus className="w-4 h-4" />
              New Player Card
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("claim");
                setError(null);
              }}
              className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 transition-all ${
                mode === "claim" ? "bg-[#9B6B35] text-white shadow-sm" : "text-[#3B6B38] hover:text-[#11311E]"
              }`}
            >
              <UserCheck className="w-4 h-4" />
              Claim Guest Stats
            </button>
          </div>

          <SeamDivider />

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "claim" && (
              <div className="p-3.5 rounded-2xl bg-emerald-50/60 border border-emerald-200">
                <GuestClaimPicker
                  selectedGuest={selectedGuest}
                  onSelect={handleSelectGuest}
                  initialQuery={user?.name ?? ""}
                  initialGuestId={claimIdParam}
                />
              </div>
            )}

            {(mode === "create" || selectedGuest) && (
              <>
                <div>
                  <label className="block text-xs font-bold text-[#1B6B32] mb-1.5">Player Display Name</label>
                  <input
                    type="text"
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    placeholder={user?.name ?? "Your name on scorecards"}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E] focus:outline-none focus:border-[#2EA44F]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[#1B6B32] mb-1.5">Primary Role</label>
                    <select
                      value={playerRole}
                      onChange={(e) => setPlayerRole(e.target.value as PlayerRole)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E] focus:outline-none focus:border-[#2EA44F]"
                    >
                      {ROLES.map((r) => (
                        <option key={r.value} value={r.value}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#1B6B32] mb-1.5">Batting Style</label>
                    <select
                      value={battingStyle}
                      onChange={(e) => setBattingStyle(e.target.value as BattingStyle)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E] focus:outline-none focus:border-[#2EA44F]"
                    >
                      <option value="RIGHT_HANDED">Right Handed</option>
                      <option value="LEFT_HANDED">Left Handed</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#1B6B32] mb-1.5">Bowling Style</label>
                  <select
                    value={bowlingStyle}
                    onChange={(e) => setBowlingStyle(e.target.value as BowlingStyle)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E] focus:outline-none focus:border-[#2EA44F]"
                  >
                    {BOWLING_STYLES.map((b) => (
                      <option key={b.value} value={b.value}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#1B6B32] mb-1.5">Specialization (Optional)</label>
                  <input
                    type="text"
                    maxLength={100}
                    value={specialization}
                    onChange={(e) => setSpecialization(e.target.value)}
                    placeholder="e.g. Opening Batter / Death Overs Specialist"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E] focus:outline-none focus:border-[#2EA44F]"
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={submitting || (mode === "claim" && !selectedGuest)}
              className="tactile-btn leather-ball w-full py-3 rounded-xl text-sm font-extrabold uppercase tracking-wider text-white"
            >
              {submitting
                ? mode === "claim"
                  ? "Claiming Guest Stats..."
                  : "Saving Player Card..."
                : mode === "claim"
                ? "Claim Guest Profile & Stats"
                : "Save & Enter Match Hub"}
            </button>
          </form>
        </div>
      </div>
    </PageTransition>
  );
};
