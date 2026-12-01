import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Search, UserCheck, UserPlus, Users, ArrowRight } from "lucide-react";
import { api, getApiError } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import type { PlayerProfile, PlayerRole } from "../types/api";
import { GroundLoader, LeatherBallEmblem, SeamDivider } from "../components/CricketMotifs";
import { PageTransition } from "../components/PageTransition";
import { calcBattingAverage, calcEconomy, calcStrikeRate } from "../utils/playerStats";

type PlayerDirectoryTab = "registered" | "guest";
type RoleFilter = "ALL" | PlayerRole;

const ROLE_FILTERS: { value: RoleFilter; label: string }[] = [
  { value: "ALL", label: "All Roles" },
  { value: "BATSMAN", label: "Batsmen" },
  { value: "BOWLER", label: "Bowlers" },
  { value: "ALL_ROUNDER", label: "All-Rounders" },
  { value: "WICKET_KEEPER", label: "Keepers" },
];

export const PlayersPage: React.FC = () => {
  const { user, playerProfile } = useAuth();

  const [tab, setTab] = useState<PlayerDirectoryTab>("registered");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("ALL");
  const [query, setQuery] = useState("");
  const [players, setPlayers] = useState<PlayerProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPlayers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ players: PlayerProfile[] }>("/players", {
        params: {
          type: tab,
          limit: 200,
          ...(query.trim() ? { q: query.trim() } : {}),
          ...(roleFilter !== "ALL" ? { role: roleFilter } : {}),
        },
      });
      setPlayers(res.data.players);
    } catch (err) {
      setError(getApiError(err, "Failed to load players directory."));
    } finally {
      setLoading(false);
    }
  }, [tab, roleFilter, query]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadPlayers();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadPlayers]);

  return (
    <PageTransition>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Header */}
        <div className="ground-card rounded-3xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <LeatherBallEmblem size="md" />
            <div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-[#11311E]">
                Players Pavilion
              </h1>
              <p className="text-xs sm:text-sm text-[#4B6B58] mt-0.5">
                Directory &amp; career statistics for all registered players and practice match guests
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {user && !playerProfile && (
              <Link
                to="/onboarding"
                className="tactile-btn leather-ball inline-flex items-center gap-2 px-5 py-3 rounded-2xl text-xs sm:text-sm font-extrabold text-white"
              >
                <UserPlus className="w-4 h-4" />
                Create / Claim Player Profile
              </Link>
            )}
            {user && playerProfile && (
              <Link
                to="/profile"
                className="tactile-btn parrot-btn inline-flex items-center gap-2 px-5 py-3 rounded-2xl text-xs sm:text-sm font-extrabold text-white"
              >
                My Career Card
                <ArrowRight className="w-4 h-4" />
              </Link>
            )}
          </div>
        </div>

        {/* Controls: Registered vs Guest Tabs, Search Bar, Role Filters */}
        <div className="ground-card rounded-2xl p-4 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1.5 bg-[#EBFFE7] p-1.5 rounded-2xl border border-[#9CE889] w-fit">
              <button
                type="button"
                onClick={() => setTab("registered")}
                className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition-all inline-flex items-center gap-1.5 ${
                  tab === "registered"
                    ? "parrot-btn text-white shadow-sm"
                    : "text-[#3B6B38] hover:text-[#11311E]"
                }`}
              >
                <UserCheck className="w-4 h-4" />
                Registered Players
              </button>
              <button
                type="button"
                onClick={() => setTab("guest")}
                className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition-all inline-flex items-center gap-1.5 ${
                  tab === "guest"
                    ? "bg-[#9B6B35] text-white shadow-sm"
                    : "text-[#3B6B38] hover:text-[#11311E]"
                }`}
              >
                <Users className="w-4 h-4" />
                Guest Players
              </button>
            </div>

            <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-emerald-200 w-full md:w-80">
              <Search className="w-4 h-4 text-[#4B6B58] shrink-0" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${tab === "registered" ? "registered" : "guest"} player by name...`}
                className="w-full text-xs sm:text-sm text-[#11311E] placeholder:text-slate-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {ROLE_FILTERS.map((rf) => (
              <button
                key={rf.value}
                type="button"
                onClick={() => setRoleFilter(rf.value)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-all ${
                  roleFilter === rf.value
                    ? "bg-sky-600 text-white border-sky-700 shadow-sm"
                    : "bg-white text-[#4B6B58] border-emerald-200 hover:text-[#11311E]"
                }`}
              >
                {rf.label}
              </button>
            ))}
          </div>

          {tab === "guest" && (
            <div className="pitch-strip rounded-xl px-3.5 py-2 text-[11px] font-semibold">
              Guest profiles track aggregate stats from practice matches. Played as one of these guests? Open a guest card or register an account to claim their career stats permanently.
            </div>
          )}
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
            {error}
          </div>
        )}

        <SeamDivider label={tab === "registered" ? `Registered Roster (${players.length})` : `Unclaimed Guest Profiles (${players.length})`} />

        {loading ? (
          <GroundLoader message="Loading player records..." />
        ) : players.length === 0 ? (
          <div className="ground-card rounded-2xl p-10 text-center space-y-2">
            <Users className="w-8 h-8 text-[#2EA44F] mx-auto opacity-80" />
            <p className="text-sm font-bold text-[#11311E]">
              {tab === "registered" ? "No registered players matched." : "No unclaimed guest players found."}
            </p>
            <p className="text-xs text-[#4B6B58]">
              {tab === "registered"
                ? "Try clearing your search or invite teammates to create their player cards."
                : "Guest player profiles appear here when added to practice matches."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {players.map((p) => {
              const stat = p.player_stat;
              const isGuest = p.is_guest ?? !p.user_id;
              const avg = calcBattingAverage(stat);
              const sr = calcStrikeRate(stat);
              const econ = calcEconomy(stat);

              const claimHref = !user
                ? `/login?mode=register&claimGuestId=${p.player_id}&redirect=${encodeURIComponent(`/players/${p.player_id}`)}`
                : !playerProfile
                ? `/onboarding?claim=${p.player_id}`
                : `/players/${p.player_id}`;

              return (
                <div key={p.player_id} className="ground-card rounded-2xl p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <Link
                          to={`/players/${p.player_id}`}
                          className="text-base font-black text-[#11311E] hover:text-[#2EA44F] transition-colors"
                        >
                          {p.player_name}
                        </Link>
                        <div className="text-[11px] font-semibold text-[#4B6B58] mt-0.5">
                          {p.player_role.replace("_", " ")} • {(p.batting_style ?? "RIGHT_HANDED").replace("_", " ")}
                        </div>
                        {p.specialization && (
                          <div className="text-[11px] text-[#0284C7] font-semibold mt-0.5">{p.specialization}</div>
                        )}
                      </div>

                      <span
                        className={`shrink-0 text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                          isGuest
                            ? "pitch-strip"
                            : "bg-emerald-100 text-[#1B6B32] border-emerald-300"
                        }`}
                      >
                        {isGuest ? "Guest" : "Registered"}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 tabular">
                      <div className="rounded-xl p-2.5 bg-sky-50 border border-sky-200 text-center">
                        <div className="text-[10px] font-bold uppercase text-sky-800">Matches</div>
                        <div className="text-base font-black text-sky-950">{stat?.matches ?? 0}</div>
                      </div>
                      <div className="rounded-xl p-2.5 bg-emerald-50 border border-emerald-200 text-center">
                        <div className="text-[10px] font-bold uppercase text-[#1B6B32]">Runs</div>
                        <div className="text-base font-black text-[#1B6B32]">{stat?.runs ?? 0}</div>
                        <div className="text-[10px] text-[#4B6B58]">Avg {avg} • SR {sr}</div>
                      </div>
                      <div className="rounded-xl p-2.5 bg-red-50 border border-red-200 text-center">
                        <div className="text-[10px] font-bold uppercase text-[#B71C1C]">Wickets</div>
                        <div className="text-base font-black text-[#B71C1C]">{stat?.wickets ?? 0}</div>
                        <div className="text-[10px] text-[#7F1D1D]">Econ {econ}</div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#D6F5CE] flex items-center gap-2.5">
                    <Link
                      to={`/players/${p.player_id}`}
                      className="tactile-btn flex-1 text-center py-2.5 px-4 rounded-xl bg-sky-100 border border-sky-300 text-xs sm:text-sm font-extrabold text-sky-950"
                    >
                      View Profile &amp; Stats
                    </Link>

                    {isGuest && (
                      <Link
                        to={claimHref}
                        className="tactile-btn parrot-btn py-2.5 px-4 rounded-xl text-xs sm:text-sm font-extrabold text-white"
                      >
                        Claim Stats
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </PageTransition>
  );
};
