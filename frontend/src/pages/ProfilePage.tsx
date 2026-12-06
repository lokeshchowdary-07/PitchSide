import React, { useCallback, useEffect, useState } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { Copy, Check, Edit3, Shield, Trash2, UserCheck, Calendar, ArrowLeft } from "lucide-react";
import { api, getApiError } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import type { BattingStyle, BowlingStyle, PlayerProfile, PlayerRole } from "../types/api";
import { GroundLoader, LeatherBallEmblem, SeamDivider } from "../components/CricketMotifs";
import { PageTransition } from "../components/PageTransition";
import { GuestClaimPicker } from "../components/GuestClaimPicker";
import {
  calcBattingAverage,
  calcEconomy,
  calcStrikeRate,
  formatOversBowled,
} from "../utils/playerStats";

const ROLES: PlayerRole[] = ["BATSMAN", "BOWLER", "ALL_ROUNDER", "WICKET_KEEPER"];
const BOWLING_STYLES: BowlingStyle[] = [
  "NONE",
  "RIGHT_ARM_FAST",
  "RIGHT_ARM_MEDIUM",
  "RIGHT_ARM_OFFBREAK",
  "RIGHT_ARM_LEGBREAK",
  "LEFT_ARM_FAST",
  "LEFT_ARM_MEDIUM",
  "LEFT_ARM_ORTHODOX",
  "LEFT_ARM_CHINAMAN",
];

export const ProfilePage: React.FC = () => {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const { user, isAdmin, playerProfile, refreshProfile } = useAuth();
  const isOwn = !id || id === playerProfile?.player_id;
  const [deletingPlayer, setDeletingPlayer] = useState(false);

  const [player, setPlayer] = useState<PlayerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);

  const [formName, setFormName] = useState("");
  const [formRole, setFormRole] = useState<PlayerRole>("ALL_ROUNDER");
  const [formBat, setFormBat] = useState<BattingStyle>("RIGHT_HANDED");
  const [formBowl, setFormBowl] = useState<BowlingStyle>("NONE");
  const [formSpec, setFormSpec] = useState("");
  const [saving, setSaving] = useState(false);

  // Guest claim / merge state
  const [claimingGuest, setClaimingGuest] = useState(false);
  const [confirmMerge, setConfirmMerge] = useState(false);
  const [mergeTarget, setMergeTarget] = useState<PlayerProfile | null>(null);
  const [showMergeBox, setShowMergeBox] = useState(false);

  const loadPlayer = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (id) {
        const res = await api.get<{ player: PlayerProfile }>(`/players/${id}`);
        setPlayer(res.data.player);
      } else {
        const res = await api.get<{ player: PlayerProfile }>("/players/profile");
        setPlayer(res.data.player);
      }
    } catch (err) {
      setError(getApiError(err, "Player profile not found."));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadPlayer();
  }, [loadPlayer]);

  useEffect(() => {
    if (player) {
      setFormName(player.player_name);
      setFormRole(player.player_role);
      setFormBat(player.batting_style ?? "RIGHT_HANDED");
      setFormBowl(player.bowling_style ?? "NONE");
      setFormSpec(player.specialization ?? "");
    }
  }, [player]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!player) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        player_name: formName.trim(),
        player_role: formRole,
        batting_style: formBat,
        bowling_style: formBowl,
        specialization: formSpec.trim() || undefined,
      };
      const endpoint = isOwn && !isGuest ? "/players/profile" : `/players/${player.player_id}`;
      const res = await api.patch<{ player: PlayerProfile }>(endpoint, payload);
      setPlayer(res.data.player);
      setEditing(false);
      if (isOwn) {
        await refreshProfile();
      }
      setNotice("Player card updated.");
    } catch (err) {
      setError(getApiError(err, "Failed to update profile."));
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePlayer = async () => {
    if (!player) return;
    if (!window.confirm(`Delete player "${player.player_name}"? This cannot be undone.`)) return;
    setDeletingPlayer(true);
    setError(null);
    setNotice(null);
    try {
      await api.delete(`/players/${player.player_id}`);
      navigate("/players", { replace: true });
    } catch (err) {
      setError(getApiError(err, "Failed to delete player."));
    } finally {
      setDeletingPlayer(false);
    }
  };

  const handleClaimThisGuest = async () => {
    if (!player) return;
    setClaimingGuest(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.post<{ message: string; mode: "claimed" | "merged"; player: PlayerProfile }>(
        "/players/claim-guest",
        { guest_player_id: player.player_id }
      );
      await refreshProfile();
      setConfirmMerge(false);
      if (res.data.mode === "merged") {
        navigate("/profile", { replace: true });
      } else {
        setPlayer(res.data.player);
        setNotice(res.data.message);
      }
    } catch (err) {
      setError(getApiError(err, "Could not claim guest stats."));
    } finally {
      setClaimingGuest(false);
    }
  };

  const handleMergeFromOwnProfile = async () => {
    if (!mergeTarget) return;
    setClaimingGuest(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.post<{ message: string; player: PlayerProfile }>("/players/claim-guest", {
        guest_player_id: mergeTarget.player_id,
      });
      setPlayer(res.data.player);
      setMergeTarget(null);
      setShowMergeBox(false);
      await refreshProfile();
      setNotice(res.data.message);
    } catch (err) {
      setError(getApiError(err, "Failed to merge guest stats."));
    } finally {
      setClaimingGuest(false);
    }
  };

  const copyId = async () => {
    if (!player) return;
    await navigator.clipboard.writeText(player.player_id);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (loading) return <GroundLoader message="Loading player career..." />;

  if (!player) {
    return (
      <PageTransition>
        <div className="max-w-xl mx-auto px-4 py-12">
          <div className="ground-card rounded-2xl p-6 text-center space-y-4">
            <h2 className="text-lg font-bold text-[#11311E]">No Player Profile Found</h2>
            <p className="text-xs text-[#4B6B58]">{error ?? "Create your player card or claim guest stats to track your career."}</p>
            {isOwn && user && (
              <Link
                to="/onboarding"
                className="tactile-btn leather-ball inline-block px-5 py-2.5 rounded-xl text-xs font-bold text-white"
              >
                Create or Claim Player Profile
              </Link>
            )}
          </div>
        </div>
      </PageTransition>
    );
  }

  const stat = player.player_stat;
  const isGuest = player.is_guest ?? !player.user_id;
  const avg = calcBattingAverage(stat);
  const sr = calcStrikeRate(stat);
  const econ = calcEconomy(stat);

  return (
    <PageTransition>
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex items-center justify-between gap-2">
          <Link
            to="/players"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1B6B32] hover:text-[#11311E]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Players Pavilion
          </Link>
        </div>

        <div className="ground-card rounded-3xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <LeatherBallEmblem size="lg" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-black text-[#11311E]">{player.player_name}</h1>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200">
                    {player.player_role.replace("_", " ")}
                  </span>
                  <span
                    className={`text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                      isGuest
                        ? "pitch-strip"
                        : "bg-emerald-100 text-[#1B6B32] border-emerald-300"
                    }`}
                  >
                    {isGuest ? "Guest Player" : "Registered"}
                  </span>
                </div>
                <p className="text-xs text-[#4B6B58] mt-1">
                  {(player.batting_style ?? "RIGHT_HANDED").replace("_", " ")} •{" "}
                  {player.bowling_style.replaceAll("_", " ")}
                  {player.specialization ? ` • ${player.specialization}` : ""}
                </p>
                {player.user?.bio && (
                  <p className="text-xs text-[#11311E]/80 mt-1 italic">{player.user.bio}</p>
                )}
                <button
                  onClick={copyId}
                  className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-mono text-[#4B6B58] hover:text-[#0284C7] transition-colors"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#2EA44F]" /> : <Copy className="w-3.5 h-3.5" />}
                  Player ID: {player.player_id}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {((isOwn && !isGuest && user) || isAdmin) && (
                <button
                  onClick={() => setEditing((v) => !v)}
                  className="tactile-btn inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#E7FDE2] border border-[#8CE279] text-xs sm:text-sm font-extrabold text-[#167A19]"
                >
                  <Edit3 className="w-4 h-4" />
                  {editing ? "Cancel" : "Edit Profile"}
                </button>
              )}
              {isAdmin && (!isOwn || isGuest) && (
                <button
                  type="button"
                  disabled={deletingPlayer}
                  onClick={() => void handleDeletePlayer()}
                  className="tactile-btn inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-50 border border-red-300 text-xs sm:text-sm font-extrabold text-red-700 hover:bg-red-100"
                >
                  <Trash2 className="w-4 h-4" />
                  {deletingPlayer ? "Deleting..." : "Delete Player"}
                </button>
              )}
            </div>
          </div>

          {/* Teams Badges */}
          {player.teams && player.teams.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#4B6B58] inline-flex items-center gap-1">
                <Shield className="w-3.5 h-3.5 text-[#2EA44F]" />
                Squads:
              </span>
              {player.teams.map((t) => (
                <Link
                  key={t.team_id}
                  to={`/teams/${t.team_id}`}
                  className="text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[#1B6B32] hover:bg-emerald-100"
                >
                  {t.team_name} ({t.role_team})
                </Link>
              ))}
            </div>
          )}

          {/* Claim Banner for Unclaimed Guest Profiles */}
          {isGuest && (
            <div className="pitch-strip rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-black flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4" />
                  Unclaimed Guest Profile &amp; Aggregate Stats
                </div>
                <p className="text-[11px] opacity-85">
                  {!user
                    ? "Played as this guest player? Register or sign in to claim these career stats onto your account."
                    : !playerProfile
                    ? "Link your account to this guest profile to keep all runs, wickets, and match records."
                    : "Already registered? Merge this guest profile's career stats and match history into your player card."}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {!user ? (
                  <>
                    <Link
                      to={`/login?mode=register&claimGuestId=${player.player_id}&redirect=${encodeURIComponent(`/players/${player.player_id}`)}`}
                      className="tactile-btn parrot-btn px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold text-white"
                    >
                      Register &amp; Claim Stats
                    </Link>
                    <Link
                      to={`/login?redirect=${encodeURIComponent(`/players/${player.player_id}`)}`}
                      className="tactile-btn px-4 py-2.5 rounded-xl bg-white border border-amber-300 text-xs sm:text-sm font-extrabold text-[#3E260E]"
                    >
                      Sign In
                    </Link>
                  </>
                ) : !playerProfile ? (
                  <button
                    type="button"
                    disabled={claimingGuest}
                    onClick={handleClaimThisGuest}
                    className="tactile-btn parrot-btn px-5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold text-white"
                  >
                    {claimingGuest ? "Claiming..." : "Claim This Profile & Stats"}
                  </button>
                ) : !confirmMerge ? (
                  <button
                    type="button"
                    onClick={() => setConfirmMerge(true)}
                    className="tactile-btn parrot-btn px-5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold text-white"
                  >
                    Merge Stats Into My Profile
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={claimingGuest}
                      onClick={handleClaimThisGuest}
                      className="tactile-btn parrot-btn px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold text-white"
                    >
                      {claimingGuest ? "Merging..." : "Confirm Merge"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmMerge(false)}
                      className="tactile-btn px-4 py-2.5 rounded-xl bg-white border border-amber-300 text-xs sm:text-sm font-extrabold text-[#3E260E]"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {notice && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-xs font-bold text-[#1B6B32]">
              {notice}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">{error}</div>
          )}

          {editing && (
            <form onSubmit={handleSave} className="pt-4 border-t border-emerald-200 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-[#1B6B32] mb-1">Player Name</label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#1B6B32] mb-1">Role</label>
                <select
                  value={formRole}
                  onChange={(e) => setFormRole(e.target.value as PlayerRole)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E]"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#1B6B32] mb-1">Batting Style</label>
                <select
                  value={formBat}
                  onChange={(e) => setFormBat(e.target.value as BattingStyle)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E]"
                >
                  <option value="RIGHT_HANDED">RIGHT_HANDED</option>
                  <option value="LEFT_HANDED">LEFT_HANDED</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#1B6B32] mb-1">Bowling Style</label>
                <select
                  value={formBowl}
                  onChange={(e) => setFormBowl(e.target.value as BowlingStyle)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E]"
                >
                  {BOWLING_STYLES.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-[#1B6B32] mb-1">Specialization</label>
                <input
                  type="text"
                  value={formSpec}
                  onChange={(e) => setFormSpec(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E]"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="tactile-btn leather-ball px-5 py-2.5 rounded-xl text-xs font-bold text-white"
                >
                  {saving ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          )}

          <SeamDivider label="Career Aggregate Statistics" />

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular">
            <StatBox label="Matches" value={stat?.matches ?? 0} tone="sky" />
            <StatBox label="Innings" value={stat?.innings ?? 0} />
            <StatBox label="Total Runs" value={stat?.runs ?? 0} tone="green" />
            <StatBox label="Highest Score" value={stat?.highest_score ?? 0} tone="brown" />
            <StatBox label="Batting Avg" value={avg} />
            <StatBox label="Strike Rate" value={sr} />
            <StatBox label="4s / 6s" value={`${stat?.fours ?? 0} / ${stat?.sixes ?? 0}`} />
            <StatBox label="Wickets" value={stat?.wickets ?? 0} tone="red" />
            <StatBox
              label="Overs Bowled"
              value={stat ? formatOversBowled(stat.balls_bowled) : "0.0"}
            />
            <StatBox label="Runs Conceded" value={stat?.runs_conceded ?? 0} />
            <StatBox label="Economy" value={econ} />
            <StatBox
              label="Fielding (C / St / RO)"
              value={`${stat?.catches ?? 0} / ${stat?.stumpings ?? 0} / ${stat?.run_outs ?? 0}`}
              tone="brown"
            />
          </div>

          {/* Match-by-Match History */}
          {player.recent_matches && player.recent_matches.length > 0 && (
            <>
              <SeamDivider label="Recent Match Performances" />
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-emerald-200 text-[#4B6B58] text-[10px] sm:text-[11px] uppercase tracking-wider">
                      <th className="py-2 pr-3">Match</th>
                      <th className="py-2 px-2">Played For</th>
                      <th className="py-2 px-2 text-right">Batting</th>
                      <th className="py-2 pl-2 text-right">Bowling</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-100 tabular">
                    {player.recent_matches.map((rm) => (
                      <tr key={rm.match_id}>
                        <td className="py-2.5 pr-3">
                          <Link
                            to={`/matches/${rm.match_id}`}
                            className="font-bold text-[#11311E] hover:text-[#2EA44F]"
                          >
                            {rm.team1_name} vs {rm.team2_name}
                          </Link>
                          <div className="text-[10px] text-[#4B6B58] flex items-center gap-1 mt-0.5">
                            <Calendar className="w-3 h-3" />
                            {new Date(rm.scheduled_time).toLocaleDateString()} • {rm.match_format} • {rm.match_type}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-xs font-semibold text-[#0284C7]">{rm.team_name}</td>
                        <td className="py-2.5 px-2 text-right font-bold text-[#1B6B32]">
                          {rm.balls_faced > 0 || rm.runs > 0 ? `${rm.runs} (${rm.balls_faced})` : "—"}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-bold text-[#B71C1C]">
                          {rm.balls_bowled > 0
                            ? `${rm.wickets}/${rm.runs_conceded} (${formatOversBowled(rm.balls_bowled)})`
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* Own Profile: Merge Guest Stats Utility */}
          {isOwn && !isGuest && user && (
            <div className="pt-4 border-t border-emerald-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-[#11311E]">Merge Guest Match Stats</div>
                  <div className="text-[11px] text-[#4B6B58]">
                    Played earlier as a guest in practice matches? Merge those aggregate stats into your profile.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowMergeBox((v) => !v);
                    setMergeTarget(null);
                  }}
                  className="tactile-btn px-3.5 py-2 rounded-xl bg-sky-50 border border-sky-200 text-xs font-bold text-sky-900"
                >
                  {showMergeBox ? "Hide Guest Search" : "Claim / Merge Guest Stats"}
                </button>
              </div>

              {showMergeBox && (
                <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-3">
                  <GuestClaimPicker
                    selectedGuest={mergeTarget}
                    onSelect={setMergeTarget}
                    initialQuery={player.player_name}
                    title="Find Your Unclaimed Guest Entry"
                    subtitle="Merging adds the guest's aggregate runs, wickets, matches, and ball records into your card."
                  />
                  {mergeTarget && (
                    <button
                      type="button"
                      disabled={claimingGuest}
                      onClick={handleMergeFromOwnProfile}
                      className="tactile-btn leather-ball w-full py-2.5 rounded-xl text-xs font-extrabold text-white"
                    >
                      {claimingGuest
                        ? "Merging Stats..."
                        : `Merge "${mergeTarget.player_name}" Stats Into My Profile`}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </PageTransition>
  );
};

const StatBox: React.FC<{ label: string; value: string | number; tone?: "green" | "red" | "sky" | "brown" }> = ({
  label,
  value,
  tone,
}) => {
  const boxCls =
    tone === "brown"
      ? "pitch-strip"
      : tone === "sky"
      ? "bg-sky-50 border border-sky-200 text-sky-950"
      : tone === "red"
      ? "bg-red-50 border border-red-200 text-[#B71C1C]"
      : tone === "green"
      ? "bg-emerald-50 border border-emerald-300 text-[#1B6B32]"
      : "bg-emerald-50/40 border border-emerald-200 text-[#11311E]";

  return (
    <div className={`p-3.5 rounded-2xl ${boxCls}`}>
      <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">{label}</div>
      <div className="text-xl sm:text-2xl font-black mt-1">{value}</div>
    </div>
  );
};
