import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Award, Calendar, Eye, Flame, Play, Plus, Search, Swords, Trash2, Trophy, Users, X } from "lucide-react";
import { api, getApiError } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import type {
  LeaderboardResponse,
  LiveStateResponse,
  Match,
  MatchFormat,
  MatchStatus,
  PlayerProfile,
  PlayerRole,
  Team,
  TossDecision,
} from "../types/api";
import { AnimatedScore, GroundLoader, LiveBeacon, SeamDivider } from "../components/CricketMotifs";
import { PageTransition } from "../components/PageTransition";

type FilterTab = "ALL" | MatchStatus;

interface PracticePlayerDraft {
  kind: "guest" | "existing_guest" | "registered";
  player_id: string;
  player_name: string;
  player_role: PlayerRole;
}

export const MatchHubPage: React.FC = () => {
  const { user, isAdmin, playerProfile } = useAuth();
  const navigate = useNavigate();

  const [matches, setMatches] = useState<Match[]>([]);
  const [myCaptainTeamIds, setMyCaptainTeamIds] = useState<Set<string>>(new Set());
  const [myTeams, setMyTeams] = useState<Team[]>([]);
  const [allTeams, setAllTeams] = useState<Team[]>([]);
  const [featuredLive, setFeaturedLive] = useState<LiveStateResponse | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardResponse>({ batting: [], bowling: [] });
  const [filter, setFilter] = useState<FilterTab>("ALL");
  const [showAllMatches, setShowAllMatches] = useState(false);
  const [loading, setLoading] = useState(true);
  const [deletingMatchId, setDeletingMatchId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [prError, setPrError] = useState<string | null>(null);

  const [showChallengeModal, setShowChallengeModal] = useState(false);
  const [showPracticeModal, setShowPracticeModal] = useState(false);
  const [tossMatch, setTossMatch] = useState<Match | null>(null);

  // Challenge form
  const [chTeam1, setChTeam1] = useState("");
  const [chTeam2, setChTeam2] = useState("");
  const [chFormat, setChFormat] = useState<MatchFormat>("T20");
  const [chOvers, setChOvers] = useState(20);
  const [chTime, setChTime] = useState(() => new Date(Date.now() + 3600_000).toISOString().slice(0, 16));
  const [chLoading, setChLoading] = useState(false);

  // Practice form
  const [prFormat, setPrFormat] = useState<MatchFormat>("CUSTOM");
  const [prOvers, setPrOvers] = useState(6);
  const [prTeam1Name, setPrTeam1Name] = useState("Turf XI A");
  const [prTeam2Name, setPrTeam2Name] = useState("Turf XI B");
  const [prTeam1Players, setPrTeam1Players] = useState<PracticePlayerDraft[]>([
    { kind: "guest", player_id: "", player_name: "Player A1", player_role: "BATSMAN" },
    { kind: "guest", player_id: "", player_name: "Player A2", player_role: "ALL_ROUNDER" },
  ]);
  const [prTeam2Players, setPrTeam2Players] = useState<PracticePlayerDraft[]>([
    { kind: "guest", player_id: "", player_name: "Player B1", player_role: "BOWLER" },
    { kind: "guest", player_id: "", player_name: "Player B2", player_role: "ALL_ROUNDER" },
  ]);
  const [prLoading, setPrLoading] = useState(false);

  // Toss form
  const [tossWinner, setTossWinner] = useState("");
  const [tossDecision, setTossDecision] = useState<TossDecision>("BAT");
  const [tossLoading, setTossLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [matchRes, lbRes] = await Promise.all([
        api.get<{ matches: Match[] }>("/matches"),
        api.get<LeaderboardResponse>("/players/leaderboard", { params: { limit: 5 } }).catch(() => ({
          data: { batting: [], bowling: [] },
        })),
      ]);
      const list = matchRes.data.matches;
      setMatches(list);
      setLeaderboard(lbRes.data);

      const firstLive = list.find((m) => m.status === "LIVE");
      if (firstLive) {
        try {
          const liveRes = await api.get<LiveStateResponse>(`/matches/${firstLive.match_id}/live`);
          setFeaturedLive(liveRes.data);
        } catch {
          setFeaturedLive(null);
        }
      } else {
        setFeaturedLive(null);
      }

      if (user) {
        if (isAdmin) {
          try {
            const allTeamsRes = await api.get<{ teams: Team[] }>("/teams");
            setAllTeams(allTeamsRes.data.teams);
            if (allTeamsRes.data.teams.length > 0 && !chTeam1) {
              setChTeam1(allTeamsRes.data.teams[0].team_id);
            }
          } catch {
            setAllTeams([]);
          }
        } else {
          setAllTeams([]);
        }

        if (playerProfile) {
          try {
            const teamRes = await api.get<{ teams: Team[] }>("/teams/me");
            const teams = teamRes.data.teams;
            setMyTeams(teams);
            const captainSet = new Set<string>();
            await Promise.all(
              teams.map(async (t) => {
                try {
                  const memRes = await api.get<{ members: { player_id: string; role_team: string }[] }>(
                    `/teams/${t.team_id}/members`
                  );
                  const me = memRes.data.members.find((m) => m.player_id === playerProfile.player_id);
                  if (me?.role_team === "CAPTAIN") {
                    captainSet.add(t.team_id);
                  }
                } catch {
                  // ignore
                }
              })
            );
            setMyCaptainTeamIds(captainSet);
            if (captainSet.size > 0 && !chTeam1) {
              setChTeam1(Array.from(captainSet)[0]);
            }
          } catch {
            setMyTeams([]);
          }
        } else {
          setMyTeams([]);
          setMyCaptainTeamIds(new Set());
        }
      } else {
        setMyTeams([]);
        setAllTeams([]);
        setMyCaptainTeamIds(new Set());
      }
    } catch (err) {
      setError(getApiError(err, "Failed to load matches."));
    } finally {
      setLoading(false);
    }
  }, [user, isAdmin, playerProfile, chTeam1]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const featuredLiveMatch = useMemo(() => matches.find((m) => m.status === "LIVE") ?? null, [matches]);

  const filteredMatches = useMemo(() => {
    if (filter === "ALL") return matches;
    return matches.filter((m) => m.status === filter);
  }, [matches, filter]);

  const displayedMatches = useMemo(
    () => (showAllMatches ? filteredMatches : filteredMatches.slice(0, 4)),
    [filteredMatches, showAllMatches]
  );

  const canManageMatch = (m: Match) => {
    if (isAdmin) return true;
    const isEitherCap = myCaptainTeamIds.has(m.team1_id) || myCaptainTeamIds.has(m.team2_id);
    if (m.match_type === "PRACTICE") {
      if (m.host_user_id) return m.host_user_id === user?.user_id;
      return isEitherCap;
    }
    return isEitherCap;
  };

  const handleDeleteMatch = async (m: Match) => {
    const label = `${m.team1?.team_name ?? "Team 1"} vs ${m.team2?.team_name ?? "Team 2"}`;
    const msg =
      m.status === "LIVE"
        ? `Delete LIVE match "${label}" and all recorded deliveries?`
        : m.status === "COMPLETED"
        ? `Delete COMPLETED match "${label}"? Career player and team stats from this match will also be reverted.`
        : `Delete match "${label}" (${m.status}) permanently?`;
    if (!window.confirm(msg)) return;

    setDeletingMatchId(m.match_id);
    setError(null);
    try {
      await api.delete(`/matches/${m.match_id}`);
      await loadData();
    } catch (err) {
      setError(getApiError(err, "Failed to delete match."));
    } finally {
      setDeletingMatchId(null);
    }
  };

  const handleChallengeRespond = async (matchId: string, action: "accept" | "reject" | "cancel") => {
    setError(null);
    try {
      await api.post(`/matches/${matchId}/${action}`);
      await loadData();
    } catch (err) {
      setError(getApiError(err, `Failed to ${action} challenge.`));
    }
  };

  const handleCreateChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    setChLoading(true);
    setError(null);
    try {
      await api.post("/matches", {
        team1_id: chTeam1.trim(),
        team2_id: chTeam2.trim(),
        match_format: chFormat,
        overs: Number(chOvers),
        scheduled_time: new Date(chTime).toISOString(),
      });
      setShowChallengeModal(false);
      setChTeam2("");
      await loadData();
    } catch (err) {
      setError(getApiError(err, "Failed to issue match challenge."));
    } finally {
      setChLoading(false);
    }
  };

  const handleCreatePractice = async (e: React.FormEvent) => {
    e.preventDefault();
    setPrLoading(true);
    setError(null);
    setPrError(null);
    try {
      const validateList = (arr: PracticePlayerDraft[], label: string) => {
        for (const p of arr) {
          if ((p.kind === "registered" || p.kind === "existing_guest") && !p.player_id) {
            throw new Error(`Please select a player from search for ${label}.`);
          }
          if (p.kind === "guest" && !p.player_name.trim()) {
            throw new Error(`Please enter a guest player name for ${label}.`);
          }
        }
      };
      validateList(prTeam1Players, prTeam1Name || "Team 1");
      validateList(prTeam2Players, prTeam2Name || "Team 2");

      const mapPlayers = (arr: PracticePlayerDraft[]) =>
        arr.map((p) =>
          p.kind === "registered" || p.kind === "existing_guest"
            ? { player_id: p.player_id }
            : { player_name: p.player_name.trim(), player_role: p.player_role }
        );

      const res = await api.post<{ match: Match }>("/matches/practice", {
        match_format: prFormat,
        overs: Number(prOvers),
        team1: { team_name: prTeam1Name.trim(), players: mapPlayers(prTeam1Players) },
        team2: { team_name: prTeam2Name.trim(), players: mapPlayers(prTeam2Players) },
      });
      setShowPracticeModal(false);
      // Immediately open the newly created practice match where the Start Match button is front and center
      navigate(`/matches/${res.data.match.match_id}`);
    } catch (err) {
      setPrError(getApiError(err, "Failed to create practice match."));
    } finally {
      setPrLoading(false);
    }
  };

  const handleStartMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tossMatch) return;
    setTossLoading(true);
    setError(null);
    try {
      await api.post(`/matches/${tossMatch.match_id}/start`, {
        toss_winner: tossWinner,
        toss_decision: tossDecision,
      });
      const id = tossMatch.match_id;
      setTossMatch(null);
      navigate(`/matches/${id}/score`);
    } catch (err) {
      setError(getApiError(err, "Failed to start match."));
    } finally {
      setTossLoading(false);
    }
  };

  const captainTeams = myTeams.filter((t) => myCaptainTeamIds.has(t.team_id));

  return (
    <PageTransition>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Top Pavilion Header */}
        <div className="ground-card rounded-3xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-[#11311E]">The Pavilion — Match Hub</h1>
            <p className="text-xs sm:text-sm text-[#4B6B58] mt-1">
              Daylight live scoreboards, formal team challenges, and host-controlled practice matches
            </p>
          </div>
          {user && (
            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => setShowPracticeModal(true)}
                className="tactile-btn parrot-btn inline-flex items-center gap-2 px-5 py-3 rounded-2xl text-xs sm:text-sm font-extrabold text-white"
              >
                <Plus className="w-4 h-4" />
                Create Practice Match
              </button>
              <button
                onClick={() => setShowChallengeModal(true)}
                className="tactile-btn leather-ball inline-flex items-center gap-2 px-5 py-3 rounded-2xl text-xs sm:text-sm font-extrabold text-white"
              >
                <Swords className="w-4 h-4" />
                Challenge Team
              </button>
            </div>
          )}
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
            {error}
          </div>
        )}

        {/* Two-Half Split: Left = Matches Section, Right = Leaderboards */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT HALF: MATCHES SECTION */}
          <div className="lg:col-span-6 space-y-5">
            {/* Featured Live Match */}
            {featuredLiveMatch && (
              <div className="ground-card rounded-3xl p-5 sm:p-6 border-2 border-[#5CE13D] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <LiveBeacon label={`LIVE • ${featuredLiveMatch.match_format} • ${featuredLiveMatch.match_type}`} />
                    <span className="text-xs text-[#4B6B58] font-semibold">{featuredLiveMatch.overs} Overs</span>
                  </div>
                  <span className="text-xs font-bold text-[#0284C7] bg-sky-100 border border-sky-300 px-3 py-1 rounded-full">
                    {featuredLiveMatch.team1?.team_name} vs {featuredLiveMatch.team2?.team_name}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                  <div>
                    {featuredLive && featuredLive.total_runs !== undefined ? (
                      <AnimatedScore
                        runs={featuredLive.total_runs}
                        wickets={featuredLive.total_wickets ?? 0}
                        overs={featuredLive.overs ?? "0.0"}
                      />
                    ) : (
                      <div className="text-lg font-bold text-[#11311E]">Innings Starting Soon</div>
                    )}
                  </div>

                  <div className="pitch-strip rounded-2xl p-3.5 text-center space-y-0.5">
                    <div className="text-[10px] font-extrabold uppercase tracking-widest opacity-75">On the Crease</div>
                    <div className="text-sm font-black">
                      {featuredLive?.current_striker
                        ? `${featuredLive.current_striker.name}* ${featuredLive.current_striker.runs}(${featuredLive.current_striker.balls_faced})`
                        : "Awaiting first delivery"}
                    </div>
                    {featuredLive?.bowler && (
                      <div className="text-xs font-semibold opacity-80">
                        Bowler: {featuredLive.bowler.name} ({featuredLive.bowler.wickets}-{featuredLive.bowler.runs_conceded})
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-3">
                  <Link
                    to={`/matches/${featuredLiveMatch.match_id}`}
                    className="tactile-btn px-5 py-2.5 rounded-xl bg-sky-100 border border-sky-300 text-xs sm:text-sm font-extrabold text-sky-950"
                  >
                    Watch Live
                  </Link>
                  {canManageMatch(featuredLiveMatch) && (
                    <Link
                      to={`/matches/${featuredLiveMatch.match_id}/score`}
                      className="tactile-btn leather-ball px-5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold text-white"
                    >
                      Open Scorer
                    </Link>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      disabled={deletingMatchId === featuredLiveMatch.match_id}
                      onClick={() => void handleDeleteMatch(featuredLiveMatch)}
                      className="tactile-btn inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-red-50 border border-red-300 text-xs sm:text-sm font-extrabold text-red-700 hover:bg-red-100"
                    >
                      <Trash2 className="w-4 h-4" />
                      {deletingMatchId === featuredLiveMatch.match_id ? "Deleting..." : "Delete Match"}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Match Filter Bar */}
            <div className="flex flex-wrap items-center gap-1.5 bg-white p-1.5 rounded-2xl border border-[#9CE889] w-fit shadow-sm">
              {(["ALL", "LIVE", "PENDING", "SCHEDULED", "COMPLETED"] as FilterTab[]).map((tab) => (
                <button
                  key={tab}
                  onClick={() => {
                    setFilter(tab);
                    setShowAllMatches(false);
                  }}
                  className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition-all ${
                    filter === tab ? "parrot-btn text-white shadow-sm" : "text-[#3B6B38] hover:text-[#11311E] hover:bg-[#EEFFE9]"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            <SeamDivider label={showAllMatches ? `All Matches (${filteredMatches.length})` : "Recent Matches"} />

            {loading ? (
              <GroundLoader message="Checking ground fixtures..." />
            ) : filteredMatches.length === 0 ? (
              <div className="ground-card rounded-2xl p-10 text-center space-y-2">
                <Trophy className="w-8 h-8 text-[#45C428] mx-auto opacity-85" />
                <p className="text-sm font-semibold text-[#11311E]">No matches found in this view.</p>
                <p className="text-xs text-[#4B6B58]">Issue a formal challenge or spin up a practice match.</p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-4">
                  {displayedMatches.map((m) => {
                  const isT1Cap = myCaptainTeamIds.has(m.team1_id);
                  const isT2Cap = myCaptainTeamIds.has(m.team2_id);
                  const isEitherCap = isT1Cap || isT2Cap;
                  const isChallengerCap = m.challenger_team_id ? myCaptainTeamIds.has(m.challenger_team_id) : false;
                  const isOpponentCap = isEitherCap && !isChallengerCap;
                  const canManage = canManageMatch(m);

                  return (
                    <div key={m.match_id} className="ground-card rounded-2xl p-5 flex flex-col justify-between gap-4">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <StatusBadge status={m.status} />
                          <span className="text-[11px] font-mono text-[#4B6B58]">
                            {m.match_format} • {m.overs} ov •{" "}
                            <span className={m.match_type === "PRACTICE" ? "text-[#0284C7] font-bold" : "text-[#167A19] font-bold"}>
                              {m.match_type}
                            </span>
                          </span>
                        </div>

                        <div>
                          <h3 className="text-base font-extrabold text-[#11311E] leading-snug">
                            {m.team1?.team_name ?? "Team 1"} <span className="text-[#8D6234] font-semibold">vs</span>{" "}
                            {m.team2?.team_name ?? "Team 2"}
                          </h3>
                          <div className="flex items-center gap-1.5 text-xs text-[#4B6B58] mt-1">
                            <Calendar className="w-3.5 h-3.5" />
                            {new Date(m.scheduled_time).toLocaleString()}
                          </div>
                        </div>

                        {m.match_type === "PRACTICE" && !canManage && (
                          <div className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200">
                            <Eye className="w-3 h-3" />
                            View Only (Host Manages Score)
                          </div>
                        )}

                        {m.status === "COMPLETED" && m.result_type && (
                          <div className="pitch-strip rounded-xl px-3 py-1.5 text-xs font-extrabold">
                            {formatResult(m)}
                          </div>
                        )}
                      </div>

                      <div className="pt-3 border-t border-[#D6F5CE] flex flex-wrap gap-2">
                        <Link
                          to={`/matches/${m.match_id}`}
                          className="tactile-btn flex-1 text-center py-2.5 px-4 rounded-xl bg-sky-100 border border-sky-300 text-xs sm:text-sm font-extrabold text-sky-950"
                        >
                          {m.status === "LIVE" ? "Watch Live" : m.status === "COMPLETED" ? "Scorecard" : "View Match"}
                        </Link>

                        {m.status === "PENDING" && (isOpponentCap || isAdmin) && (
                          <>
                            <button
                              onClick={() => handleChallengeRespond(m.match_id, "accept")}
                              className="tactile-btn parrot-btn py-2.5 px-4 rounded-xl text-xs sm:text-sm font-extrabold text-white"
                            >
                              Accept
                            </button>
                            <button
                              onClick={() => handleChallengeRespond(m.match_id, "reject")}
                              className="tactile-btn leather-ball py-2.5 px-4 rounded-xl text-xs sm:text-sm font-extrabold text-white"
                            >
                              Reject
                            </button>
                          </>
                        )}

                        {m.status === "PENDING" && (isChallengerCap || isAdmin) && (
                          <button
                            onClick={() => handleChallengeRespond(m.match_id, "cancel")}
                            className="tactile-btn py-2.5 px-4 rounded-xl bg-red-100 border border-red-300 text-xs sm:text-sm font-extrabold text-red-800"
                          >
                            Cancel
                          </button>
                        )}

                        {m.status === "SCHEDULED" && canManage && (
                          <button
                            onClick={() => {
                              setTossMatch(m);
                              setTossWinner(m.team1_id);
                              setTossDecision("BAT");
                            }}
                            className="tactile-btn parrot-btn inline-flex items-center gap-1.5 py-2.5 px-4 rounded-xl text-white text-xs sm:text-sm font-extrabold"
                          >
                            <Play className="w-4 h-4" />
                            Start Match
                          </button>
                        )}

                        {m.status === "LIVE" && canManage && (
                          <Link
                            to={`/matches/${m.match_id}/score`}
                            className="tactile-btn leather-ball py-2.5 px-4 rounded-xl text-xs sm:text-sm font-extrabold text-white"
                          >
                            Manage Score
                          </Link>
                        )}

                        {isAdmin && (
                          <button
                            type="button"
                            disabled={deletingMatchId === m.match_id}
                            onClick={() => void handleDeleteMatch(m)}
                            title="Delete match (Admin)"
                            className="tactile-btn inline-flex items-center gap-1 py-2.5 px-3.5 rounded-xl bg-red-50 border border-red-300 text-xs font-extrabold text-red-700 hover:bg-red-100"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {deletingMatchId === m.match_id ? "Deleting..." : "Delete"}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                </div>

                {filteredMatches.length > 4 && (
                  <div className="flex justify-center pt-1">
                    <button
                      type="button"
                      onClick={() => setShowAllMatches((v) => !v)}
                      className="tactile-btn px-5 py-2.5 rounded-xl bg-white border border-[#9CE889] text-xs sm:text-sm font-extrabold text-[#167A19] hover:bg-[#EEFFE9]"
                    >
                      {showAllMatches ? "Show Recent 4 Matches" : `View All ${filteredMatches.length} Matches`}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* RIGHT HALF: LEADERBOARDS SECTION */}
          <section className="lg:col-span-6 space-y-4 lg:sticky lg:top-20" aria-label="Ground Leaderboards">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg sm:text-xl font-black text-[#11311E] flex items-center gap-2">
                <Award className="w-5 h-5 text-[#EA333B]" />
                Ground Leaderboards
              </h2>
              <Link
                to="/players"
                className="tactile-btn parrot-btn inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold text-white"
              >
                <Users className="w-4 h-4" />
                All Players &amp; Profiles →
              </Link>
            </div>

            <div className="space-y-4">
              {/* Batting Leaderboard: ONLY Matches, Runs, Average, Strike Rate */}
              <div className="ground-card rounded-3xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#167A19]">
                    Top 5 Batsmen
                  </span>
                  <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-[#E3FDE0] text-[#167A19] border border-[#8CE279]">
                    Batting Leaders
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#B7F0A9] text-[#4B6B58] text-[10px] sm:text-[11px] uppercase tracking-wider">
                        <th className="py-2 pr-2">#</th>
                        <th className="py-2 pr-3">Player</th>
                        <th className="py-2 px-2 text-right">Matches</th>
                        <th className="py-2 px-2 text-right">Runs</th>
                        <th className="py-2 px-2 text-right">Avg</th>
                        <th className="py-2 pl-2 text-right">SR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4FDE0] tabular">
                      {leaderboard.batting.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-xs text-[#4B6B58]">
                            Complete a match to populate batting leaders.
                          </td>
                        </tr>
                      ) : (
                        leaderboard.batting.map((b, i) => (
                          <tr key={b.player_id} className="hover:bg-[#EFFFEC] transition-colors">
                            <td className="py-2.5 pr-2 font-black text-[#8D6234]">{i + 1}</td>
                            <td className="py-2.5 pr-3">
                              <Link
                                to={`/players/${b.player_id}`}
                                className="font-bold text-[#11311E] hover:text-[#3EC322] inline-flex items-center gap-1.5"
                              >
                                <span>{b.player_name}</span>
                                {b.is_guest && (
                                  <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded pitch-strip">
                                    Guest
                                  </span>
                                )}
                              </Link>
                            </td>
                            <td className="py-2.5 px-2 text-right text-[#4B6B58] font-semibold">{b.matches}</td>
                            <td className="py-2.5 px-2 text-right font-black text-[#167A19]">{b.runs}</td>
                            <td className="py-2.5 px-2 text-right font-semibold text-[#11311E]">{b.average.toFixed(2)}</td>
                            <td className="py-2.5 pl-2 text-right font-semibold text-[#0284C7]">
                              {b.strike_rate.toFixed(2)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Bowling Leaderboard: ONLY Matches, Wickets, Economy */}
              <div className="ground-card rounded-3xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#B71C1C]">
                    Top 5 Bowlers
                  </span>
                  <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-red-100 text-[#B71C1C] border border-red-200">
                    Bowling Leaders
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#B7F0A9] text-[#4B6B58] text-[10px] sm:text-[11px] uppercase tracking-wider">
                        <th className="py-2 pr-2">#</th>
                        <th className="py-2 pr-3">Player</th>
                        <th className="py-2 px-2 text-right">Matches</th>
                        <th className="py-2 px-2 text-right">Wickets</th>
                        <th className="py-2 pl-2 text-right">Econ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4FDE0] tabular">
                      {leaderboard.bowling.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-xs text-[#4B6B58]">
                            Complete a match to populate bowling leaders.
                          </td>
                        </tr>
                      ) : (
                        leaderboard.bowling.map((bw, i) => (
                          <tr key={bw.player_id} className="hover:bg-[#EFFFEC] transition-colors">
                            <td className="py-2.5 pr-2 font-black text-[#8D6234]">{i + 1}</td>
                            <td className="py-2.5 pr-3">
                              <Link
                                to={`/players/${bw.player_id}`}
                                className="font-bold text-[#11311E] hover:text-[#3EC322] inline-flex items-center gap-1.5"
                              >
                                <span>{bw.player_name}</span>
                                {bw.is_guest && (
                                  <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded pitch-strip">
                                    Guest
                                  </span>
                                )}
                              </Link>
                            </td>
                            <td className="py-2.5 px-2 text-right text-[#4B6B58] font-semibold">{bw.matches}</td>
                            <td className="py-2.5 px-2 text-right font-black text-[#EA333B]">{bw.wickets}</td>
                            <td className="py-2.5 pl-2 text-right font-semibold text-[#0284C7]">
                              {bw.economy.toFixed(2)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* CHALLENGE MODAL */}
        {showChallengeModal && (
          <ModalShell title="Issue Formal Match Challenge" onClose={() => setShowChallengeModal(false)}>
            {(isAdmin ? allTeams : captainTeams).length === 0 ? (
              <div className="space-y-3 text-xs text-[#4B6B58]">
                <p>
                  {isAdmin
                    ? "Create at least two registered teams first before issuing a formal challenge."
                    : "You need to be the Captain of a team to issue a formal match challenge."}
                </p>
                <Link
                  to="/teams"
                  className="tactile-btn leather-ball inline-block px-4 py-2 rounded-xl text-xs font-bold text-white"
                >
                  Go to Teams
                </Link>
              </div>
            ) : (
              <form onSubmit={handleCreateChallenge} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-[#1B6B32] mb-1">
                    {isAdmin ? "Team 1 (Admin)" : "Your Team (Captain)"}
                  </label>
                  <select
                    required
                    value={chTeam1}
                    onChange={(e) => setChTeam1(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E]"
                  >
                    {(isAdmin ? allTeams : captainTeams).map((t) => (
                      <option key={t.team_id} value={t.team_id}>
                        {t.team_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#1B6B32] mb-1">
                    {isAdmin && allTeams.length > 1 ? "Opponent Team" : "Opponent Team UUID"}
                  </label>
                  {isAdmin && allTeams.length > 1 && (
                    <select
                      value={chTeam2}
                      onChange={(e) => setChTeam2(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E] mb-2"
                    >
                      <option value="">-- Select opponent team (or paste UUID below) --</option>
                      {allTeams
                        .filter((t) => t.team_id !== chTeam1)
                        .map((t) => (
                          <option key={t.team_id} value={t.team_id}>
                            {t.team_name}
                          </option>
                        ))}
                    </select>
                  )}
                  <input
                    type="text"
                    required
                    value={chTeam2}
                    onChange={(e) => setChTeam2(e.target.value)}
                    placeholder="Paste opponent team UUID"
                    className="w-full px-3 py-2.5 rounded-xl bg-white border border-emerald-200 text-sm font-mono text-[#11311E]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#1B6B32] mb-1">Format</label>
                    <select
                      value={chFormat}
                      onChange={(e) => {
                        const fmt = e.target.value as MatchFormat;
                        setChFormat(fmt);
                        if (fmt === "T20") setChOvers(20);
                        if (fmt === "ODI") setChOvers(50);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E]"
                    >
                      <option value="T20">T20</option>
                      <option value="ODI">ODI</option>
                      <option value="TEST">TEST</option>
                      <option value="CUSTOM">CUSTOM</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#1B6B32] mb-1">Overs</label>
                    <input
                      type="number"
                      min={1}
                      max={90}
                      required
                      value={chOvers}
                      onChange={(e) => setChOvers(Number(e.target.value))}
                      className="w-full px-3 py-2.5 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#1B6B32] mb-1">Scheduled Time</label>
                  <input
                    type="datetime-local"
                    required
                    value={chTime}
                    onChange={(e) => setChTime(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={chLoading}
                  className="tactile-btn leather-ball w-full py-3 rounded-xl text-xs font-extrabold uppercase tracking-wider text-white"
                >
                  {chLoading ? "Sending Challenge..." : "Send Match Challenge"}
                </button>
              </form>
            )}
          </ModalShell>
        )}

        {/* PRACTICE MATCH MODAL */}
        {showPracticeModal && (
          <ModalShell title="Create Instant Practice Match" onClose={() => { setShowPracticeModal(false); setPrError(null); }} wide>
            <form onSubmit={handleCreatePractice} className="space-y-4">
              {prError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
                  {prError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#1B6B32] mb-1">Format</label>
                  <select
                    value={prFormat}
                    onChange={(e) => setPrFormat(e.target.value as MatchFormat)}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E]"
                  >
                    <option value="CUSTOM">CUSTOM</option>
                    <option value="T20">T20</option>
                    <option value="ODI">ODI</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#1B6B32] mb-1">Overs</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    required
                    value={prOvers}
                    onChange={(e) => setPrOvers(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E]"
                  />
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-[11px] font-semibold text-sky-900">
                As the match host, only you can start this match and manage scores. Everyone else can watch live.
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <PracticeTeamBuilder
                  label="Team 1"
                  teamName={prTeam1Name}
                  setTeamName={setPrTeam1Name}
                  players={prTeam1Players}
                  setPlayers={setPrTeam1Players}
                />
                <PracticeTeamBuilder
                  label="Team 2"
                  teamName={prTeam2Name}
                  setTeamName={setPrTeam2Name}
                  players={prTeam2Players}
                  setPlayers={setPrTeam2Players}
                />
              </div>

              <button
                type="submit"
                disabled={prLoading}
                className="tactile-btn parrot-btn w-full py-3.5 rounded-2xl text-xs sm:text-sm font-extrabold uppercase tracking-wider text-white"
              >
                {prLoading ? "Setting Up Pitch..." : "Create Practice Match"}
              </button>
            </form>
          </ModalShell>
        )}

        {/* TOSS & START MODAL */}
        {tossMatch && (
          <ModalShell title="Record Toss & Start Match" onClose={() => setTossMatch(null)}>
            <form onSubmit={handleStartMatch} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#1B6B32] mb-1.5">Toss Won By</label>
                <select
                  value={tossWinner}
                  onChange={(e) => setTossWinner(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E]"
                >
                  <option value={tossMatch.team1_id}>{tossMatch.team1?.team_name ?? "Team 1"}</option>
                  <option value={tossMatch.team2_id}>{tossMatch.team2?.team_name ?? "Team 2"}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#1B6B32] mb-1.5">Decision</label>
                <div className="grid grid-cols-2 gap-2.5">
                  {(["BAT", "BOWL"] as TossDecision[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setTossDecision(d)}
                      className={`tactile-btn py-3 rounded-xl text-xs sm:text-sm font-extrabold border ${
                        tossDecision === d
                          ? "parrot-btn text-white"
                          : "bg-white text-[#4B6B58] border-[#9CE889]"
                      }`}
                    >
                      Elect to {d}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="submit"
                disabled={tossLoading}
                className="tactile-btn leather-ball w-full py-3.5 rounded-2xl text-xs sm:text-sm font-extrabold uppercase tracking-wider text-white"
              >
                {tossLoading ? "Starting Match..." : "Start Live Match"}
              </button>
            </form>
          </ModalShell>
        )}
      </div>
    </PageTransition>
  );
};

const PracticeTeamBuilder: React.FC<{
  label: string;
  teamName: string;
  setTeamName: (v: string) => void;
  players: PracticePlayerDraft[];
  setPlayers: React.Dispatch<React.SetStateAction<PracticePlayerDraft[]>>;
}> = ({ label, teamName, setTeamName, players, setPlayers }) => {
  const [searchTerms, setSearchTerms] = useState<Record<number, string>>({});
  const [searchResults, setSearchResults] = useState<Record<number, PlayerProfile[]>>({});
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const runSearch = async (idx: number, query: string, targetKind: "registered" | "existing_guest") => {
    setSearchTerms((prev) => ({ ...prev, [idx]: query }));
    setOpenIndex(idx);
    try {
      const res = await api.get<{ players: PlayerProfile[] }>("/players", {
        params: {
          type: targetKind === "existing_guest" ? "guest" : "registered",
          ...(query.trim() ? { q: query.trim() } : {}),
        },
      });
      setSearchResults((prev) => ({ ...prev, [idx]: res.data.players }));
    } catch {
      setSearchResults((prev) => ({ ...prev, [idx]: [] }));
    }
  };

  return (
    <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-extrabold uppercase tracking-wider text-[#1B6B32]">{label}</span>
        <button
          type="button"
          onClick={() =>
            setPlayers((prev) => [
              ...prev,
              { kind: "guest", player_id: "", player_name: `Player ${prev.length + 1}`, player_role: "ALL_ROUNDER" },
            ])
          }
          className="px-2.5 py-1 rounded-lg bg-[#2EA44F] text-[11px] font-bold text-white shadow-sm"
        >
          + Add Player
        </button>
      </div>

      <input
        type="text"
        required
        value={teamName}
        onChange={(e) => setTeamName(e.target.value)}
        placeholder={`${label} Name`}
        className="w-full px-3 py-2 rounded-xl bg-white border border-emerald-200 text-xs font-semibold text-[#11311E]"
      />

      <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
        {players.map((p, idx) => (
          <div key={idx} className="p-2.5 rounded-xl bg-white border border-emerald-200 space-y-2 relative">
            <div className="flex items-center justify-between gap-2">
              <select
                value={p.kind}
                onChange={(e) => {
                  const kind = e.target.value as PracticePlayerDraft["kind"];
                  setPlayers((prev) =>
                    prev.map((item, i) =>
                      i === idx
                        ? {
                            ...item,
                            kind,
                            player_id: "",
                            player_name: kind === "guest" ? item.player_name || `Player ${idx + 1}` : "",
                          }
                        : item
                    )
                  );
                  if (kind === "registered" || kind === "existing_guest") {
                    void runSearch(idx, "", kind);
                  }
                }}
                className="px-2 py-1 rounded-lg bg-sky-50 border border-sky-200 text-[11px] font-bold text-sky-900"
              >
                <option value="guest">New Guest Player</option>
                <option value="existing_guest">Existing Guest (Search)</option>
                <option value="registered">Registered Player (Search)</option>
              </select>
              {players.length > 1 && (
                <button
                  type="button"
                  onClick={() => setPlayers((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-red-600 hover:text-red-800"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {p.kind === "registered" || p.kind === "existing_guest" ? (
              <div className="space-y-1.5">
                {p.player_id ? (
                  <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-emerald-100 border border-emerald-300 text-xs font-bold text-[#1B6B32]">
                    <span>
                      {p.player_name} ({p.player_role.replace("_", " ")})
                      {p.kind === "existing_guest" ? " • Guest" : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const k = p.kind as "registered" | "existing_guest";
                        setPlayers((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, player_id: "", player_name: "" } : item))
                        );
                        void runSearch(idx, "", k);
                      }}
                      className="text-red-700 hover:text-red-900"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="relative">
                    <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-emerald-200">
                      <Search className="w-3.5 h-3.5 text-[#4B6B58] shrink-0" />
                      <input
                        type="text"
                        value={searchTerms[idx] ?? ""}
                        onFocus={() => void runSearch(idx, searchTerms[idx] ?? "", p.kind as "registered" | "existing_guest")}
                        onChange={(e) => void runSearch(idx, e.target.value, p.kind as "registered" | "existing_guest")}
                        placeholder={
                          p.kind === "existing_guest"
                            ? "Search existing guest by name..."
                            : "Search registered player by name..."
                        }
                        className="w-full text-[11px] text-[#11311E] focus:outline-none"
                      />
                    </div>

                    {openIndex === idx && (searchResults[idx]?.length ?? 0) > 0 && (
                      <div className="mt-1 max-h-32 overflow-y-auto rounded-lg border border-emerald-200 bg-white shadow-md divide-y divide-emerald-100 z-20">
                        {searchResults[idx].map((found) => (
                          <button
                            key={found.player_id}
                            type="button"
                            onClick={() => {
                              setPlayers((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        player_id: found.player_id,
                                        player_name: found.player_name,
                                        player_role: found.player_role,
                                      }
                                    : item
                                )
                              );
                              setOpenIndex(null);
                            }}
                            className="w-full text-left px-2.5 py-1.5 hover:bg-emerald-50 flex items-center justify-between text-[11px]"
                          >
                            <span className="font-bold text-[#11311E]">{found.player_name}</span>
                            <span className="text-[10px] font-semibold text-[#0284C7]">
                              {found.player_role.replace("_", " ")}
                              {found.player_stat ? ` • ${found.player_stat.matches}M` : ""}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {openIndex === idx && searchResults[idx] && searchResults[idx].length === 0 && (
                      <div className="mt-1 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[10px] text-amber-800">
                        No {p.kind === "existing_guest" ? "guest" : "registered"} players matched &ldquo;{searchTerms[idx] ?? ""}&rdquo;.
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  required
                  value={p.player_name}
                  onChange={(e) =>
                    setPlayers((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, player_name: e.target.value } : item))
                    )
                  }
                  placeholder="Guest name"
                  className="px-2 py-1.5 rounded-lg bg-white border border-emerald-200 text-[11px] text-[#11311E]"
                />
                <select
                  value={p.player_role}
                  onChange={(e) =>
                    setPlayers((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, player_role: e.target.value as PlayerRole } : item))
                    )
                  }
                  className="px-2 py-1.5 rounded-lg bg-white border border-emerald-200 text-[11px] text-[#11311E]"
                >
                  <option value="BATSMAN">BATSMAN</option>
                  <option value="BOWLER">BOWLER</option>
                  <option value="ALL_ROUNDER">ALL_ROUNDER</option>
                  <option value="WICKET_KEEPER">WICKET_KEEPER</option>
                </select>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

const ModalShell: React.FC<{ title: string; onClose: () => void; wide?: boolean; children: React.ReactNode }> = ({
  title,
  onClose,
  wide,
  children,
}) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B2214]/45 backdrop-blur-sm p-4">
    <div className={`ground-card rounded-3xl p-5 sm:p-6 w-full ${wide ? "max-w-2xl" : "max-w-md"} max-h-[90vh] overflow-y-auto space-y-4`}>
      <div className="flex items-center justify-between border-b border-emerald-200 pb-3">
        <h3 className="text-base font-black text-[#11311E] flex items-center gap-2">
          <Flame className="w-4 h-4 text-[#D92D34]" />
          {title}
        </h3>
        <button onClick={onClose} className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-[#1B6B32]">
          <X className="w-4 h-4" />
        </button>
      </div>
      {children}
    </div>
  </div>
);

const StatusBadge: React.FC<{ status: MatchStatus }> = ({ status }) => {
  if (status === "LIVE") return <LiveBeacon />;
  const map: Record<Exclude<MatchStatus, "LIVE">, string> = {
    PENDING: "bg-amber-100 text-amber-800 border-amber-300",
    SCHEDULED: "bg-sky-100 text-sky-800 border-sky-300",
    COMPLETED: "bg-emerald-100 text-[#1B6B32] border-emerald-300",
    REJECTED: "bg-red-100 text-red-700 border-red-300",
    CANCELLED: "bg-red-100 text-red-700 border-red-300",
  };
  return (
    <span className={`text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${map[status]}`}>
      {status}
    </span>
  );
};

function formatResult(m: Match): string {
  if (m.result_type === "TIE") return "Match Tied";
  if (m.result_type === "NO_RESULT") return "No Result";
  const winnerName = m.winner === m.team1_id ? m.team1?.team_name : m.team2?.team_name;
  if (m.result_type === "WON_BY_RUNS") return `${winnerName ?? "Winner"} won by ${m.result_margin} runs`;
  if (m.result_type === "WON_BY_WICKETS") return `${winnerName ?? "Winner"} won by ${m.result_margin} wickets`;
  return "Completed";
}
