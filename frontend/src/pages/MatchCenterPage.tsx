import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Eye, Play, Radio, Trash2, Trophy } from "lucide-react";
import { api, getApiError } from "../lib/api";
import { getSocket } from "../lib/socket";
import { useAuth } from "../context/AuthContext";
import type {
  BallScoredPayload,
  BallUndonePayload,
  LiveStateResponse,
  Match,
  ScorecardResponse,
  TossDecision,
} from "../types/api";
import { AnimatedScore, GroundLoader, LiveBeacon, SeamDivider } from "../components/CricketMotifs";
import { PageTransition } from "../components/PageTransition";

export const MatchCenterPage: React.FC = () => {
  const { matchId } = useParams<{ matchId: string }>();
  const navigate = useNavigate();
  const { user, isAdmin, playerProfile } = useAuth();

  const [match, setMatch] = useState<Match | null>(null);
  const [live, setLive] = useState<LiveStateResponse | null>(null);
  const [scorecard, setScorecard] = useState<ScorecardResponse | null>(null);
  const [activeTab, setActiveTab] = useState<number>(0);
  const [isCaptain, setIsCaptain] = useState(false);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Instant Start Match controls for SCHEDULED matches
  const [showStartForm, setShowStartForm] = useState(false);
  const [tossWinner, setTossWinner] = useState("");
  const [tossDecision, setTossDecision] = useState<TossDecision>("BAT");
  const [starting, setStarting] = useState(false);

  const loadAll = useCallback(async () => {
    if (!matchId) return;
    try {
      const [mRes, lRes, sRes] = await Promise.all([
        api.get<{ match: Match }>(`/matches/${matchId}`),
        api.get<LiveStateResponse>(`/matches/${matchId}/live`),
        api.get<ScorecardResponse>(`/matches/${matchId}/scorecard`),
      ]);
      const m = mRes.data.match;
      setMatch(m);
      setLive(lRes.data);
      setScorecard(sRes.data);
      setTossWinner((prev) => prev || m.team1_id);
      if (sRes.data.innings.length > 0 && activeTab >= sRes.data.innings.length) {
        setActiveTab(sRes.data.innings.length - 1);
      }

      if (playerProfile) {
        try {
          const [mem1, mem2] = await Promise.all([
            api.get<{ members: { player_id: string; role_team: string }[] }>(`/teams/${m.team1_id}/members`),
            api.get<{ members: { player_id: string; role_team: string }[] }>(`/teams/${m.team2_id}/members`),
          ]);
          const cap =
            mem1.data.members.some((x) => x.player_id === playerProfile.player_id && x.role_team === "CAPTAIN") ||
            mem2.data.members.some((x) => x.player_id === playerProfile.player_id && x.role_team === "CAPTAIN");
          setIsCaptain(cap);
        } catch {
          setIsCaptain(false);
        }
      } else {
        setIsCaptain(false);
      }
    } catch (err) {
      setError(getApiError(err, "Failed to load match."));
    } finally {
      setLoading(false);
    }
  }, [matchId, playerProfile, activeTab]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!matchId) return;
    const socket = getSocket();

    const joinRoom = () => {
      socket.emit("join_match", matchId);
    };

    const onReconnect = () => {
      joinRoom();
      void loadAll();
    };

    const onBallScored = (payload: BallScoredPayload) => {
      setLive((prev) =>
        prev
          ? {
              ...prev,
              innings_id: payload.innings_id,
              total_runs: payload.total_runs,
              total_wickets: payload.total_wickets,
              overs: payload.overs,
            }
          : {
              match_status: "LIVE",
              innings_id: payload.innings_id,
              total_runs: payload.total_runs,
              total_wickets: payload.total_wickets,
              overs: payload.overs,
            }
      );
      void loadAll();
    };

    const onBallUndone = (payload: BallUndonePayload) => {
      setLive((prev) =>
        prev
          ? {
              ...prev,
              innings_id: payload.innings_id,
              total_runs: payload.total_runs,
              total_wickets: payload.total_wickets,
              overs: payload.overs,
            }
          : {
              match_status: "LIVE",
              innings_id: payload.innings_id,
              total_runs: payload.total_runs,
              total_wickets: payload.total_wickets,
              overs: payload.overs,
            }
      );
      void loadAll();
    };

    const onMatchDeleted = (payload: { match_id?: string }) => {
      if (!payload?.match_id || payload.match_id === matchId) {
        setMatch(null);
        setError("This match was deleted by an admin.");
      }
    };

    joinRoom();
    socket.on("connect", onReconnect);
    socket.on("ball_scored", onBallScored);
    socket.on("ball_undone", onBallUndone);
    socket.on("match_deleted", onMatchDeleted);

    return () => {
      socket.off("connect", onReconnect);
      socket.off("ball_scored", onBallScored);
      socket.off("ball_undone", onBallUndone);
      socket.off("match_deleted", onMatchDeleted);
      socket.emit("leave_match", matchId);
    };
  }, [matchId, loadAll]);

  if (loading) return <GroundLoader message="Tuning into match center..." />;

  if (!match || !scorecard) {
    return (
      <PageTransition>
        <div className="max-w-xl mx-auto px-4 py-12">
          <div className="ground-card rounded-2xl p-6 text-center space-y-3">
            <p className="text-sm text-red-700 font-semibold">{error ?? "Match not found."}</p>
            <Link to="/" className="text-xs font-bold text-[#0284C7] underline">
              Back to Match Hub
            </Link>
          </div>
        </div>
      </PageTransition>
    );
  }

  // Practice matches: host or admin can start/score; formal matches: captains or admin
  const canManage =
    isAdmin ||
    (match.match_type === "PRACTICE"
      ? match.host_user_id
        ? match.host_user_id === user?.user_id
        : isCaptain
      : isCaptain);

  const handleDeleteMatch = async () => {
    const label = `${scorecard.team1} vs ${scorecard.team2}`;
    const msg =
      match.status === "LIVE"
        ? `Delete LIVE match "${label}" and all recorded deliveries?`
        : match.status === "COMPLETED"
        ? `Delete COMPLETED match "${label}"? Career player and team stats from this match will also be reverted.`
        : `Delete match "${label}" (${match.status}) permanently?`;
    if (!window.confirm(msg)) return;

    setDeleting(true);
    setError(null);
    try {
      await api.delete(`/matches/${match.match_id}`);
      navigate("/", { replace: true });
    } catch (err) {
      setError(getApiError(err, "Failed to delete match."));
    } finally {
      setDeleting(false);
    }
  };

  const handleStartMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchId) return;
    setStarting(true);
    setError(null);
    try {
      await api.post(`/matches/${matchId}/start`, {
        toss_winner: tossWinner || match.team1_id,
        toss_decision: tossDecision,
      });
      navigate(`/matches/${matchId}/score`);
    } catch (err) {
      setError(getApiError(err, "Failed to start match."));
    } finally {
      setStarting(false);
    }
  };

  const currentInningsCard = scorecard.innings[activeTab];

  return (
    <PageTransition>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Top Match Hero */}
        <div className="ground-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              {match.status === "LIVE" ? (
                <LiveBeacon />
              ) : (
                <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200">
                  {match.status}
                </span>
              )}
              <span className="text-xs text-[#4B6B58] font-mono">
                {match.match_format} • {match.overs} Overs • {match.match_type}
              </span>
              {match.match_type === "PRACTICE" && !canManage && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200">
                  <Eye className="w-3 h-3" />
                  View Only (Host Manages Score)
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canManage && match.status === "SCHEDULED" && (
                <button
                  onClick={() => setShowStartForm((v) => !v)}
                  className="tactile-btn parrot-btn inline-flex items-center gap-2 px-5 py-3 rounded-2xl text-xs sm:text-sm font-extrabold text-white"
                >
                  <Play className="w-4 h-4" />
                  Start Match
                </button>
              )}

              {canManage && match.status === "LIVE" && (
                <Link
                  to={`/matches/${match.match_id}/score`}
                  className="tactile-btn leather-ball px-5 py-3 rounded-2xl text-xs sm:text-sm font-extrabold text-white"
                >
                  Open Host Scorer
                </Link>
              )}

              {isAdmin && (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleDeleteMatch()}
                  className="tactile-btn inline-flex items-center gap-1.5 px-4 py-3 rounded-2xl bg-red-50 border border-red-300 text-xs sm:text-sm font-extrabold text-red-700 hover:bg-red-100"
                >
                  <Trash2 className="w-4 h-4" />
                  {deleting ? "Deleting..." : "Delete Match"}
                </button>
              )}
            </div>
          </div>

          <h1 className="text-2xl sm:text-3xl font-black text-[#11311E]">
            {scorecard.team1} <span className="text-[#8D6234] font-semibold">vs</span> {scorecard.team2}
          </h1>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">{error}</div>
          )}

          {/* Immediate Start Match Card for Host when SCHEDULED */}
          {canManage && match.status === "SCHEDULED" && (
            <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50 border-2 border-[#2EA44F] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-black text-[#11311E]">Match Ready to Begin</h2>
                  <p className="text-xs text-[#4B6B58]">Record the toss and start live ball-by-ball scoring.</p>
                </div>
                {!showStartForm && (
                  <button
                    onClick={() => setShowStartForm(true)}
                    className="tactile-btn leather-ball inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-extrabold text-white"
                  >
                    <Play className="w-4 h-4" />
                    Start Match Now
                  </button>
                )}
              </div>

              {showStartForm && (
                <form onSubmit={handleStartMatch} className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-emerald-200">
                  <div>
                    <label className="block text-[11px] font-bold text-[#1B6B32] mb-1">Toss Winner</label>
                    <select
                      value={tossWinner}
                      onChange={(e) => setTossWinner(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-emerald-200 text-xs font-semibold text-[#11311E]"
                    >
                      <option value={match.team1_id}>{scorecard.team1}</option>
                      <option value={match.team2_id}>{scorecard.team2}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#1B6B32] mb-1">Toss Decision</label>
                    <select
                      value={tossDecision}
                      onChange={(e) => setTossDecision(e.target.value as TossDecision)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-emerald-200 text-xs font-semibold text-[#11311E]"
                    >
                      <option value="BAT">BAT</option>
                      <option value="BOWL">BOWL</option>
                    </select>
                  </div>
                  <div className="flex items-end">
                    <button
                      type="submit"
                      disabled={starting}
                      className="tactile-btn leather-ball w-full py-2.5 rounded-xl text-xs font-extrabold uppercase tracking-wider text-white"
                    >
                      {starting ? "Starting..." : "Confirm & Start"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {match.status === "COMPLETED" && scorecard.result_type && (
            <div className="pitch-strip inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold">
              <Trophy className="w-4 h-4 text-[#8D6234]" />
              {scorecard.result_type === "TIE"
                ? "Match Tied"
                : scorecard.result_type === "NO_RESULT"
                ? "No Result"
                : `${scorecard.winner === match.team1_id ? scorecard.team1 : scorecard.team2} won by ${
                    scorecard.result_margin
                  } ${scorecard.result_type === "WON_BY_RUNS" ? "runs" : "wickets"}`}
            </div>
          )}

          {/* Live Pitch Crease Panel */}
          {match.status === "LIVE" && live && live.innings_id && (
            <div className="space-y-4 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <AnimatedScore
                  runs={live.total_runs ?? 0}
                  wickets={live.total_wickets ?? 0}
                  overs={live.overs ?? "0.0"}
                />
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-100 border border-sky-200 text-xs text-sky-800 font-bold">
                  <Radio className="w-3.5 h-3.5 animate-pulse text-[#0284C7]" />
                  Live Feed Connected
                </div>
              </div>

              {live.current_striker && (
                <div className="pitch-strip rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="bg-white/55 rounded-xl p-2.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider opacity-75">Striker *</div>
                    <div className="font-extrabold text-sm">{live.current_striker.name}</div>
                    <div className="text-xs font-bold tabular mt-0.5">
                      {live.current_striker.runs} ({live.current_striker.balls_faced}) • {live.current_striker.fours}x4{" "}
                      {live.current_striker.sixes}x6
                    </div>
                  </div>

                  <div className="bg-white/45 rounded-xl p-2.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider opacity-75">Non-Striker</div>
                    <div className="font-bold text-sm">{live.current_non_striker?.name ?? "—"}</div>
                    {live.current_non_striker && (
                      <div className="text-xs font-semibold tabular mt-0.5">
                        {live.current_non_striker.runs} ({live.current_non_striker.balls_faced}) •{" "}
                        {live.current_non_striker.fours}x4 {live.current_non_striker.sixes}x6
                      </div>
                    )}
                  </div>

                  <div className="bg-white/65 rounded-xl p-2.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider opacity-75">Bowler</div>
                    <div className="font-extrabold text-sm">{live.bowler?.name ?? "—"}</div>
                    {live.bowler && (
                      <div className="text-xs font-bold tabular mt-0.5">
                        {Math.floor(live.bowler.balls_bowled / 6)}.{live.bowler.balls_bowled % 6} -{" "}
                        {live.bowler.runs_conceded} - {live.bowler.wickets}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <SeamDivider label="Full Scorecard" />

        {scorecard.innings.length === 0 ? (
          <div className="ground-card rounded-2xl p-8 text-center text-sm text-[#4B6B58]">
            No innings have been started for this match yet.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {scorecard.innings.map((inn, idx) => (
                <button
                  key={inn.innings_id}
                  onClick={() => setActiveTab(idx)}
                  className={`tactile-btn px-4 py-2.5 rounded-xl text-xs font-extrabold border ${
                    activeTab === idx
                      ? "bg-[#2EA44F] border-emerald-700 text-white"
                      : "bg-white border-emerald-200 text-[#1B6B32]"
                  }`}
                >
                  {inn.innings_number === 1 ? "1st Innings" : "2nd Innings"}: {inn.batting_team} ({inn.total_runs}/
                  {inn.total_wickets})
                </button>
              ))}
            </div>

            {currentInningsCard && (
              <div className="ground-card rounded-3xl p-5 sm:p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-200 pb-4">
                  <div>
                    <h2 className="text-lg font-black text-[#11311E]">
                      {currentInningsCard.batting_team} — {currentInningsCard.total_runs}/
                      {currentInningsCard.total_wickets}{" "}
                      <span className="text-[#1B6B32] text-sm">({currentInningsCard.overs} ov)</span>
                    </h2>
                    <p className="text-xs text-[#4B6B58] mt-0.5">Bowling: {currentInningsCard.bowling_team}</p>
                  </div>
                  <div className="pitch-strip text-xs px-3 py-1.5 rounded-xl tabular font-semibold">
                    Extras: <strong>{currentInningsCard.extras.total}</strong> (b{" "}
                    {currentInningsCard.extras.byes}, lb {currentInningsCard.extras.leg_byes}, wd{" "}
                    {currentInningsCard.extras.wides}, nb {currentInningsCard.extras.no_balls}, pen{" "}
                    {currentInningsCard.extras.penalty})
                  </div>
                </div>

                {/* Batting Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-emerald-200 text-[#4B6B58] text-[11px] uppercase tracking-wider">
                        <th className="py-2.5 pr-4">Batter</th>
                        <th className="py-2.5 px-2 text-right">R</th>
                        <th className="py-2.5 px-2 text-right">B</th>
                        <th className="py-2.5 px-2 text-right">4s</th>
                        <th className="py-2.5 px-2 text-right">6s</th>
                        <th className="py-2.5 pl-2 text-right">SR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-emerald-100 tabular">
                      {currentInningsCard.batting.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-4 text-center text-xs text-[#4B6B58]">
                            No batting records yet.
                          </td>
                        </tr>
                      ) : (
                        currentInningsCard.batting.map((b, bIdx) => (
                          <tr key={`${b.player_id ?? b.player_name}-${bIdx}`}>
                            <td className="py-3 pr-4">
                              {b.player_id ? (
                                <Link to={`/players/${b.player_id}`} className="font-bold text-[#11311E] hover:text-[#2EA44F]">
                                  {b.player_name}
                                </Link>
                              ) : (
                                <span className="font-semibold text-[#4B6B58]">{b.player_name}</span>
                              )}
                              <div className="text-[11px] text-[#4B6B58]">
                                {b.is_out
                                  ? formatDismissal(b.dismissal_type, b.bowler_name, b.fielder_name)
                                  : b.dismissal_type}
                              </div>
                            </td>
                            <td className="py-3 px-2 text-right font-black text-[#1B6B32]">{b.runs}</td>
                            <td className="py-3 px-2 text-right text-[#4B6B58]">{b.balls_faced}</td>
                            <td className="py-3 px-2 text-right text-[#4B6B58]">{b.fours}</td>
                            <td className="py-3 px-2 text-right text-[#4B6B58]">{b.sixes}</td>
                            <td className="py-3 pl-2 text-right font-semibold">{b.strike_rate.toFixed(2)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Bowling Table */}
                <div className="overflow-x-auto pt-3 border-t border-emerald-200">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-emerald-200 text-[#4B6B58] text-[11px] uppercase tracking-wider">
                        <th className="py-2.5 pr-4">Bowler</th>
                        <th className="py-2.5 px-2 text-right">O</th>
                        <th className="py-2.5 px-2 text-right">R</th>
                        <th className="py-2.5 px-2 text-right">W</th>
                        <th className="py-2.5 pl-2 text-right">ECON</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-emerald-100 tabular">
                      {currentInningsCard.bowling.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-4 text-center text-xs text-[#4B6B58]">
                            No bowling records yet.
                          </td>
                        </tr>
                      ) : (
                        currentInningsCard.bowling.map((bw, bwIdx) => (
                          <tr key={`${bw.player_id ?? bw.player_name}-${bwIdx}`}>
                            <td className="py-2.5 pr-4">
                              {bw.player_id ? (
                                <Link to={`/players/${bw.player_id}`} className="font-bold text-[#11311E] hover:text-[#2EA44F]">
                                  {bw.player_name}
                                </Link>
                              ) : (
                                <span className="font-semibold text-[#4B6B58]">{bw.player_name}</span>
                              )}
                            </td>
                            <td className="py-2.5 px-2 text-right">{bw.overs}</td>
                            <td className="py-2.5 px-2 text-right text-[#4B6B58]">{bw.runs_conceded}</td>
                            <td className="py-2.5 px-2 text-right font-black text-[#D92D34]">{bw.wickets}</td>
                            <td className="py-2.5 pl-2 text-right">{bw.economy.toFixed(2)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </PageTransition>
  );
};

function formatDismissal(type: string, bowler?: string | null, fielder?: string | null): string {
  switch (type) {
    case "CAUGHT":
      return `c ${fielder ?? "Fielder"} b ${bowler ?? "Bowler"}`;
    case "STUMPED":
      return `st ${fielder ?? "WK"} b ${bowler ?? "Bowler"}`;
    case "RUN_OUT":
      return `run out (${fielder ?? "Fielder"})`;
    case "BOWLED":
      return `b ${bowler ?? "Bowler"}`;
    case "LBW":
      return `lbw b ${bowler ?? "Bowler"}`;
    case "HIT_WICKET":
      return `hit wicket b ${bowler ?? "Bowler"}`;
    case "RETIRED_OUT":
      return "retired out";
    default:
      return type;
  }
}
