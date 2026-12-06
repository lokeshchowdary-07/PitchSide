import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  Flag,
  Lock,
  MoreVertical,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Trophy,
  UserCheck,
  X,
} from "lucide-react";
import { api, getApiError } from "../lib/api";
import { getSocket } from "../lib/socket";
import { useAuth } from "../context/AuthContext";
import type {
  Ball,
  BallScoredPayload,
  BallUndonePayload,
  InningStat,
  Match,
  ScorecardResponse,
  TeamMember,
  TossDecision,
} from "../types/api";
import { GroundLoader, LiveBeacon } from "../components/CricketMotifs";
import {
  AllowedDismissalType,
  AllowedExtraType,
  buildStatsMapFromScorecard,
  computePreselectedStrikerId,
  computeTransition,
  CreaseState,
  formatBallChipLabel,
  formatUndoneBallSummary,
  getAllowedDismissals,
  getBallsForCurrentOver,
  getDismissedPlayerIds,
  LocalSwapOverride,
  oversStringToBalls,
  PlayerLiveStat,
  PostOverBowlerSelection,
  PostWicketSelection,
  rebuildCreaseState,
  sortBalls,
} from "../utils/scoringEngine";

interface AttemptedBallPayload {
  innings_id: string;
  striker_id: string;
  non_striker_id: string;
  bowler_id: string;
  runs: number;
  extra_type?: AllowedExtraType;
  is_wicket: boolean;
  dismissal_type?: AllowedDismissalType;
  dismissed_player_id?: string;
  fielder_id?: string;
}

interface PendingStrikeContext {
  ballId: string;
  dismissalType: AllowedDismissalType;
  crossed: boolean;
  overEnded: boolean;
}

function readJsonStorage<T>(storage: Storage, key: string): T | null {
  try {
    const raw = storage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export const ScorerConsolePage: React.FC = () => {
  const { matchId } = useParams<{ matchId: string }>();
  const navigate = useNavigate();
  const { user, isAdmin, playerProfile, logout } = useAuth();

  // Server-sourced domain state
  const [match, setMatch] = useState<Match | null>(null);
  const [inningsList, setInningsList] = useState<InningStat[]>([]);
  const [activeInnings, setActiveInnings] = useState<InningStat | null>(null);
  const [balls, setBalls] = useState<Ball[]>([]);
  const [battingSquad, setBattingSquad] = useState<TeamMember[]>([]);
  const [bowlingSquad, setBowlingSquad] = useState<TeamMember[]>([]);
  const [team1Squad, setTeam1Squad] = useState<TeamMember[]>([]);
  const [team2Squad, setTeam2Squad] = useState<TeamMember[]>([]);
  const [statsMap, setStatsMap] = useState<Record<string, PlayerLiveStat>>({});

  // Crease state
  const [crease, setCrease] = useState<CreaseState>({
    strikerId: "",
    nonStrikerId: "",
    bowlerId: "",
    previousOverBowlerId: null,
    pendingPrompt: null,
    isFreeHit: false,
    lastBallOverEnded: false,
    survivingBatsmanId: null,
    pendingNewBatsmanId: null,
    lastBallCrossed: false,
  });

  // UI & control states
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [inFlight, setInFlight] = useState(false);
  const [inFlightLabel, setInFlightLabel] = useState<string>("");
  const inFlightRef = useRef(false);
  const lastUndoAtRef = useRef(0);
  const creaseRef = useRef(crease);
  creaseRef.current = crease;
  const activeInningsRef = useRef(activeInnings);
  activeInningsRef.current = activeInnings;
  const team1SquadRef = useRef(team1Squad);
  team1SquadRef.current = team1Squad;
  const team2SquadRef = useRef(team2Squad);
  team2SquadRef.current = team2Squad;

  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Network drop / retry state (only enabled after verifying ball did NOT land)
  const [retryPayload, setRetryPayload] = useState<AttemptedBallPayload | null>(null);
  const [offlineCheckPayload, setOfflineCheckPayload] = useState<{
    payload: AttemptedBallPayload;
    prevCount: number;
    inningsId: string;
  } | null>(null);

  // Sheet dismiss flag (to let user close NEXT_BATSMAN/NEXT_BOWLER so they can tap Undo)
  const [sheetDismissed, setSheetDismissed] = useState(false);

  // Toss form state
  const [tossWinner, setTossWinner] = useState("");
  const [tossDecision, setTossDecision] = useState<TossDecision>("BAT");

  // Openers picker draft
  const [openerStriker, setOpenerStriker] = useState("");
  const [openerNonStriker, setOpenerNonStriker] = useState("");
  const [openerBowler, setOpenerBowler] = useState("");
  const [openerSearch, setOpenerSearch] = useState("");

  // Extras sheet state
  const [extraSheetType, setExtraSheetType] = useState<AllowedExtraType | null>(null);
  const [extraRunsChoice, setExtraRunsChoice] = useState<number>(0);

  // Wicket sheet state
  const [wicketSheetOpen, setWicketSheetOpen] = useState(false);
  const [wktExtra, setWktExtra] = useState<AllowedExtraType | null>(null);
  const [wktType, setWktType] = useState<AllowedDismissalType>("CAUGHT");
  const [wktDismissedId, setWktDismissedId] = useState("");
  const [wktFielderId, setWktFielderId] = useState("");
  const [wktCrossed, setWktCrossed] = useState(false);
  const [wktRuns, setWktRuns] = useState<number>(0);

  // Next batsman & strike choice & next bowler drafts
  const [batsmanSearch, setBatsmanSearch] = useState("");
  const [strikeChoiceSelected, setStrikeChoiceSelected] = useState<string | null>(null);
  const [pendingStrikeMeta, setPendingStrikeMeta] = useState<PendingStrikeContext | null>(null);

  // Menu & manual override modals
  const [menuOpen, setMenuOpen] = useState(false);
  const [manualModal, setManualModal] = useState<null | "BATTERS" | "BOWLER">(null);
  const [manualStriker, setManualStriker] = useState("");
  const [manualNonStriker, setManualNonStriker] = useState("");
  const [manualBowler, setManualBowler] = useState("");

  // End match modal
  const [endMatchModalOpen, setEndMatchModalOpen] = useState(false);
  const [potmId, setPotmId] = useState("");

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Storage key helpers
  const swapStorageKey = (innId: string) => `pitchside_swap_${innId}`;
  const wicketStorageKey = (innId: string) => `pitchside_wkt_sel_${innId}`;
  const bowlerStorageKey = (innId: string) => `pitchside_over_bowler_${innId}`;
  const crossedStorageKey = (innId: string) => `pitchside_crossed_${innId}`;
  const openersStorageKey = (innId: string) => `pitchside_openers_${innId}`;
  const consoleStateKey = `pitchside_console_${matchId ?? ""}`;

  const saveConsoleSessionAndRedirect = useCallback(() => {
    if (matchId) {
      const currentCrease = creaseRef.current;
      sessionStorage.setItem(
        consoleStateKey,
        JSON.stringify({
          strikerId: currentCrease.strikerId,
          nonStrikerId: currentCrease.nonStrikerId,
          bowlerId: currentCrease.bowlerId,
          pendingPrompt: currentCrease.pendingPrompt,
          savedAt: Date.now(),
        })
      );
    }
    logout();
    const redirect = encodeURIComponent(`/matches/${matchId}/score`);
    navigate(`/login?redirect=${redirect}`, { replace: true });
  }, [matchId, consoleStateKey, logout, navigate]);

  const handleAuthError = useCallback(
    (err: unknown): boolean => {
      if (axios.isAxiosError(err)) {
        if (err.response?.status === 401) {
          saveConsoleSessionAndRedirect();
          return true;
        }
        if (err.response?.status === 403) {
          setForbidden(true);
          setError("You are not allowed to score this match.");
          return true;
        }
      }
      return false;
    },
    [saveConsoleSessionAndRedirect]
  );

  // Helper to apply server state cleanly and rebuild crease
  const applyInningsAndRebuild = useCallback(
    (
      inningsObj: InningStat,
      rawBalls: Ball[],
      allInnings: InningStat[],
      scorecardData?: ScorecardResponse,
      allMembersForMap?: TeamMember[]
    ) => {
      const sorted = sortBalls(rawBalls);
      setActiveInnings(inningsObj);
      setBalls(sorted);

      if (scorecardData && allMembersForMap) {
        setStatsMap(buildStatsMapFromScorecard(scorecardData, allMembersForMap));
      }

      const inn1 = allInnings.find((i) => i.innings_number === 1);
      const chaseDone =
        inningsObj.innings_number === 2 && inn1 ? inningsObj.total_runs > inn1.total_runs : false;
      const isClosed = inningsObj.status === "COMPLETED" || chaseDone;

      const swapOverride = readJsonStorage<LocalSwapOverride>(localStorage, swapStorageKey(inningsObj.innings_id));
      const wktSel = readJsonStorage<PostWicketSelection>(localStorage, wicketStorageKey(inningsObj.innings_id));
      const bowlerSel = readJsonStorage<PostOverBowlerSelection>(localStorage, bowlerStorageKey(inningsObj.innings_id));
      const crossedMap =
        readJsonStorage<Record<string, boolean>>(localStorage, crossedStorageKey(inningsObj.innings_id)) ?? {};

      const rebuilt = rebuildCreaseState({
        innings: inningsObj,
        sortedBalls: sorted,
        inningsClosed: isClosed,
        localSwapOverride: swapOverride,
        postWicketSelection: wktSel,
        postOverBowler: bowlerSel,
        crossedByBallId: crossedMap,
      });

      if (sorted.length === 0 && !isClosed) {
        const savedOpeners = readJsonStorage<{ strikerId: string; nonStrikerId: string; bowlerId: string }>(
          sessionStorage,
          openersStorageKey(inningsObj.innings_id)
        );
        if (savedOpeners?.strikerId && savedOpeners?.nonStrikerId && savedOpeners?.bowlerId) {
          rebuilt.strikerId = savedOpeners.strikerId;
          rebuilt.nonStrikerId = savedOpeners.nonStrikerId;
          rebuilt.bowlerId = savedOpeners.bowlerId;
          rebuilt.pendingPrompt = null;
        }
      } else if (sorted.length > 0) {
        sessionStorage.removeItem(openersStorageKey(inningsObj.innings_id));
      }

      setCrease(rebuilt);
      setSheetDismissed(false);

      // Prepare preselected strike choice if rebuilding into STRIKE_CHOICE
      if (rebuilt.pendingPrompt === "STRIKE_CHOICE" && sorted.length > 0 && rebuilt.pendingNewBatsmanId && rebuilt.survivingBatsmanId) {
        const lastBall = sorted[sorted.length - 1];
        const dType = (lastBall.dismissal_type ?? "BOWLED") as AllowedDismissalType;
        const pre = computePreselectedStrikerId({
          dismissalType: dType,
          newBatsmanId: rebuilt.pendingNewBatsmanId,
          survivingBatsmanId: rebuilt.survivingBatsmanId,
          crossed: rebuilt.lastBallCrossed,
          overEnded: rebuilt.lastBallOverEnded,
        });
        setStrikeChoiceSelected(pre);
        setPendingStrikeMeta({
          ballId: lastBall.ball_id,
          dismissalType: dType,
          crossed: rebuilt.lastBallCrossed,
          overEnded: rebuilt.lastBallOverEnded,
        });
      }
    },
    []
  );

  // Full initial load / full server sync
  const loadConsole = useCallback(async () => {
    if (!matchId) return;
    setError(null);
    try {
      const [mRes, innRes, scRes] = await Promise.all([
        api.get<{ match: Match }>(`/matches/${matchId}`),
        api.get<{ innings: InningStat[] }>(`/matches/${matchId}/innings`),
        api.get<ScorecardResponse>(`/matches/${matchId}/scorecard`),
      ]);

      const m = mRes.data.match;
      const inns = [...innRes.data.innings].sort((a, b) => a.innings_number - b.innings_number);
      setMatch(m);
      setInningsList(inns);
      setTossWinner((prev) => prev || m.team1_id);

      // Load both team squads in parallel (also needed for SCHEDULED check & POTM)
      const [t1MemRes, t2MemRes] = await Promise.all([
        api.get<{ members: TeamMember[] }>(`/teams/${m.team1_id}/members`),
        api.get<{ members: TeamMember[] }>(`/teams/${m.team2_id}/members`),
      ]);
      const t1Mems = t1MemRes.data.members;
      const t2Mems = t2MemRes.data.members;
      setTeam1Squad(t1Mems);
      setTeam2Squad(t2Mems);

      const allMembers = [...t1Mems, ...t2Mems];

      // Determine host / captain / admin authorization cleanly
      let allowed = Boolean(isAdmin);
      if (!allowed) {
        if (m.match_type === "PRACTICE" && m.host_user_id) {
          allowed = m.host_user_id === user?.user_id;
        } else if (playerProfile) {
          allowed =
            t1Mems.some((x) => x.player_id === playerProfile.player_id && x.role_team === "CAPTAIN") ||
            t2Mems.some((x) => x.player_id === playerProfile.player_id && x.role_team === "CAPTAIN");
        }
      }
      setForbidden(!allowed);

      const currentInn = inns.find((i) => i.status === "IN_PROGRESS") ?? inns[inns.length - 1] ?? null;
      if (currentInn) {
        const batSquad = currentInn.batting_team_id === m.team1_id ? t1Mems : t2Mems;
        const bowlSquad = currentInn.bowling_team_id === m.team1_id ? t1Mems : t2Mems;
        setBattingSquad(batSquad);
        setBowlingSquad(bowlSquad);

        const detailRes = await api.get<{ innings: InningStat }>(
          `/matches/${matchId}/innings/${currentInn.innings_id}`
        );
        const innDetail = detailRes.data.innings;
        applyInningsAndRebuild(innDetail, innDetail.balls ?? [], inns, scRes.data, allMembers);

        // Initialize opener dropdowns cleanly when 0 balls
        if ((innDetail.balls ?? []).length === 0) {
          setOpenerStriker((prev) => prev || batSquad[0]?.player_id || "");
          setOpenerNonStriker((prev) => prev || batSquad[1]?.player_id || "");
          setOpenerBowler((prev) => prev || bowlSquad[0]?.player_id || "");
        }
      } else {
        setActiveInnings(null);
        setBalls([]);
        setStatsMap(buildStatsMapFromScorecard(scRes.data, allMembers));
      }
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(getApiError(err, "Failed to load scoring console."));
      }
    } finally {
      setLoading(false);
    }
  }, [matchId, user?.user_id, isAdmin, playerProfile, applyInningsAndRebuild, handleAuthError]);

  useEffect(() => {
    void loadConsole();
  }, [loadConsole]);

  // Refetch current innings balls + scorecard (used on socket events, reconnects, and undo)
  const refetchInningsAndScorecard = useCallback(
    async (targetInningsId?: string) => {
      if (!matchId) return null;
      const innId = targetInningsId ?? activeInningsRef.current?.innings_id;
      if (!innId) {
        await loadConsole();
        return null;
      }

      const [innListRes, detailRes, scRes] = await Promise.all([
        api.get<{ innings: InningStat[] }>(`/matches/${matchId}/innings`),
        api.get<{ innings: InningStat }>(`/matches/${matchId}/innings/${innId}`),
        api.get<ScorecardResponse>(`/matches/${matchId}/scorecard`),
      ]);
      const sortedInns = [...innListRes.data.innings].sort((a, b) => a.innings_number - b.innings_number);
      setInningsList(sortedInns);

      const allMembers = [...team1SquadRef.current, ...team2SquadRef.current];
      applyInningsAndRebuild(detailRes.data.innings, detailRes.data.innings.balls ?? [], sortedInns, scRes.data, allMembers);
      return detailRes.data.innings;
    },
    [matchId, loadConsole, applyInningsAndRebuild]
  );

  // Socket integration: join_match on mount + reconnect, overwrite totals, refetch on ball_undone / reconnect
  useEffect(() => {
    if (!matchId) return;
    const socket = getSocket();

    const handleJoin = () => {
      socket.emit("join_match", matchId);
    };

    const handleConnect = () => {
      handleJoin();
      if (activeInningsRef.current?.innings_id) {
        void refetchInningsAndScorecard(activeInningsRef.current.innings_id);
      }
    };

    const handleBallScored = (payload: BallScoredPayload) => {
      // Overwrite totals strictly (never increment) so REST + socket echo is idempotent
      setActiveInnings((prev) =>
        prev && prev.innings_id === payload.innings_id
          ? {
              ...prev,
              total_runs: payload.total_runs,
              total_wickets: payload.total_wickets,
              total_balls: oversStringToBalls(payload.overs),
              status: payload.inningsClosed ? "COMPLETED" : prev.status,
            }
          : prev
      );
      setInningsList((prev) =>
        prev.map((inn) =>
          inn.innings_id === payload.innings_id
            ? {
                ...inn,
                total_runs: payload.total_runs,
                total_wickets: payload.total_wickets,
                total_balls: oversStringToBalls(payload.overs),
                status: payload.inningsClosed ? "COMPLETED" : inn.status,
              }
            : inn
        )
      );
    };

    const handleBallUndone = (payload: BallUndonePayload) => {
      setActiveInnings((prev) =>
        prev && prev.innings_id === payload.innings_id
          ? {
              ...prev,
              total_runs: payload.total_runs,
              total_wickets: payload.total_wickets,
              total_balls: oversStringToBalls(payload.overs),
              status: payload.innings_status,
            }
          : prev
      );
      if (!inFlightRef.current) {
        void refetchInningsAndScorecard(payload.innings_id);
      }
    };

    const handleMatchDeleted = (payload: { match_id?: string }) => {
      if (!payload?.match_id || payload.match_id === matchId) {
        setMatch(null);
        setError("This match was deleted by an admin.");
      }
    };

    handleJoin();
    socket.on("connect", handleConnect);
    socket.on("ball_scored", handleBallScored);
    socket.on("ball_undone", handleBallUndone);
    socket.on("match_deleted", handleMatchDeleted);

    return () => {
      socket.off("connect", handleConnect);
      socket.off("ball_scored", handleBallScored);
      socket.off("ball_undone", handleBallUndone);
      socket.off("match_deleted", handleMatchDeleted);
      socket.emit("leave_match", matchId);
    };
  }, [matchId, refetchInningsAndScorecard]);

  // Derived values
  const playerNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const m of [...team1Squad, ...team2Squad]) {
      if (m.player_profile) {
        map[m.player_id] = m.player_profile.player_name;
      }
    }
    return map;
  }, [team1Squad, team2Squad]);

  const sortedBalls = useMemo(() => sortBalls(balls), [balls]);
  const lastBall = sortedBalls.length > 0 ? sortedBalls[sortedBalls.length - 1] : null;
  const firstInnings = useMemo(() => inningsList.find((i) => i.innings_number === 1) ?? null, [inningsList]);
  const secondInnings = useMemo(() => inningsList.find((i) => i.innings_number === 2) ?? null, [inningsList]);

  const targetScore = useMemo(() => {
    if (activeInnings?.innings_number === 2 && firstInnings) {
      return firstInnings.total_runs + 1;
    }
    return null;
  }, [activeInnings?.innings_number, firstInnings]);

  const targetReached = useMemo(() => {
    if (activeInnings?.innings_number === 2 && firstInnings) {
      return activeInnings.total_runs > firstInnings.total_runs;
    }
    return false;
  }, [activeInnings, firstInnings]);

  const inningsClosed = useMemo(() => {
    if (!activeInnings) return false;
    return activeInnings.status === "COMPLETED" || targetReached;
  }, [activeInnings, targetReached]);

  const dismissedIds = useMemo(() => getDismissedPlayerIds(sortedBalls), [sortedBalls]);

  const eligibleNextBatters = useMemo(() => {
    return battingSquad.filter((m) => {
      if (dismissedIds.has(m.player_id)) return false;
      if (m.player_id === crease.survivingBatsmanId) return false;
      if (m.player_id === crease.strikerId || m.player_id === crease.nonStrikerId) return false;
      return true;
    });
  }, [battingSquad, dismissedIds, crease.survivingBatsmanId, crease.strikerId, crease.nonStrikerId]);

  const { overNo: currentOverDisplayNo, balls: currentOverBalls } = useMemo(
    () => getBallsForCurrentOver(sortedBalls),
    [sortedBalls]
  );

  // Helper: update absolute player stats from scoreBall response
  const mergeAbsoluteStatsFromResponse = useCallback(
    (resData: {
      strikerStat?: { player_id: string; runs: number; balls_faced: number; fours: number; sixes: number } | null;
      bowlerStat?: { player_id: string; balls_bowled: number; runs_conceded: number; wickets: number } | null;
      fielderStat?: { player_id: string; catches: number; stumpings: number; run_outs: number } | null;
    }) => {
      setStatsMap((prev) => {
        const next = { ...prev };
        if (resData.strikerStat) {
          const s = resData.strikerStat;
          next[s.player_id] = {
            ...(next[s.player_id] ?? {
              player_id: s.player_id,
              player_name: playerNameMap[s.player_id] ?? "Batter",
              balls_bowled: 0,
              runs_conceded: 0,
              wickets: 0,
              catches: 0,
              stumpings: 0,
              run_outs: 0,
            }),
            runs: s.runs,
            balls_faced: s.balls_faced,
            fours: s.fours,
            sixes: s.sixes,
          };
        }
        if (resData.bowlerStat) {
          const b = resData.bowlerStat;
          next[b.player_id] = {
            ...(next[b.player_id] ?? {
              player_id: b.player_id,
              player_name: playerNameMap[b.player_id] ?? "Bowler",
              runs: 0,
              balls_faced: 0,
              fours: 0,
              sixes: 0,
              catches: 0,
              stumpings: 0,
              run_outs: 0,
            }),
            balls_bowled: b.balls_bowled,
            runs_conceded: b.runs_conceded,
            wickets: b.wickets,
          };
        }
        if (resData.fielderStat) {
          const f = resData.fielderStat;
          next[f.player_id] = {
            ...(next[f.player_id] ?? {
              player_id: f.player_id,
              player_name: playerNameMap[f.player_id] ?? "Fielder",
              runs: 0,
              balls_faced: 0,
              fours: 0,
              sixes: 0,
              balls_bowled: 0,
              runs_conceded: 0,
              wickets: 0,
            }),
            catches: f.catches,
            stumpings: f.stumpings,
            run_outs: f.run_outs,
          };
        }
        return next;
      });
    },
    [playerNameMap]
  );

  // =========================================================
  // CORE ACTION: SUBMIT BALL (with in-flight lock & network recovery)
  // =========================================================
  const executeBallSubmit = async (payload: AttemptedBallPayload, options?: { crossedOnCatch?: boolean }) => {
    if (!matchId || !activeInnings) return;
    if (inFlightRef.current) return;

    inFlightRef.current = true;
    setInFlight(true);
    setInFlightLabel("Recording...");
    setError(null);
    setRetryPayload(null);
    setOfflineCheckPayload(null);

    const prevBallCount = sortedBalls.length;

    try {
      const res = await api.post<{
        ball: Ball;
        innings: InningStat;
        inningsClosed: boolean;
        targetReached?: boolean;
        strikerStat?: any;
        bowlerStat?: any;
        fielderStat?: any;
      }>(`/matches/${matchId}/balls`, payload, { timeout: 12000 });

      const newBall = res.data.ball;
      const updatedInnings = res.data.innings;

      // Clean old per-ball local overrides because a new ball landed
      localStorage.removeItem(swapStorageKey(activeInnings.innings_id));
      localStorage.removeItem(wicketStorageKey(activeInnings.innings_id));
      localStorage.removeItem(bowlerStorageKey(activeInnings.innings_id));
      sessionStorage.removeItem(openersStorageKey(activeInnings.innings_id));

      if (payload.is_wicket && payload.dismissal_type === "CAUGHT" && options?.crossedOnCatch) {
        const crossedMap =
          readJsonStorage<Record<string, boolean>>(localStorage, crossedStorageKey(activeInnings.innings_id)) ?? {};
        crossedMap[newBall.ball_id] = true;
        localStorage.setItem(crossedStorageKey(activeInnings.innings_id), JSON.stringify(crossedMap));
      }

      setExtraSheetType(null);
      setWicketSheetOpen(false);
      mergeAbsoluteStatsFromResponse(res.data);

      const nextBalls = sortBalls([...sortedBalls, newBall]);
      const chaseNowDone =
        updatedInnings.innings_number === 2 && firstInnings
          ? updatedInnings.total_runs > firstInnings.total_runs
          : false;
      const effectiveClosed = res.data.inningsClosed || updatedInnings.status === "COMPLETED" || chaseNowDone;

      const finalInnings: InningStat = {
        ...updatedInnings,
        status: effectiveClosed ? "COMPLETED" : updatedInnings.status,
      };

      const updatedInnsList = inningsList.map((i) => (i.innings_id === finalInnings.innings_id ? finalInnings : i));
      setInningsList(updatedInnsList);

      const crossedMap =
        readJsonStorage<Record<string, boolean>>(localStorage, crossedStorageKey(activeInnings.innings_id)) ?? {};

      // Rebuild crease state deterministically from balls + computeTransition
      applyInningsAndRebuild(finalInnings, nextBalls, updatedInnsList);

      // Preserve strike meta if wicket & not closed
      if (newBall.is_wicket && !effectiveClosed) {
        const totalLegal = nextBalls.filter((b) => b.is_legal_delivery).length;
        const { overEnded } = computeTransition({
          runsRun: payload.runs,
          isLegal: newBall.is_legal_delivery,
          totalLegalBallsAfter: totalLegal,
          inningsClosed: effectiveClosed,
        });
        setPendingStrikeMeta({
          ballId: newBall.ball_id,
          dismissalType: (payload.dismissal_type ?? "BOWLED") as AllowedDismissalType,
          crossed: crossedMap[newBall.ball_id] ?? false,
          overEnded,
        });
      }

      if (chaseNowDone) {
        showToast("Target reached! Match ready to finalize.");
      } else if (effectiveClosed) {
        showToast("Innings completed.");
      }
    } catch (err) {
      if (handleAuthError(err)) return;

      // Distinguish validation/business 4xx from network/timeout failures
      if (axios.isAxiosError(err) && err.response) {
        setError(getApiError(err, "Failed to record ball."));
        return;
      }

      // Network error or timeout: NEVER blindly retry! Refetch innings balls and compare count.
      setInFlightLabel("Syncing...");
      try {
        const verifyRes = await api.get<{ innings: InningStat }>(
          `/matches/${matchId}/innings/${activeInnings.innings_id}`,
          { timeout: 10000 }
        );
        const refetchedBalls = sortBalls(verifyRes.data.innings.balls ?? []);
        if (refetchedBalls.length > prevBallCount) {
          // Ball landed on server! Rebuild state cleanly and do NOT offer Retry.
          await refetchInningsAndScorecard(activeInnings.innings_id);
          setExtraSheetType(null);
          setWicketSheetOpen(false);
          showToast("Connection dropped, but the ball landed safely.");
        } else {
          // Ball did NOT land -> safe to offer Retry
          setRetryPayload(payload);
          setError("Network timeout — confirmed ball did NOT reach the server.");
        }
      } catch {
        // Still offline: offer Sync Check only (never blind retry)
        setOfflineCheckPayload({
          payload,
          prevCount: prevBallCount,
          inningsId: activeInnings.innings_id,
        });
        setError("Network unavailable. Sync with server before retrying.");
      }
    } finally {
      inFlightRef.current = false;
      setInFlight(false);
      setInFlightLabel("");
    }
  };

  const handleSyncOfflineCheck = async () => {
    if (!matchId || !offlineCheckPayload || inFlightRef.current) return;
    inFlightRef.current = true;
    setInFlight(true);
    setInFlightLabel("Checking server...");
    setError(null);
    try {
      const verifyRes = await api.get<{ innings: InningStat }>(
        `/matches/${matchId}/innings/${offlineCheckPayload.inningsId}`,
        { timeout: 10000 }
      );
      const refetchedBalls = sortBalls(verifyRes.data.innings.balls ?? []);
      if (refetchedBalls.length > offlineCheckPayload.prevCount) {
        setOfflineCheckPayload(null);
        await refetchInningsAndScorecard(offlineCheckPayload.inningsId);
        showToast("Synced: the ball had already landed on the server.");
      } else {
        setRetryPayload(offlineCheckPayload.payload);
        setOfflineCheckPayload(null);
        setError("Confirmed ball did not land. You can safely Retry now.");
      }
    } catch {
      setError("Still offline. Please check your connection and try Sync again.");
    } finally {
      inFlightRef.current = false;
      setInFlight(false);
      setInFlightLabel("");
    }
  };

  // =========================================================
  // UNDO LAST BALL (debounced, refetch innings + scorecard, rebuild crease)
  // =========================================================
  const handleUndo = async () => {
    if (!matchId || !activeInnings) return;
    if (inFlightRef.current) return;
    // Never allow undo while NEXT_BATSMAN / STRIKE_CHOICE / NEXT_BOWLER sheet is open without closing first
    if (!sheetDismissed && (crease.pendingPrompt === "NEXT_BATSMAN" || crease.pendingPrompt === "NEXT_BOWLER" || crease.pendingPrompt === "STRIKE_CHOICE")) {
      return;
    }

    const now = Date.now();
    if (now - lastUndoAtRef.current < 500) return;
    lastUndoAtRef.current = now;

    inFlightRef.current = true;
    setInFlight(true);
    setInFlightLabel("Undoing...");
    setError(null);
    setRetryPayload(null);
    setOfflineCheckPayload(null);

    try {
      const res = await api.delete<{ undoneBall: Ball; reopened: boolean }>(
        `/matches/${matchId}/balls/last`,
        {
          params: { innings_id: activeInnings.innings_id },
          timeout: 12000,
        }
      );

      const undoneBall = res.data.undoneBall;
      // Clear local overrides attached to the undone ball
      localStorage.removeItem(swapStorageKey(activeInnings.innings_id));
      localStorage.removeItem(wicketStorageKey(activeInnings.innings_id));
      localStorage.removeItem(bowlerStorageKey(activeInnings.innings_id));
      const crossedMap =
        readJsonStorage<Record<string, boolean>>(localStorage, crossedStorageKey(activeInnings.innings_id)) ?? {};
      if (undoneBall?.ball_id && crossedMap[undoneBall.ball_id]) {
        delete crossedMap[undoneBall.ball_id];
        localStorage.setItem(crossedStorageKey(activeInnings.innings_id), JSON.stringify(crossedMap));
      }

      sessionStorage.removeItem(openersStorageKey(activeInnings.innings_id));
      // Refetch full innings + scorecard and rebuild crease from server
      await refetchInningsAndScorecard(activeInnings.innings_id);
      if (undoneBall) {
        showToast(formatUndoneBallSummary(undoneBall, playerNameMap));
      } else {
        showToast("Last ball undone.");
      }
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(getApiError(err, "Failed to undo last ball."));
      }
    } finally {
      inFlightRef.current = false;
      setInFlight(false);
      setInFlightLabel("");
    }
  };

  // =========================================================
  // LIFECYCLE HANDLERS: TOSS / INNINGS / END MATCH
  // =========================================================
  const handleStartMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchId || inFlightRef.current) return;
    if (team1Squad.length < 2 || team2Squad.length < 2) {
      setError("Both teams must have at least 2 active players before starting.");
      return;
    }

    inFlightRef.current = true;
    setInFlight(true);
    setInFlightLabel("Starting match...");
    setError(null);
    try {
      await api.post(`/matches/${matchId}/start`, {
        toss_winner: tossWinner,
        toss_decision: tossDecision,
      });
      await loadConsole();
      showToast("Match started! Ready to begin 1st innings.");
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(getApiError(err, "Could not start match."));
      }
    } finally {
      inFlightRef.current = false;
      setInFlight(false);
      setInFlightLabel("");
    }
  };

  const handleStartNextInnings = async () => {
    if (!matchId || inFlightRef.current) return;
    inFlightRef.current = true;
    setInFlight(true);
    setInFlightLabel("Starting innings...");
    setError(null);
    try {
      await api.post(`/matches/${matchId}/innings`);
      setOpenerStriker("");
      setOpenerNonStriker("");
      setOpenerBowler("");
      await loadConsole();
      showToast("Innings started! Select openers.");
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(getApiError(err, "Could not start innings."));
      }
    } finally {
      inFlightRef.current = false;
      setInFlight(false);
      setInFlightLabel("");
    }
  };

  const handleEndMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchId || inFlightRef.current) return;
    inFlightRef.current = true;
    setInFlight(true);
    setInFlightLabel("Ending match...");
    setError(null);
    try {
      await api.post(`/matches/${matchId}/end`, {
        potm_player_id: potmId || undefined,
      });
      setEndMatchModalOpen(false);
      await loadConsole();
      showToast("Match completed and stats saved!");
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(getApiError(err, "Failed to end match."));
      }
    } finally {
      inFlightRef.current = false;
      setInFlight(false);
      setInFlightLabel("");
    }
  };

  const handleDeleteMatch = async () => {
    if (!matchId || !match || inFlightRef.current) return;
    const label = `${match.team1?.team_name ?? "Team 1"} vs ${match.team2?.team_name ?? "Team 2"}`;
    const msg =
      match.status === "LIVE"
        ? `Delete LIVE match "${label}" and all recorded deliveries?`
        : match.status === "COMPLETED"
        ? `Delete COMPLETED match "${label}"? Career stats from this match will also be reverted.`
        : `Delete match "${label}" (${match.status}) permanently?`;
    if (!window.confirm(msg)) return;

    setMenuOpen(false);
    inFlightRef.current = true;
    setInFlight(true);
    setInFlightLabel("Deleting match...");
    setError(null);
    try {
      await api.delete(`/matches/${matchId}`);
      navigate("/", { replace: true });
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(getApiError(err, "Failed to delete match."));
      }
    } finally {
      inFlightRef.current = false;
      setInFlight(false);
      setInFlightLabel("");
    }
  };
  // =========================================================
  const confirmOpeners = () => {
    if (!openerStriker || !openerNonStriker || !openerBowler) {
      setError("Select striker, non-striker, and opening bowler.");
      return;
    }
    if (openerStriker === openerNonStriker) {
      setError("Striker and non-striker must be different players.");
      return;
    }
    setError(null);
    if (activeInnings) {
      sessionStorage.setItem(
        openersStorageKey(activeInnings.innings_id),
        JSON.stringify({
          strikerId: openerStriker,
          nonStrikerId: openerNonStriker,
          bowlerId: openerBowler,
        })
      );
    }
    setCrease((prev) => ({
      ...prev,
      strikerId: openerStriker,
      nonStrikerId: openerNonStriker,
      bowlerId: openerBowler,
      pendingPrompt: null,
    }));
    setSheetDismissed(false);
  };

  const selectNextBatsman = (newBatId: string) => {
    if (!activeInnings || !lastBall) return;
    const survivingId =
      crease.survivingBatsmanId ??
      (lastBall.dismissed_player_id === lastBall.striker_id ? lastBall.non_striker_id : lastBall.striker_id);

    const dType = (pendingStrikeMeta?.dismissalType ?? lastBall.dismissal_type ?? "BOWLED") as AllowedDismissalType;
    const crossed = pendingStrikeMeta?.ballId === lastBall.ball_id ? pendingStrikeMeta.crossed : crease.lastBallCrossed;
    const overEnded =
      pendingStrikeMeta?.ballId === lastBall.ball_id ? pendingStrikeMeta.overEnded : crease.lastBallOverEnded;

    const sel: PostWicketSelection = {
      ballId: lastBall.ball_id,
      newBatsmanId: newBatId,
      survivingBatsmanId: survivingId,
      crossed,
      strikeChosen: false,
      strikerId: survivingId,
      nonStrikerId: newBatId,
    };
    localStorage.setItem(wicketStorageKey(activeInnings.innings_id), JSON.stringify(sel));

    const preselected = computePreselectedStrikerId({
      dismissalType: dType,
      newBatsmanId: newBatId,
      survivingBatsmanId: survivingId,
      crossed,
      overEnded,
    });
    setStrikeChoiceSelected(preselected);
    setBatsmanSearch("");
    setCrease((prev) => ({
      ...prev,
      pendingNewBatsmanId: newBatId,
      survivingBatsmanId: survivingId,
      pendingPrompt: "STRIKE_CHOICE",
    }));
  };

  const confirmStrikeChoice = () => {
    if (!activeInnings || !lastBall || !strikeChoiceSelected || !crease.pendingNewBatsmanId || !crease.survivingBatsmanId) {
      return;
    }
    const otherId =
      strikeChoiceSelected === crease.pendingNewBatsmanId
        ? crease.survivingBatsmanId
        : crease.pendingNewBatsmanId;

    const sel: PostWicketSelection = {
      ballId: lastBall.ball_id,
      newBatsmanId: crease.pendingNewBatsmanId,
      survivingBatsmanId: crease.survivingBatsmanId,
      crossed: crease.lastBallCrossed,
      strikeChosen: true,
      strikerId: strikeChoiceSelected,
      nonStrikerId: otherId,
    };
    localStorage.setItem(wicketStorageKey(activeInnings.innings_id), JSON.stringify(sel));

    setCrease((prev) => ({
      ...prev,
      strikerId: strikeChoiceSelected,
      nonStrikerId: otherId,
      pendingPrompt: prev.lastBallOverEnded ? "NEXT_BOWLER" : null,
    }));
    setSheetDismissed(false);
  };

  const selectNextBowler = (newBowlerId: string) => {
    if (!activeInnings || !lastBall) return;
    if (newBowlerId === crease.previousOverBowlerId) return;
    const sel: PostOverBowlerSelection = { ballId: lastBall.ball_id, bowlerId: newBowlerId };
    localStorage.setItem(bowlerStorageKey(activeInnings.innings_id), JSON.stringify(sel));
    setCrease((prev) => ({
      ...prev,
      bowlerId: newBowlerId,
      pendingPrompt: null,
    }));
    setSheetDismissed(false);
  };

  // Manual swap strike (keyed to lastBall.ball_id)
  const handleManualSwapStrike = () => {
    setMenuOpen(false);
    if (!crease.strikerId || !crease.nonStrikerId) return;
    if (activeInnings && lastBall) {
      const current = readJsonStorage<LocalSwapOverride>(localStorage, swapStorageKey(activeInnings.innings_id));
      const nextSwapped = current && current.ballId === lastBall.ball_id ? !current.swapped : true;
      localStorage.setItem(
        swapStorageKey(activeInnings.innings_id),
        JSON.stringify({ ballId: lastBall.ball_id, swapped: nextSwapped })
      );
    }
    setCrease((prev) => ({
      ...prev,
      strikerId: prev.nonStrikerId,
      nonStrikerId: prev.strikerId,
    }));
    showToast("Strike swapped for next ball.");
  };

  // Open Wicket Sheet with smart defaults
  const openWicketSheet = () => {
    const defaultExtra: AllowedExtraType | null = null;
    const allowed = getAllowedDismissals(defaultExtra, crease.isFreeHit);
    const defaultType: AllowedDismissalType = allowed.includes("CAUGHT") ? "CAUGHT" : allowed[0];
    const keeper = bowlingSquad.find((m) => m.player_profile?.player_role === "WICKET_KEEPER");

    setWktExtra(defaultExtra);
    setWktType(defaultType);
    setWktDismissedId(crease.strikerId);
    setWktFielderId(
      defaultType === "STUMPED"
        ? keeper?.player_id ?? bowlingSquad[0]?.player_id ?? ""
        : bowlingSquad[0]?.player_id ?? ""
    );
    setWktCrossed(false);
    setWktRuns(0);
    setWicketSheetOpen(true);
  };

  // Update wicket rules when extra changes inside Wicket sheet
  const handleWktExtraChange = (nextExtra: AllowedExtraType | null) => {
    setWktExtra(nextExtra);
    const allowed = getAllowedDismissals(nextExtra, crease.isFreeHit);
    if (!allowed.includes(wktType)) {
      const fallback = allowed[0];
      setWktType(fallback);
      if (fallback !== "RUN_OUT") {
        setWktDismissedId(crease.strikerId);
      }
    }
    setWktRuns(nextExtra === "BYE" || nextExtra === "LEGBYE" ? 1 : 0);
  };

  const handleWktTypeChange = (nextType: AllowedDismissalType) => {
    setWktType(nextType);
    if (nextType !== "RUN_OUT") {
      setWktDismissedId(crease.strikerId);
    }
    if (nextType === "STUMPED") {
      const keeper = bowlingSquad.find((m) => m.player_profile?.player_role === "WICKET_KEEPER");
      setWktFielderId(keeper?.player_id ?? bowlingSquad[0]?.player_id ?? "");
    } else if (nextType === "CAUGHT" || nextType === "RUN_OUT") {
      setWktFielderId((prev) => prev || bowlingSquad[0]?.player_id || "");
    }
    if (nextType !== "CAUGHT") {
      setWktCrossed(false);
    }
  };

  // =========================================================
  // RENDER STATES
  // =========================================================
  if (loading) return <GroundLoader message="Loading scoring console..." />;

  if (forbidden) {
    return (
      <div className="max-w-md mx-auto px-4 py-12">
        <div className="ground-card rounded-3xl p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-red-50 border border-red-200 flex items-center justify-center mx-auto text-[#D92D34]">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-black text-[#11311E]">You are not allowed to score this match.</h1>
          <Link
            to={`/matches/${matchId}`}
            className="tactile-btn leather-ball inline-block px-5 py-3 rounded-xl text-xs font-extrabold text-white"
          >
            View Match Center
          </Link>
        </div>
      </div>
    );
  }

  if (!match) {
    return (
      <div className="max-w-md mx-auto px-4 py-12">
        <div className="ground-card rounded-3xl p-6 text-center space-y-3">
          <p className="text-sm font-bold text-red-700">{error ?? "Match not found."}</p>
          <Link to="/" className="text-xs font-bold text-[#0284C7] underline">
            Back to Match Hub
          </Link>
        </div>
      </div>
    );
  }

  // COMPLETED READ-ONLY VIEW
  if (match.status === "COMPLETED") {
    return (
      <div className="max-w-lg mx-auto px-3 py-6 space-y-4">
        <div className="ground-card rounded-3xl p-6 text-center space-y-4">
          <Trophy className="w-10 h-10 text-[#C27D16] mx-auto" />
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-100 text-[#1B6B32]">
              Match Completed • Read Only
            </span>
            <h1 className="text-xl font-black text-[#11311E] mt-2">
              {match.team1?.team_name} vs {match.team2?.team_name}
            </h1>
            <p className="text-sm font-extrabold text-[#1B6B32] mt-1">{formatMatchResultText(match)}</p>
          </div>
          <div className="space-y-2 text-left">
            {inningsList.map((inn) => (
              <div key={inn.innings_id} className="pitch-strip rounded-xl p-3 flex justify-between items-center text-xs font-bold tabular">
                <span>
                  {inn.innings_number === 1 ? "1st Innings" : "2nd Innings"} •{" "}
                  {inn.batting_team?.team_name ?? "Team"}
                </span>
                <span>
                  {inn.total_runs}/{inn.total_wickets} ({Math.floor(inn.total_balls / 6)}.{inn.total_balls % 6} ov)
                </span>
              </div>
            ))}
          </div>
          <Link
            to={`/matches/${match.match_id}`}
            className="tactile-btn leather-ball block w-full py-3.5 rounded-2xl text-xs font-extrabold uppercase tracking-wider text-white"
          >
            View Full Scorecard
          </Link>
          {isAdmin && (
            <button
              type="button"
              disabled={inFlight}
              onClick={() => void handleDeleteMatch()}
              className="tactile-btn w-full py-3 rounded-2xl bg-red-50 border border-red-300 text-xs font-extrabold uppercase tracking-wider text-red-700 inline-flex items-center justify-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" />
              {inFlight ? inFlightLabel : "Delete Match (Admin)"}
            </button>
          )}
        </div>
      </div>
    );
  }

  // SCHEDULED: TOSS SCREEN (with <2 active members guard)
  if (match.status === "SCHEDULED") {
    const tooFewPlayers = team1Squad.length < 2 || team2Squad.length < 2;
    return (
      <div className="max-w-lg mx-auto px-3 py-6 space-y-4">
        <div className="ground-card rounded-3xl p-5 space-y-4">
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200">
              {match.match_format} • {match.overs} Overs
            </span>
            <h1 className="text-xl font-black text-[#11311E] mt-2">Toss &amp; Start Match</h1>
            <p className="text-xs text-[#4B6B58]">
              {match.team1?.team_name} ({team1Squad.length} players) vs {match.team2?.team_name} ({team2Squad.length}{" "}
              players)
            </p>
          </div>

          {tooFewPlayers && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs font-bold text-amber-900">
              Both teams need at least 2 active players before starting ({match.team1?.team_name}: {team1Squad.length},{" "}
              {match.team2?.team_name}: {team2Squad.length}).
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">{error}</div>
          )}

          <form onSubmit={handleStartMatch} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-[#1B6B32] mb-1.5">Toss Won By</label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: match.team1_id, name: match.team1?.team_name ?? "Team 1" },
                  { id: match.team2_id, name: match.team2?.team_name ?? "Team 2" },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTossWinner(t.id)}
                    className={`tactile-btn min-h-[56px] px-3 rounded-2xl text-xs font-extrabold border ${
                      tossWinner === t.id
                        ? "bg-[#2EA44F] text-white border-emerald-700"
                        : "bg-white text-[#11311E] border-emerald-200"
                    }`}
                  >
                    {t.name}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#1B6B32] mb-1.5">Decision</label>
              <div className="grid grid-cols-2 gap-2">
                {(["BAT", "BOWL"] as TossDecision[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setTossDecision(d)}
                    className={`tactile-btn min-h-[56px] rounded-2xl text-xs font-extrabold border ${
                      tossDecision === d
                        ? "bg-[#0284C7] text-white border-sky-700"
                        : "bg-white text-[#11311E] border-emerald-200"
                    }`}
                  >
                    Elect to {d}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={inFlight || tooFewPlayers}
              className="tactile-btn leather-ball w-full min-h-[56px] rounded-2xl text-sm font-black uppercase tracking-wider text-white"
            >
              {inFlight ? inFlightLabel : "Start Match"}
            </button>
          </form>
          {isAdmin && (
            <button
              type="button"
              disabled={inFlight}
              onClick={() => void handleDeleteMatch()}
              className="tactile-btn w-full py-3 rounded-2xl bg-red-50 border border-red-300 text-xs font-extrabold text-red-700 inline-flex items-center justify-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" />
              {inFlight ? inFlightLabel : "Delete Match (Admin)"}
            </button>
          )}
        </div>
      </div>
    );
  }

  // LIVE WITH NO INNINGS YET
  if (match.status === "LIVE" && !activeInnings) {
    return (
      <div className="max-w-lg mx-auto px-3 py-6 space-y-4">
        <div className="ground-card rounded-3xl p-6 text-center space-y-4">
          <LiveBeacon label="MATCH LIVE" />
          <h1 className="text-xl font-black text-[#11311E]">
            {match.team1?.team_name} vs {match.team2?.team_name}
          </h1>
          <p className="text-xs text-[#4B6B58]">
            Toss won by {match.toss_winner === match.team1_id ? match.team1?.team_name : match.team2?.team_name} (elected
            to {match.toss_decision})
          </p>
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">{error}</div>
          )}
          <button
            type="button"
            disabled={inFlight}
            onClick={handleStartNextInnings}
            className="tactile-btn leather-ball w-full min-h-[56px] rounded-2xl text-sm font-black uppercase tracking-wider text-white inline-flex items-center justify-center gap-2"
          >
            <Play className="w-4 h-4" />
            {inFlight ? inFlightLabel : "Start 1st Innings"}
          </button>
          {isAdmin && (
            <button
              type="button"
              disabled={inFlight}
              onClick={() => void handleDeleteMatch()}
              className="tactile-btn w-full py-3 rounded-2xl bg-red-50 border border-red-300 text-xs font-extrabold text-red-700 inline-flex items-center justify-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" />
              {inFlight ? inFlightLabel : "Delete Live Match (Admin)"}
            </button>
          )}
        </div>
      </div>
    );
  }

  // INNINGS BREAK / TARGET REACHED / INNINGS 2 CLOSED
  const showInningsBreak =
    activeInnings && activeInnings.innings_number === 1 && inningsClosed && !secondInnings;
  const showTargetReached = activeInnings && activeInnings.innings_number === 2 && targetReached;
  const showInnings2Ended =
    activeInnings && activeInnings.innings_number === 2 && inningsClosed && !targetReached;

  if (activeInnings && (showInningsBreak || showTargetReached || showInnings2Ended)) {
    return (
      <div className="max-w-lg mx-auto px-3 py-5 space-y-4">
        <div className="ground-card rounded-3xl p-5 space-y-4 text-center">
          <span
            className={`inline-block text-[11px] font-black uppercase tracking-wider px-3 py-1 rounded-full border ${
              showTargetReached
                ? "bg-emerald-100 text-[#1B6B32] border-emerald-300"
                : "bg-sky-100 text-sky-900 border-sky-300"
            }`}
          >
            {showTargetReached
              ? "Target Reached!"
              : showInningsBreak
              ? "Innings Break"
              : "2nd Innings Closed"}
          </span>

          <h1 className="text-xl font-black text-[#11311E]">
            {activeInnings.batting_team?.team_name ?? "Batting Team"}:{" "}
            <span className="tabular text-[#1B6B32]">
              {activeInnings.total_runs}/{activeInnings.total_wickets}
            </span>{" "}
            <span className="text-sm font-bold text-[#4B6B58] tabular">
              ({Math.floor(activeInnings.total_balls / 6)}.{activeInnings.total_balls % 6} ov)
            </span>
          </h1>

          {showTargetReached && firstInnings && (
            <p className="text-xs font-bold text-[#1B6B32]">
              Chased {firstInnings.total_runs + 1} to win! Ready to finalize the match.
            </p>
          )}

          {showInningsBreak && (
            <p className="text-xs font-semibold text-[#4B6B58]">
              Target for chasing side: <strong className="text-[#11311E] tabular">{activeInnings.total_runs + 1}</strong>
            </p>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">{error}</div>
          )}
          {toast && (
            <div className="p-3 rounded-xl bg-emerald-100 border border-emerald-300 text-xs font-bold text-[#1B6B32]">{toast}</div>
          )}

          <div className="space-y-2.5 pt-2">
            {showInningsBreak && (
              <button
                type="button"
                disabled={inFlight}
                onClick={handleStartNextInnings}
                className="tactile-btn w-full min-h-[56px] rounded-2xl bg-[#2EA44F] text-white text-sm font-black uppercase tracking-wider inline-flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4" />
                {inFlight ? inFlightLabel : "Start Second Innings"}
              </button>
            )}

            {(showTargetReached || showInnings2Ended) && (
              <button
                type="button"
                disabled={inFlight}
                onClick={() => setEndMatchModalOpen(true)}
                className="tactile-btn leather-ball w-full min-h-[56px] rounded-2xl text-sm font-black uppercase tracking-wider text-white inline-flex items-center justify-center gap-2"
              >
                <Trophy className="w-4 h-4" />
                End Match
              </button>
            )}

            <button
              type="button"
              disabled={inFlight || sortedBalls.length === 0}
              onClick={handleUndo}
              className="tactile-btn w-full min-h-[56px] rounded-2xl bg-sky-50 border border-sky-200 text-xs font-extrabold text-sky-900 inline-flex items-center justify-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              {inFlight ? inFlightLabel : "Undo Last Ball (Reopen Innings)"}
            </button>

            {isAdmin && (
              <button
                type="button"
                disabled={inFlight}
                onClick={() => void handleDeleteMatch()}
                className="tactile-btn w-full py-3 rounded-2xl bg-red-50 border border-red-300 text-xs font-extrabold text-red-700 inline-flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                {inFlight ? inFlightLabel : "Delete Match (Admin)"}
              </button>
            )}
          </div>
        </div>

        {/* End match POTM modal */}
        {endMatchModalOpen && (
          <EndMatchSheet
            allPlayers={[...team1Squad, ...team2Squad]}
            potmId={potmId}
            setPotmId={setPotmId}
            inFlight={inFlight}
            onClose={() => setEndMatchModalOpen(false)}
            onSubmit={handleEndMatch}
          />
        )}
      </div>
    );
  }

  // =========================================================
  // ACTIVE INNINGS SCORING CONSOLE (Mobile-first 360px layout)
  // =========================================================
  const legalBalls = activeInnings?.total_balls ?? 0;
  const currentRuns = activeInnings?.total_runs ?? 0;
  const currentWickets = activeInnings?.total_wickets ?? 0;
  const oversStr = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
  const crr = legalBalls > 0 ? (currentRuns / (legalBalls / 6)).toFixed(2) : "0.00";

  const ballsRemaining = Math.max(0, match.overs * 6 - legalBalls);
  const runsNeeded = targetScore !== null ? Math.max(0, targetScore - currentRuns) : null;
  const rrr =
    runsNeeded !== null && ballsRemaining > 0 ? (runsNeeded / (ballsRemaining / 6)).toFixed(2) : "0.00";

  const strikerStat = statsMap[crease.strikerId];
  const nonStrikerStat = statsMap[crease.nonStrikerId];
  const bowlerStat = statsMap[crease.bowlerId];

  const promptOpen = !sheetDismissed && crease.pendingPrompt !== null;
  const scoringBlocked =
    inFlight ||
    !crease.strikerId ||
    !crease.nonStrikerId ||
    !crease.bowlerId ||
    crease.pendingPrompt !== null ||
    !!retryPayload ||
    !!offlineCheckPayload;

  const undoBlocked =
    inFlight ||
    sortedBalls.length === 0 ||
    (!sheetDismissed &&
      (crease.pendingPrompt === "NEXT_BATSMAN" ||
        crease.pendingPrompt === "NEXT_BOWLER" ||
        crease.pendingPrompt === "STRIKE_CHOICE"));

  // Plain-English summaries for confirm buttons
  const extraConfirmSummary = extraSheetType
    ? `${extraSheetType} + ${extraRunsChoice} ${extraRunsChoice === 1 ? "run" : "runs"}${
        extraSheetType === "WIDE" || extraSheetType === "NOBALL" ? ` (${1 + extraRunsChoice} total)` : ""
      }, bowler ${playerNameMap[crease.bowlerId] ?? "Bowler"}`
    : "";

  const wicketConfirmSummary = (() => {
    const outName = playerNameMap[wktType === "RUN_OUT" ? wktDismissedId : crease.strikerId] ?? "Batter";
    const bowlerName = playerNameMap[crease.bowlerId] ?? "Bowler";
    const fielderName = playerNameMap[wktFielderId] ?? "Fielder";
    if (wktType === "RUN_OUT") {
      return `RUN OUT: ${outName} (${wktRuns} ${wktRuns === 1 ? "run" : "runs"}), fielder ${fielderName}`;
    }
    if (wktType === "CAUGHT") {
      return `CAUGHT: ${outName} c ${fielderName} b ${bowlerName}${wktCrossed ? " (crossed)" : ""}`;
    }
    if (wktType === "STUMPED") {
      return `STUMPED: ${outName} st ${fielderName} b ${bowlerName}`;
    }
    return `${wktType}: ${outName} b ${bowlerName}`;
  })();

  const allowedWicketTypes = getAllowedDismissals(wktExtra, crease.isFreeHit);
  const needsFielder = wktType === "CAUGHT" || wktType === "STUMPED" || wktType === "RUN_OUT";
  const canConfirmWicket =
    Boolean(wktType) &&
    Boolean(wktType === "RUN_OUT" ? wktDismissedId : crease.strikerId) &&
    (!needsFielder || Boolean(wktFielderId));

  const filteredOpenersBat = battingSquad.filter((m) =>
    (m.player_profile?.player_name ?? "").toLowerCase().includes(openerSearch.toLowerCase())
  );
  const filteredNextBatters = eligibleNextBatters.filter((m) =>
    (m.player_profile?.player_name ?? "").toLowerCase().includes(batsmanSearch.toLowerCase())
  );

  return (
    <div className="max-w-lg mx-auto px-2.5 sm:px-4 pt-3 pb-5 flex flex-col gap-3 min-h-[calc(100vh-4.2rem)]">
      {/* ========================================================= */}
      {/* TOP: SCOREBOARD + TARGET + FREE HIT */}
      {/* ========================================================= */}
      <div className="ground-card rounded-2xl p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#1B6B32] truncate">
              Inn {activeInnings?.innings_number} • {activeInnings?.batting_team?.team_name}
            </div>
            <div className="text-[11px] text-[#4B6B58] truncate">
              vs {activeInnings?.bowling_team?.team_name}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {crease.isFreeHit && (
              <span className="px-2.5 py-1 rounded-full bg-amber-400 text-[#1A1307] text-[10px] font-black uppercase tracking-wider border border-amber-600 shadow-sm">
                FREE HIT
              </span>
            )}
            {inFlight && (
              <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-900 text-[10px] font-bold">
                {inFlightLabel || "Syncing"}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-baseline justify-between gap-2 tabular">
          <div className="flex items-baseline gap-2">
            <span className="text-3xl sm:text-4xl font-black text-[#11311E] tracking-tight min-w-[4.2rem]">
              {currentRuns}/{currentWickets}
            </span>
            <span className="text-sm font-extrabold text-[#1B6B32]">
              {oversStr} <span className="text-xs font-semibold text-[#4B6B58]">/ {match.overs}</span>
            </span>
          </div>
          <div className="text-right text-xs font-bold text-[#4B6B58]">
            CRR <span className="text-[#11311E] font-black">{crr}</span>
          </div>
        </div>

        {targetScore !== null && runsNeeded !== null && (
          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-emerald-100 text-[11px] font-bold tabular">
            <span className="text-[#0284C7]">Target {targetScore}</span>
            <span className="text-[#D92D34] font-extrabold">
              Need {runsNeeded} off {ballsRemaining} balls
            </span>
            <span className="text-[#4B6B58]">
              RRR <strong className="text-[#11311E]">{rrr}</strong>
            </span>
          </div>
        )}
      </div>

      {/* ========================================================= */}
      {/* MIDDLE: CREASE CARD + THIS OVER CHIPS */}
      {/* ========================================================= */}
      <div className="pitch-strip rounded-2xl p-3 space-y-2 tabular">
        <div className="grid grid-cols-2 gap-2">
          <div className="bg-white/65 rounded-xl px-2.5 py-2 min-w-0">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-black truncate">
                {crease.strikerId ? `${playerNameMap[crease.strikerId] ?? "Batter"} *` : "Select Striker"}
              </span>
              <span className="text-xs font-black shrink-0">
                {strikerStat ? `${strikerStat.runs}(${strikerStat.balls_faced})` : "0(0)"}
              </span>
            </div>
            <div className="text-[10px] font-semibold opacity-75">
              4s: {strikerStat?.fours ?? 0} • 6s: {strikerStat?.sixes ?? 0}
            </div>
          </div>

          <div className="bg-white/45 rounded-xl px-2.5 py-2 min-w-0">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-bold truncate">
                {crease.nonStrikerId ? playerNameMap[crease.nonStrikerId] ?? "Batter" : "Select Non-Striker"}
              </span>
              <span className="text-xs font-bold shrink-0">
                {nonStrikerStat ? `${nonStrikerStat.runs}(${nonStrikerStat.balls_faced})` : "0(0)"}
              </span>
            </div>
            <div className="text-[10px] font-semibold opacity-75">
              4s: {nonStrikerStat?.fours ?? 0} • 6s: {nonStrikerStat?.sixes ?? 0}
            </div>
          </div>
        </div>

        <div className="bg-white/70 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs">
          <span className="font-extrabold truncate">
            Bowler: {crease.bowlerId ? playerNameMap[crease.bowlerId] ?? "Bowler" : "Select Bowler"}
          </span>
          <span className="font-black shrink-0">
            {bowlerStat
              ? `${Math.floor(bowlerStat.balls_bowled / 6)}.${bowlerStat.balls_bowled % 6} - ${
                  bowlerStat.runs_conceded
                } - ${bowlerStat.wickets}`
              : "0.0 - 0 - 0"}
          </span>
        </div>
      </div>

      {/* THIS OVER CHIPS */}
      <div className="ground-card rounded-2xl px-3 py-2.5 space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-bold text-[#4B6B58]">
          <span>
            Over {currentOverDisplayNo + 1}
            {crease.lastBallOverEnded ? " (Complete)" : ""}
          </span>
          <span className="tabular">
            Extras: {activeInnings?.total_extras ?? 0}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5 min-h-[2rem] items-center">
          {currentOverBalls.length === 0 ? (
            <span className="text-[11px] text-[#4B6B58]">No balls in this over yet</span>
          ) : (
            currentOverBalls.map((b) => {
              const { label, kind } = formatBallChipLabel(b);
              const cls =
                kind === "wicket"
                  ? "leather-ball text-white border-red-700"
                  : kind === "six"
                  ? "bg-[#0284C7] text-white border-sky-700"
                  : kind === "four"
                  ? "bg-[#2EA44F] text-white border-emerald-700"
                  : kind === "extra"
                  ? "bg-[#EAD5B0] text-[#4A2E14] border-[#B78B50]"
                  : kind === "dot"
                  ? "bg-emerald-50 text-[#4B6B58] border-emerald-200"
                  : "bg-white text-[#11311E] border-emerald-300";
              return (
                <span
                  key={b.ball_id}
                  className={`min-w-[2rem] h-8 px-2 rounded-full border inline-flex items-center justify-center text-xs font-black tabular ${cls}`}
                >
                  {label}
                </span>
              );
            })
          )}
        </div>
      </div>

      {/* ALERTS: Toast / Error / Pending Prompt Resume / Network Retry */}
      {toast && (
        <div className="px-3 py-2 rounded-xl bg-emerald-100 border border-emerald-300 text-xs font-extrabold text-[#1B6B32] transition-opacity">
          {toast}
        </div>
      )}

      {error && (
        <div className="px-3 py-2.5 rounded-xl bg-red-50 border border-red-300 text-xs font-bold text-red-800 space-y-2">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#D92D34]" />
            <span>{error}</span>
          </div>
          {retryPayload && (
            <div className="flex gap-2">
              <button
                type="button"
                disabled={inFlight}
                onClick={() => void executeBallSubmit(retryPayload)}
                className="tactile-btn flex-1 py-2 rounded-lg bg-[#2EA44F] text-white text-xs font-extrabold"
              >
                Retry Last Ball
              </button>
              <button
                type="button"
                onClick={() => {
                  setRetryPayload(null);
                  setError(null);
                }}
                className="px-3 py-2 rounded-lg bg-white border border-red-200 text-xs font-bold text-red-700"
              >
                Discard
              </button>
            </div>
          )}
          {offlineCheckPayload && (
            <button
              type="button"
              disabled={inFlight}
              onClick={handleSyncOfflineCheck}
              className="tactile-btn w-full py-2 rounded-lg bg-[#0284C7] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Sync with Server
            </button>
          )}
        </div>
      )}

      {/* Banner if user dismissed a required prompt sheet (so they can Undo or Resume) */}
      {sheetDismissed && crease.pendingPrompt !== null && (
        <div className="px-3 py-2.5 rounded-xl bg-sky-50 border border-sky-300 flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-sky-900">
            {crease.pendingPrompt === "NEXT_BATSMAN"
              ? "Select incoming batter (or tap Undo)"
              : crease.pendingPrompt === "STRIKE_CHOICE"
              ? "Choose who is on strike (or tap Undo)"
              : crease.pendingPrompt === "NEXT_BOWLER"
              ? "Select next over's bowler (or tap Undo)"
              : "Select openers"}
          </span>
          <button
            type="button"
            onClick={() => setSheetDismissed(false)}
            className="px-3 py-1.5 rounded-lg bg-[#0284C7] text-white text-xs font-extrabold shrink-0"
          >
            Select
          </button>
        </div>
      )}

      {/* ========================================================= */}
      {/* BOTTOM THUMB ZONE: RUN PAD, EXTRAS, UNDO, WICKET, MENU */}
      {/* ========================================================= */}
      <div className="mt-auto ground-card rounded-3xl p-3 space-y-2.5 sticky bottom-2 z-20">
        {/* Run Pad 0-6 (including 5) */}
        <div className="grid grid-cols-4 gap-2">
          {[0, 1, 2, 3].map((r) => (
            <button
              key={r}
              type="button"
              disabled={scoringBlocked}
              onClick={() =>
                void executeBallSubmit({
                  innings_id: activeInnings!.innings_id,
                  striker_id: crease.strikerId,
                  non_striker_id: crease.nonStrikerId,
                  bowler_id: crease.bowlerId,
                  runs: r,
                  is_wicket: false,
                })
              }
              className="tactile-btn min-h-[56px] rounded-2xl bg-emerald-50 border border-emerald-200 text-lg font-black text-[#11311E] tabular"
            >
              {r}
            </button>
          ))}
          <button
            type="button"
            disabled={scoringBlocked}
            onClick={() =>
              void executeBallSubmit({
                innings_id: activeInnings!.innings_id,
                striker_id: crease.strikerId,
                non_striker_id: crease.nonStrikerId,
                bowler_id: crease.bowlerId,
                runs: 4,
                is_wicket: false,
              })
            }
            className="tactile-btn min-h-[56px] rounded-2xl bg-[#2EA44F] border border-emerald-700 text-lg font-black text-white tabular"
          >
            4
          </button>
          <button
            type="button"
            disabled={scoringBlocked}
            onClick={() =>
              void executeBallSubmit({
                innings_id: activeInnings!.innings_id,
                striker_id: crease.strikerId,
                non_striker_id: crease.nonStrikerId,
                bowler_id: crease.bowlerId,
                runs: 5,
                is_wicket: false,
              })
            }
            className="tactile-btn min-h-[56px] rounded-2xl bg-emerald-50 border border-emerald-200 text-lg font-black text-[#11311E] tabular"
          >
            5
          </button>
          <button
            type="button"
            disabled={scoringBlocked}
            onClick={() =>
              void executeBallSubmit({
                innings_id: activeInnings!.innings_id,
                striker_id: crease.strikerId,
                non_striker_id: crease.nonStrikerId,
                bowler_id: crease.bowlerId,
                runs: 6,
                is_wicket: false,
              })
            }
            className="tactile-btn col-span-2 min-h-[56px] rounded-2xl bg-[#0284C7] border border-sky-700 text-lg font-black text-white tabular"
          >
            6
          </button>
        </div>

        {/* Extras Row: WD, NB, B, LB */}
        <div className="grid grid-cols-4 gap-2">
          {(["WIDE", "NOBALL", "BYE", "LEGBYE"] as AllowedExtraType[]).map((ex) => (
            <button
              key={ex}
              type="button"
              disabled={scoringBlocked}
              onClick={() => {
                setExtraSheetType(ex);
                setExtraRunsChoice(ex === "BYE" || ex === "LEGBYE" ? 1 : 0);
              }}
              className="tactile-btn pitch-strip min-h-[56px] rounded-2xl text-xs font-black"
            >
              {ex === "WIDE" ? "WD" : ex === "NOBALL" ? "NB" : ex === "BYE" ? "B" : "LB"}
            </button>
          ))}
        </div>

        {/* Bottom Controls: Undo | Wicket | Menu */}
        <div className="grid grid-cols-12 gap-2">
          <button
            type="button"
            disabled={undoBlocked}
            onClick={handleUndo}
            className="tactile-btn col-span-4 min-h-[56px] rounded-2xl bg-sky-50 border border-sky-200 text-xs font-extrabold text-sky-900 inline-flex items-center justify-center gap-1"
          >
            <RotateCcw className="w-4 h-4" />
            Undo
          </button>

          <button
            type="button"
            disabled={scoringBlocked}
            onClick={openWicketSheet}
            className="tactile-btn leather-ball col-span-6 min-h-[56px] rounded-2xl text-sm font-black uppercase tracking-wider text-white"
          >
            Wicket
          </button>

          <button
            type="button"
            disabled={inFlight}
            onClick={() => setMenuOpen(true)}
            aria-label="Console Menu"
            className="tactile-btn col-span-2 min-h-[56px] rounded-2xl bg-white border border-emerald-200 text-[#11311E] inline-flex items-center justify-center"
          >
            <MoreVertical className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* ========================================================= */}
      {/* SHEET 1: OPENERS PROMPT */}
      {/* ========================================================= */}
      {promptOpen && crease.pendingPrompt === "OPENERS" && (
        <BottomSheet title="Select Openers & Opening Bowler">
          <div className="space-y-3">
            {battingSquad.length > 8 && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-emerald-200">
                <Search className="w-4 h-4 text-[#4B6B58]" />
                <input
                  type="text"
                  value={openerSearch}
                  onChange={(e) => setOpenerSearch(e.target.value)}
                  placeholder="Filter batting players..."
                  className="w-full text-xs text-[#11311E] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-[#1B6B32] mb-1">Striker *</label>
              <select
                value={openerStriker}
                onChange={(e) => setOpenerStriker(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl bg-white border border-emerald-200 text-sm font-semibold text-[#11311E]"
              >
                <option value="">-- Select Striker --</option>
                {filteredOpenersBat.map((m) => (
                  <option key={m.player_id} value={m.player_id}>
                    {m.player_profile?.player_name ?? m.player_id}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#1B6B32] mb-1">Non-Striker</label>
              <select
                value={openerNonStriker}
                onChange={(e) => setOpenerNonStriker(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl bg-white border border-emerald-200 text-sm font-semibold text-[#11311E]"
              >
                <option value="">-- Select Non-Striker --</option>
                {filteredOpenersBat.map((m) => (
                  <option key={m.player_id} value={m.player_id} disabled={m.player_id === openerStriker}>
                    {m.player_profile?.player_name ?? m.player_id}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#1B6B32] mb-1">Opening Bowler</label>
              <select
                value={openerBowler}
                onChange={(e) => setOpenerBowler(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl bg-white border border-emerald-200 text-sm font-semibold text-[#11311E]"
              >
                <option value="">-- Select Opening Bowler --</option>
                {bowlingSquad.map((m) => (
                  <option key={m.player_id} value={m.player_id}>
                    {m.player_profile?.player_name ?? m.player_id}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={confirmOpeners}
              disabled={!openerStriker || !openerNonStriker || !openerBowler || openerStriker === openerNonStriker}
              className="tactile-btn leather-ball w-full min-h-[56px] rounded-2xl text-sm font-black text-white"
            >
              Start Play
            </button>
          </div>
        </BottomSheet>
      )}

      {/* ========================================================= */}
      {/* SHEET 2: NEXT BATSMAN */}
      {/* ========================================================= */}
      {promptOpen && crease.pendingPrompt === "NEXT_BATSMAN" && (
        <BottomSheet title="Select Incoming Batsman" onClose={() => setSheetDismissed(true)}>
          <div className="space-y-3">
            {eligibleNextBatters.length > 8 && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-emerald-200">
                <Search className="w-4 h-4 text-[#4B6B58]" />
                <input
                  type="text"
                  value={batsmanSearch}
                  onChange={(e) => setBatsmanSearch(e.target.value)}
                  placeholder="Search batter by name..."
                  className="w-full text-xs text-[#11311E] focus:outline-none"
                />
              </div>
            )}

            <div className="space-y-2 max-h-64 overflow-y-auto">
              {filteredNextBatters.length === 0 ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-900 text-center space-y-2">
                  <p>No eligible batters remaining.</p>
                  <button
                    type="button"
                    onClick={() => setEndMatchModalOpen(true)}
                    className="px-4 py-2 rounded-lg bg-[#D92D34] text-white text-xs font-bold"
                  >
                    End Match
                  </button>
                </div>
              ) : (
                filteredNextBatters.map((m) => (
                  <button
                    key={m.player_id}
                    type="button"
                    onClick={() => selectNextBatsman(m.player_id)}
                    className="tactile-btn w-full min-h-[56px] px-4 rounded-2xl bg-white border border-emerald-200 hover:border-[#2EA44F] text-left text-sm font-extrabold text-[#11311E] flex items-center justify-between"
                  >
                    <span>{m.player_profile?.player_name ?? m.player_id}</span>
                    <UserCheck className="w-4 h-4 text-[#2EA44F]" />
                  </button>
                ))
              )}
            </div>
          </div>
        </BottomSheet>
      )}

      {/* ========================================================= */}
      {/* SHEET 3: STRIKE CHOICE */}
      {/* ========================================================= */}
      {promptOpen && crease.pendingPrompt === "STRIKE_CHOICE" && crease.pendingNewBatsmanId && crease.survivingBatsmanId && (
        <BottomSheet title="Who is on strike for the next ball?" onClose={() => setSheetDismissed(true)}>
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-2.5">
              {[
                { id: crease.pendingNewBatsmanId, tag: "Incoming Batter" },
                { id: crease.survivingBatsmanId, tag: "Not-Out Batter" },
              ].map((opt) => {
                const selected = strikeChoiceSelected === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStrikeChoiceSelected(opt.id)}
                    className={`tactile-btn min-h-[56px] px-4 rounded-2xl border flex items-center justify-between text-left ${
                      selected
                        ? "bg-[#2EA44F] border-emerald-700 text-white"
                        : "bg-white border-emerald-200 text-[#11311E]"
                    }`}
                  >
                    <div>
                      <div className="text-sm font-black">{playerNameMap[opt.id] ?? "Batter"}</div>
                      <div className={`text-[11px] font-semibold ${selected ? "text-emerald-100" : "text-[#4B6B58]"}`}>
                        {opt.tag}
                      </div>
                    </div>
                    {selected && <Check className="w-5 h-5" />}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={!strikeChoiceSelected}
              onClick={confirmStrikeChoice}
              className="tactile-btn leather-ball w-full min-h-[56px] rounded-2xl text-sm font-black text-white"
            >
              Confirm Strike
            </button>
          </div>
        </BottomSheet>
      )}

      {/* ========================================================= */}
      {/* SHEET 4: NEXT BOWLER */}
      {/* ========================================================= */}
      {promptOpen && crease.pendingPrompt === "NEXT_BOWLER" && (
        <BottomSheet title={`Select Bowler for Over ${currentOverDisplayNo + 2}`} onClose={() => setSheetDismissed(true)}>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {bowlingSquad.map((m) => {
              const justBowled = m.player_id === crease.previousOverBowlerId;
              const fig = statsMap[m.player_id];
              const oversText = fig ? `${Math.floor(fig.balls_bowled / 6)}.${fig.balls_bowled % 6}` : "0.0";
              const figText = fig ? `${oversText} - ${fig.runs_conceded} - ${fig.wickets}` : "0.0 - 0 - 0";

              return (
                <button
                  key={m.player_id}
                  type="button"
                  disabled={justBowled}
                  onClick={() => selectNextBowler(m.player_id)}
                  className={`tactile-btn w-full min-h-[56px] px-4 rounded-2xl border flex items-center justify-between text-left ${
                    justBowled
                      ? "bg-slate-100 border-slate-200 text-slate-400"
                      : "bg-white border-emerald-200 hover:border-[#2EA44F] text-[#11311E]"
                  }`}
                >
                  <div>
                    <div className="text-sm font-extrabold">{m.player_profile?.player_name ?? m.player_id}</div>
                    {justBowled && <div className="text-[11px] font-bold text-[#D92D34]">Just bowled</div>}
                  </div>
                  <span className="text-xs font-black tabular">{figText}</span>
                </button>
              );
            })}
          </div>
        </BottomSheet>
      )}

      {/* ========================================================= */}
      {/* SHEET 5: EXTRAS RUN PICKER */}
      {/* ========================================================= */}
      {extraSheetType && (
        <BottomSheet
          title={
            extraSheetType === "WIDE"
              ? "Wide Delivery"
              : extraSheetType === "NOBALL"
              ? "No Ball Delivery"
              : extraSheetType === "BYE"
              ? "Byes"
              : "Leg Byes"
          }
          onClose={() => setExtraSheetType(null)}
        >
          <div className="space-y-4">
            <div className="grid grid-cols-4 gap-2">
              {(extraSheetType === "WIDE"
                ? [0, 1, 2, 3, 4]
                : extraSheetType === "NOBALL"
                ? [0, 1, 2, 3, 4, 5, 6]
                : [1, 2, 3, 4]
              ).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setExtraRunsChoice(n)}
                  className={`tactile-btn min-h-[56px] rounded-2xl text-sm font-black border tabular ${
                    extraRunsChoice === n
                      ? "bg-[#2EA44F] text-white border-emerald-700"
                      : "bg-white text-[#11311E] border-emerald-200"
                  }`}
                >
                  {extraSheetType === "WIDE"
                    ? `WD + ${n}`
                    : extraSheetType === "NOBALL"
                    ? `NB + ${n}`
                    : `${extraSheetType === "BYE" ? "B" : "LB"} ${n}`}
                </button>
              ))}
            </div>

            {extraSheetType === "NOBALL" && (
              <div className="p-2.5 rounded-xl bg-amber-100 border border-amber-300 text-xs font-extrabold text-amber-900 text-center">
                Next delivery will be a FREE HIT!
              </div>
            )}

            <button
              type="button"
              disabled={inFlight}
              onClick={() =>
                void executeBallSubmit({
                  innings_id: activeInnings!.innings_id,
                  striker_id: crease.strikerId,
                  non_striker_id: crease.nonStrikerId,
                  bowler_id: crease.bowlerId,
                  runs: extraRunsChoice,
                  extra_type: extraSheetType,
                  is_wicket: false,
                })
              }
              className="tactile-btn leather-ball w-full min-h-[56px] px-4 rounded-2xl text-xs sm:text-sm font-black text-white"
            >
              Confirm: {extraConfirmSummary}
            </button>
          </div>
        </BottomSheet>
      )}

      {/* ========================================================= */}
      {/* SHEET 6: WICKET FLOW */}
      {/* ========================================================= */}
      {wicketSheetOpen && (
        <BottomSheet title="Record Wicket" onClose={() => setWicketSheetOpen(false)}>
          <div className="space-y-3">
            {crease.isFreeHit && (
              <div className="p-2.5 rounded-xl bg-amber-100 border border-amber-300 text-xs font-extrabold text-amber-900">
                Free Hit Active: Only RUN_OUT is allowed.
              </div>
            )}

            {/* Context extra selector */}
            <div>
              <label className="block text-[11px] font-bold text-[#4B6B58] mb-1">Delivery Type</label>
              <div className="grid grid-cols-5 gap-1.5">
                {([null, "WIDE", "NOBALL", "BYE", "LEGBYE"] as (AllowedExtraType | null)[]).map((ex) => (
                  <button
                    key={ex ?? "NORMAL"}
                    type="button"
                    onClick={() => handleWktExtraChange(ex)}
                    className={`py-2.5 rounded-xl text-[11px] font-extrabold border ${
                      wktExtra === ex
                        ? "bg-[#0284C7] text-white border-sky-700"
                        : "bg-white text-[#11311E] border-emerald-200"
                    }`}
                  >
                    {ex === null ? "Normal" : ex === "WIDE" ? "WD" : ex === "NOBALL" ? "NB" : ex === "BYE" ? "B" : "LB"}
                  </button>
                ))}
              </div>
            </div>

            {/* Allowed Dismissal Types */}
            <div>
              <label className="block text-[11px] font-bold text-[#4B6B58] mb-1">Dismissal Type</label>
              <div className="grid grid-cols-3 gap-1.5">
                {allowedWicketTypes.map((dt) => (
                  <button
                    key={dt}
                    type="button"
                    onClick={() => handleWktTypeChange(dt)}
                    className={`min-h-[48px] px-2 rounded-xl text-[11px] font-extrabold border ${
                      wktType === dt
                        ? "leather-ball border-red-700 text-white"
                        : "bg-white text-[#11311E] border-emerald-200"
                    }`}
                  >
                    {dt.replace("_", " ")}
                  </button>
                ))}
              </div>
            </div>

            {/* Who is out (only ask on RUN_OUT; auto-filled otherwise) */}
            {wktType === "RUN_OUT" ? (
              <div>
                <label className="block text-[11px] font-bold text-[#4B6B58] mb-1">Who is Run Out?</label>
                <div className="grid grid-cols-2 gap-2">
                  {[crease.strikerId, crease.nonStrikerId].map((pid) => (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => setWktDismissedId(pid)}
                      className={`min-h-[48px] px-3 rounded-xl text-xs font-extrabold border ${
                        wktDismissedId === pid
                          ? "bg-[#D92D34] text-white border-red-700"
                          : "bg-white text-[#11311E] border-emerald-200"
                      }`}
                    >
                      {playerNameMap[pid] ?? "Batter"}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-[#1B6B32]">
                Dismissed Batter: {playerNameMap[crease.strikerId] ?? "Striker"}
              </div>
            )}

            {/* Fielder picker */}
            {needsFielder && (
              <div>
                <label className="block text-[11px] font-bold text-[#4B6B58] mb-1">
                  {wktType === "STUMPED" ? "Wicket-Keeper" : "Fielder"}
                </label>
                <select
                  value={wktFielderId}
                  onChange={(e) => setWktFielderId(e.target.value)}
                  className="w-full min-h-[48px] px-3 rounded-xl bg-white border border-emerald-200 text-xs font-bold text-[#11311E]"
                >
                  <option value="">-- Select Fielder --</option>
                  {bowlingSquad.map((m) => (
                    <option key={m.player_id} value={m.player_id}>
                      {m.player_profile?.player_name ?? m.player_id}
                      {m.player_profile?.player_role === "WICKET_KEEPER" ? " (WK)" : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Crossed toggle for CAUGHT */}
            {wktType === "CAUGHT" && (
              <label className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-sky-50 border border-sky-200 cursor-pointer">
                <span className="text-xs font-bold text-sky-900">Batsmen crossed before the catch</span>
                <input
                  type="checkbox"
                  checked={wktCrossed}
                  onChange={(e) => setWktCrossed(e.target.checked)}
                  className="w-4 h-4 accent-[#0284C7]"
                />
              </label>
            )}

            {/* Completed runs for RUN_OUT or Extra */}
            {(wktType === "RUN_OUT" || wktExtra !== null) && (
              <div>
                <label className="block text-[11px] font-bold text-[#4B6B58] mb-1">
                  {wktExtra ? `Runs (${wktExtra})` : "Runs Completed Before Run Out"}
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {(wktExtra === "BYE" || wktExtra === "LEGBYE" ? [1, 2, 3, 4] : [0, 1, 2, 3]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setWktRuns(r)}
                      className={`min-h-[48px] rounded-xl text-xs font-black border tabular ${
                        wktRuns === r
                          ? "bg-[#2EA44F] text-white border-emerald-700"
                          : "bg-white text-[#11311E] border-emerald-200"
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={inFlight || !canConfirmWicket}
              onClick={() =>
                void executeBallSubmit(
                  {
                    innings_id: activeInnings!.innings_id,
                    striker_id: crease.strikerId,
                    non_striker_id: crease.nonStrikerId,
                    bowler_id: crease.bowlerId,
                    runs: wktType === "RUN_OUT" || wktExtra !== null ? wktRuns : 0,
                    extra_type: wktExtra ?? undefined,
                    is_wicket: true,
                    dismissal_type: wktType,
                    dismissed_player_id: wktType === "RUN_OUT" ? wktDismissedId : crease.strikerId,
                    fielder_id: needsFielder ? wktFielderId : undefined,
                  },
                  { crossedOnCatch: wktType === "CAUGHT" && wktCrossed }
                )
              }
              className="tactile-btn leather-ball w-full min-h-[56px] px-4 rounded-2xl text-xs sm:text-sm font-black text-white"
            >
              Confirm: {wicketConfirmSummary}
            </button>
          </div>
        </BottomSheet>
      )}

      {/* ========================================================= */}
      {/* SHEET 7: CONSOLE MENU & MANUAL OVERRIDES */}
      {/* ========================================================= */}
      {menuOpen && (
        <BottomSheet title="Scorer Options" onClose={() => setMenuOpen(false)}>
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleManualSwapStrike}
              className="tactile-btn w-full min-h-[56px] px-4 rounded-2xl bg-white border border-emerald-200 text-sm font-extrabold text-[#11311E] flex items-center gap-3"
            >
              <ArrowLeftRight className="w-4 h-4 text-[#0284C7]" />
              Swap strike
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setManualStriker(crease.strikerId);
                setManualNonStriker(crease.nonStrikerId);
                setManualModal("BATTERS");
              }}
              className="tactile-btn w-full min-h-[56px] px-4 rounded-2xl bg-white border border-emerald-200 text-sm font-extrabold text-[#11311E] flex items-center gap-3"
            >
              <UserCheck className="w-4 h-4 text-[#2EA44F]" />
              Change striker / non-striker
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setManualBowler(crease.bowlerId);
                setManualModal("BOWLER");
              }}
              className="tactile-btn w-full min-h-[56px] px-4 rounded-2xl bg-white border border-emerald-200 text-sm font-extrabold text-[#11311E] flex items-center gap-3"
            >
              <RefreshCw className="w-4 h-4 text-[#8D6234]" />
              Change bowler mid-over
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setEndMatchModalOpen(true);
              }}
              className="tactile-btn leather-ball w-full min-h-[56px] px-4 rounded-2xl text-sm font-black text-white flex items-center gap-3"
            >
              <Flag className="w-4 h-4" />
              End Match
            </button>

            {isAdmin && (
              <button
                type="button"
                disabled={inFlight}
                onClick={() => void handleDeleteMatch()}
                className="tactile-btn w-full min-h-[56px] px-4 rounded-2xl bg-red-50 border border-red-300 text-sm font-black text-red-700 flex items-center gap-3"
              >
                <Trash2 className="w-4 h-4" />
                Delete Live Match (Admin)
              </button>
            )}
          </div>
        </BottomSheet>
      )}

      {manualModal === "BATTERS" && (
        <BottomSheet title="Change Striker / Non-Striker" onClose={() => setManualModal(null)}>
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-[#1B6B32] mb-1">Striker</label>
              <select
                value={manualStriker}
                onChange={(e) => setManualStriker(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl bg-white border border-emerald-200 text-sm font-semibold text-[#11311E]"
              >
                {battingSquad.map((m) => (
                  <option key={m.player_id} value={m.player_id} disabled={dismissedIds.has(m.player_id)}>
                    {m.player_profile?.player_name ?? m.player_id}
                    {dismissedIds.has(m.player_id) ? " (Out)" : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#1B6B32] mb-1">Non-Striker</label>
              <select
                value={manualNonStriker}
                onChange={(e) => setManualNonStriker(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl bg-white border border-emerald-200 text-sm font-semibold text-[#11311E]"
              >
                {battingSquad.map((m) => (
                  <option key={m.player_id} value={m.player_id} disabled={dismissedIds.has(m.player_id)}>
                    {m.player_profile?.player_name ?? m.player_id}
                    {dismissedIds.has(m.player_id) ? " (Out)" : ""}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={!manualStriker || !manualNonStriker || manualStriker === manualNonStriker}
              onClick={() => {
                setCrease((prev) => ({
                  ...prev,
                  strikerId: manualStriker,
                  nonStrikerId: manualNonStriker,
                  pendingPrompt: prev.pendingPrompt === "NEXT_BATSMAN" || prev.pendingPrompt === "STRIKE_CHOICE" ? null : prev.pendingPrompt,
                }));
                setManualModal(null);
                showToast("Batters updated for next ball.");
              }}
              className="tactile-btn leather-ball w-full min-h-[56px] rounded-2xl text-sm font-black text-white"
            >
              Apply Batters
            </button>
          </div>
        </BottomSheet>
      )}

      {manualModal === "BOWLER" && (
        <BottomSheet title="Change Bowler" onClose={() => setManualModal(null)}>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {bowlingSquad.map((m) => (
              <button
                key={m.player_id}
                type="button"
                onClick={() => {
                  setCrease((prev) => ({ ...prev, bowlerId: m.player_id }));
                  setManualModal(null);
                  showToast(`Bowler changed to ${m.player_profile?.player_name ?? "Bowler"}.`);
                }}
                className={`tactile-btn w-full min-h-[56px] px-4 rounded-2xl border flex items-center justify-between text-left ${
                  manualBowler === m.player_id
                    ? "bg-[#2EA44F] text-white border-emerald-700"
                    : "bg-white text-[#11311E] border-emerald-200"
                }`}
              >
                <span className="text-sm font-extrabold">{m.player_profile?.player_name ?? m.player_id}</span>
                {statsMap[m.player_id] && (
                  <span className="text-xs font-bold tabular">
                    {Math.floor(statsMap[m.player_id].balls_bowled / 6)}.{statsMap[m.player_id].balls_bowled % 6} -{" "}
                    {statsMap[m.player_id].runs_conceded} - {statsMap[m.player_id].wickets}
                  </span>
                )}
              </button>
            ))}
          </div>
        </BottomSheet>
      )}

      {endMatchModalOpen && (
        <EndMatchSheet
          allPlayers={[...team1Squad, ...team2Squad]}
          potmId={potmId}
          setPotmId={setPotmId}
          inFlight={inFlight}
          onClose={() => setEndMatchModalOpen(false)}
          onSubmit={handleEndMatch}
        />
      )}
    </div>
  );
};

// Reusable Mobile Bottom Sheet
const BottomSheet: React.FC<{
  title: string;
  onClose?: () => void;
  children: React.ReactNode;
}> = ({ title, onClose, children }) => (
  <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0B2214]/50 backdrop-blur-sm p-0 sm:p-4">
    <div className="ground-card rounded-t-3xl sm:rounded-3xl p-4 sm:p-6 w-full max-w-lg max-h-[85vh] overflow-y-auto space-y-4">
      <div className="flex items-center justify-between border-b border-emerald-200 pb-3">
        <h3 className="text-base font-black text-[#11311E]">{title}</h3>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sheet"
            className="p-2 rounded-xl bg-emerald-50 text-[#1B6B32] hover:bg-emerald-100"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
      {children}
    </div>
  </div>
);

const EndMatchSheet: React.FC<{
  allPlayers: TeamMember[];
  potmId: string;
  setPotmId: (v: string) => void;
  inFlight: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}> = ({ allPlayers, potmId, setPotmId, inFlight, onClose, onSubmit }) => {
  const uniquePlayers = Array.from(new Map(allPlayers.map((m) => [m.player_id, m])).values());
  return (
    <BottomSheet title="End Match & Pick POTM" onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <p className="text-xs text-[#4B6B58]">
          Finalizing calculates winner/margin and aggregates career player and team stats.
        </p>
        <div>
          <label className="block text-xs font-bold text-[#1B6B32] mb-1">Player of the Match (Optional)</label>
          <select
            value={potmId}
            onChange={(e) => setPotmId(e.target.value)}
            className="w-full min-h-[48px] px-3 rounded-xl bg-white border border-emerald-200 text-sm font-semibold text-[#11311E]"
          >
            <option value="">None / Skip</option>
            {uniquePlayers.map((m) => (
              <option key={m.player_id} value={m.player_id}>
                {m.player_profile?.player_name ?? m.player_id}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          disabled={inFlight}
          className="tactile-btn leather-ball w-full min-h-[56px] rounded-2xl text-sm font-black uppercase tracking-wider text-white"
        >
          {inFlight ? "Finalizing..." : "End Match"}
        </button>
      </form>
    </BottomSheet>
  );
};

function formatMatchResultText(m: Match): string {
  if (m.result_type === "TIE") return "Match Tied";
  if (m.result_type === "NO_RESULT") return "No Result";
  const winnerName = m.winner === m.team1_id ? m.team1?.team_name : m.team2?.team_name;
  if (m.result_type === "WON_BY_RUNS") return `${winnerName ?? "Winner"} won by ${m.result_margin} runs`;
  if (m.result_type === "WON_BY_WICKETS") return `${winnerName ?? "Winner"} won by ${m.result_margin} wickets`;
  return "Completed";
}
