import type {
  Ball,
  DismissalType,
  InningStat,
  ScorecardResponse,
  TeamMember,
} from "../types/api";

export type AllowedExtraType = "WIDE" | "NOBALL" | "BYE" | "LEGBYE";
export type AllowedDismissalType = "BOWLED" | "CAUGHT" | "LBW" | "RUN_OUT" | "STUMPED" | "HIT_WICKET";

export type PendingPrompt = null | "OPENERS" | "NEXT_BATSMAN" | "STRIKE_CHOICE" | "NEXT_BOWLER";

export interface LocalSwapOverride {
  ballId: string;
  swapped: boolean;
}

export interface PostWicketSelection {
  ballId: string;
  newBatsmanId: string;
  survivingBatsmanId: string;
  crossed: boolean;
  strikeChosen: boolean;
  strikerId: string;
  nonStrikerId: string;
}

export interface PostOverBowlerSelection {
  ballId: string;
  bowlerId: string;
}

export interface CreaseState {
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  previousOverBowlerId: string | null;
  pendingPrompt: PendingPrompt;
  isFreeHit: boolean;
  lastBallOverEnded: boolean;
  survivingBatsmanId: string | null;
  pendingNewBatsmanId: string | null;
  lastBallCrossed: boolean;
}

export interface PlayerLiveStat {
  player_id: string;
  player_name: string;
  runs: number;
  balls_faced: number;
  fours: number;
  sixes: number;
  balls_bowled: number;
  runs_conceded: number;
  wickets: number;
  catches: number;
  stumpings: number;
  run_outs: number;
}

export function sortBalls(balls: Ball[]): Ball[] {
  return [...balls].sort((a, b) => {
    const tDiff = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    if (tDiff !== 0) return tDiff;
    if (a.over_no !== b.over_no) return a.over_no - b.over_no;
    return a.ball_no - b.ball_no;
  });
}

export function getRunsRunFromBall(ball: Ball): number {
  if (ball.extra_type === "WIDE") {
    return Math.max(0, ball.extra_runs - 1);
  }
  if (ball.extra_type === "BYE" || ball.extra_type === "LEGBYE") {
    return ball.extra_runs;
  }
  return ball.batsmen_runs;
}

export function computeTransition(params: {
  runsRun: number;
  isLegal: boolean;
  totalLegalBallsAfter: number;
  inningsClosed: boolean;
}): { overEnded: boolean; swap: boolean } {
  const overEnded =
    params.isLegal &&
    params.totalLegalBallsAfter > 0 &&
    params.totalLegalBallsAfter % 6 === 0 &&
    !params.inningsClosed;
  const swap = (params.runsRun % 2 === 1) !== overEnded;
  return { overEnded, swap };
}

export function getPreviousOverBowlerId(sortedBalls: Ball[], currentOverNo: number): string | null {
  if (currentOverNo <= 0) return null;
  for (let i = sortedBalls.length - 1; i >= 0; i--) {
    if (sortedBalls[i].over_no === currentOverNo - 1) {
      return sortedBalls[i].bowler_id;
    }
  }
  return null;
}

export function getDismissedPlayerIds(sortedBalls: Ball[]): Set<string> {
  const dismissed = new Set<string>();
  for (const b of sortedBalls) {
    if (b.is_wicket && b.dismissed_player_id) {
      dismissed.add(b.dismissed_player_id);
    }
  }
  return dismissed;
}

export function getAllowedDismissals(
  extraType: AllowedExtraType | null,
  isFreeHit: boolean
): AllowedDismissalType[] {
  if (isFreeHit || extraType === "NOBALL" || extraType === "BYE" || extraType === "LEGBYE") {
    return ["RUN_OUT"];
  }
  if (extraType === "WIDE") {
    return ["STUMPED", "RUN_OUT", "HIT_WICKET"];
  }
  return ["BOWLED", "CAUGHT", "LBW", "RUN_OUT", "STUMPED", "HIT_WICKET"];
}

export function computePreselectedStrikerId(params: {
  dismissalType: DismissalType | AllowedDismissalType;
  newBatsmanId: string;
  survivingBatsmanId: string;
  crossed: boolean;
  overEnded: boolean;
}): string | null {
  if (params.dismissalType === "RUN_OUT") {
    return null;
  }
  let newBatsmanOnStrike = true;
  if (params.dismissalType === "CAUGHT" && params.crossed) {
    newBatsmanOnStrike = !newBatsmanOnStrike;
  }
  if (params.overEnded) {
    newBatsmanOnStrike = !newBatsmanOnStrike;
  }
  return newBatsmanOnStrike ? params.newBatsmanId : params.survivingBatsmanId;
}

export function rebuildCreaseState(params: {
  innings: InningStat;
  sortedBalls: Ball[];
  inningsClosed: boolean;
  localSwapOverride?: LocalSwapOverride | null;
  postWicketSelection?: PostWicketSelection | null;
  postOverBowler?: PostOverBowlerSelection | null;
  crossedByBallId?: Record<string, boolean>;
}): CreaseState {
  const {
    sortedBalls,
    inningsClosed,
    localSwapOverride,
    postWicketSelection,
    postOverBowler,
    crossedByBallId,
  } = params;

  if (sortedBalls.length === 0) {
    return {
      strikerId: "",
      nonStrikerId: "",
      bowlerId: "",
      previousOverBowlerId: null,
      pendingPrompt: inningsClosed ? null : "OPENERS",
      isFreeHit: false,
      lastBallOverEnded: false,
      survivingBatsmanId: null,
      pendingNewBatsmanId: null,
      lastBallCrossed: false,
    };
  }

  const lastBall = sortedBalls[sortedBalls.length - 1];
  const totalLegalBalls = sortedBalls.filter((b) => b.is_legal_delivery).length;
  const isFreeHit = lastBall.is_noball || (lastBall.is_freehit && !lastBall.is_legal_delivery);
  const runsRun = getRunsRunFromBall(lastBall);
  const { overEnded, swap } = computeTransition({
    runsRun,
    isLegal: lastBall.is_legal_delivery,
    totalLegalBallsAfter: totalLegalBalls,
    inningsClosed,
  });

  const currentOverNo = Math.floor(totalLegalBalls / 6);
  const previousOverBowlerId = overEnded
    ? lastBall.bowler_id
    : getPreviousOverBowlerId(sortedBalls, currentOverNo);

  const lastBallCrossed = crossedByBallId?.[lastBall.ball_id] ?? false;

  if (inningsClosed) {
    return {
      strikerId: lastBall.striker_id,
      nonStrikerId: lastBall.non_striker_id,
      bowlerId: lastBall.bowler_id,
      previousOverBowlerId,
      pendingPrompt: null,
      isFreeHit,
      lastBallOverEnded: overEnded,
      survivingBatsmanId: null,
      pendingNewBatsmanId: null,
      lastBallCrossed,
    };
  }

  if (lastBall.is_wicket) {
    const survivingId =
      lastBall.dismissed_player_id === lastBall.striker_id ? lastBall.non_striker_id : lastBall.striker_id;

    const validWicketSel = postWicketSelection && postWicketSelection.ballId === lastBall.ball_id ? postWicketSelection : null;

    if (validWicketSel && validWicketSel.strikeChosen) {
      let sId = validWicketSel.strikerId;
      let nsId = validWicketSel.nonStrikerId;
      if (localSwapOverride && localSwapOverride.ballId === lastBall.ball_id && localSwapOverride.swapped) {
        [sId, nsId] = [nsId, sId];
      }

      if (overEnded) {
        if (postOverBowler && postOverBowler.ballId === lastBall.ball_id) {
          return {
            strikerId: sId,
            nonStrikerId: nsId,
            bowlerId: postOverBowler.bowlerId,
            previousOverBowlerId,
            pendingPrompt: null,
            isFreeHit,
            lastBallOverEnded: true,
            survivingBatsmanId: survivingId,
            pendingNewBatsmanId: validWicketSel.newBatsmanId,
            lastBallCrossed: validWicketSel.crossed,
          };
        }
        return {
          strikerId: sId,
          nonStrikerId: nsId,
          bowlerId: "",
          previousOverBowlerId,
          pendingPrompt: "NEXT_BOWLER",
          isFreeHit,
          lastBallOverEnded: true,
          survivingBatsmanId: survivingId,
          pendingNewBatsmanId: validWicketSel.newBatsmanId,
          lastBallCrossed: validWicketSel.crossed,
        };
      }

      return {
        strikerId: sId,
        nonStrikerId: nsId,
        bowlerId: lastBall.bowler_id,
        previousOverBowlerId,
        pendingPrompt: null,
        isFreeHit,
        lastBallOverEnded: false,
        survivingBatsmanId: survivingId,
        pendingNewBatsmanId: validWicketSel.newBatsmanId,
        lastBallCrossed: validWicketSel.crossed,
      };
    }

    if (validWicketSel && !validWicketSel.strikeChosen) {
      return {
        strikerId: survivingId,
        nonStrikerId: validWicketSel.newBatsmanId,
        bowlerId: overEnded ? "" : lastBall.bowler_id,
        previousOverBowlerId,
        pendingPrompt: "STRIKE_CHOICE",
        isFreeHit,
        lastBallOverEnded: overEnded,
        survivingBatsmanId: survivingId,
        pendingNewBatsmanId: validWicketSel.newBatsmanId,
        lastBallCrossed: validWicketSel.crossed,
      };
    }

    // Dismissed slot is empty -> raise NEXT_BATSMAN
    const dismissedWasStriker = lastBall.dismissed_player_id === lastBall.striker_id;
    return {
      strikerId: dismissedWasStriker ? "" : survivingId,
      nonStrikerId: dismissedWasStriker ? survivingId : "",
      bowlerId: overEnded ? "" : lastBall.bowler_id,
      previousOverBowlerId,
      pendingPrompt: "NEXT_BATSMAN",
      isFreeHit,
      lastBallOverEnded: overEnded,
      survivingBatsmanId: survivingId,
      pendingNewBatsmanId: null,
      lastBallCrossed,
    };
  }

  // Non-wicket ball transition
  let nextStriker = swap ? lastBall.non_striker_id : lastBall.striker_id;
  let nextNonStriker = swap ? lastBall.striker_id : lastBall.non_striker_id;

  if (localSwapOverride && localSwapOverride.ballId === lastBall.ball_id && localSwapOverride.swapped) {
    [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
  }

  if (overEnded) {
    if (postOverBowler && postOverBowler.ballId === lastBall.ball_id) {
      return {
        strikerId: nextStriker,
        nonStrikerId: nextNonStriker,
        bowlerId: postOverBowler.bowlerId,
        previousOverBowlerId,
        pendingPrompt: null,
        isFreeHit,
        lastBallOverEnded: true,
        survivingBatsmanId: null,
        pendingNewBatsmanId: null,
        lastBallCrossed: false,
      };
    }
    return {
      strikerId: nextStriker,
      nonStrikerId: nextNonStriker,
      bowlerId: "",
      previousOverBowlerId,
      pendingPrompt: "NEXT_BOWLER",
      isFreeHit,
      lastBallOverEnded: true,
      survivingBatsmanId: null,
      pendingNewBatsmanId: null,
      lastBallCrossed: false,
    };
  }

  return {
    strikerId: nextStriker,
    nonStrikerId: nextNonStriker,
    bowlerId: lastBall.bowler_id,
    previousOverBowlerId,
    pendingPrompt: null,
    isFreeHit,
    lastBallOverEnded: false,
    survivingBatsmanId: null,
    pendingNewBatsmanId: null,
    lastBallCrossed: false,
  };
}

export function oversStringToBalls(overs: string): number {
  const [oStr, bStr] = overs.split(".");
  return (parseInt(oStr || "0", 10) || 0) * 6 + (parseInt(bStr || "0", 10) || 0);
}

export function buildStatsMapFromScorecard(
  scorecard: ScorecardResponse,
  members: TeamMember[]
): Record<string, PlayerLiveStat> {
  const map: Record<string, PlayerLiveStat> = {};
  for (const m of members) {
    map[m.player_id] = {
      player_id: m.player_id,
      player_name: m.player_profile?.player_name ?? "Player",
      runs: 0,
      balls_faced: 0,
      fours: 0,
      sixes: 0,
      balls_bowled: 0,
      runs_conceded: 0,
      wickets: 0,
      catches: 0,
      stumpings: 0,
      run_outs: 0,
    };
  }
  for (const inn of scorecard.innings) {
    for (const b of inn.batting) {
      if (!b.player_id) continue;
      const existing = map[b.player_id] ?? {
        player_id: b.player_id,
        player_name: b.player_name,
        runs: 0,
        balls_faced: 0,
        fours: 0,
        sixes: 0,
        balls_bowled: 0,
        runs_conceded: 0,
        wickets: 0,
        catches: 0,
        stumpings: 0,
        run_outs: 0,
      };
      map[b.player_id] = {
        ...existing,
        player_name: b.player_name,
        runs: b.runs,
        balls_faced: b.balls_faced,
        fours: b.fours,
        sixes: b.sixes,
      };
    }
    for (const bw of inn.bowling) {
      if (!bw.player_id) continue;
      const existing = map[bw.player_id] ?? {
        player_id: bw.player_id,
        player_name: bw.player_name,
        runs: 0,
        balls_faced: 0,
        fours: 0,
        sixes: 0,
        balls_bowled: 0,
        runs_conceded: 0,
        wickets: 0,
        catches: 0,
        stumpings: 0,
        run_outs: 0,
      };
      map[bw.player_id] = {
        ...existing,
        player_name: bw.player_name,
        balls_bowled: oversStringToBalls(bw.overs),
        runs_conceded: bw.runs_conceded,
        wickets: bw.wickets,
      };
    }
  }
  return map;
}

export function formatUndoneBallSummary(
  ball: Ball,
  nameMap: Record<string, string>
): string {
  const striker = nameMap[ball.striker_id] ?? "Batter";
  const bowler = nameMap[ball.bowler_id] ?? "Bowler";
  const dismissed = ball.dismissed_player_id ? (nameMap[ball.dismissed_player_id] ?? striker) : striker;

  if (ball.is_wicket) {
    if (ball.dismissal_type === "RUN_OUT") {
      return `Undone: run out (${dismissed})`;
    }
    return `Undone: wicket, ${dismissed} b ${bowler}`;
  }
  if (ball.extra_type === "WIDE") {
    const extraRun = Math.max(0, ball.extra_runs - 1);
    return `Undone: Wide + ${extraRun}, ${bowler}`;
  }
  if (ball.extra_type === "NOBALL") {
    return `Undone: No ball + ${ball.batsmen_runs}, ${bowler}`;
  }
  if (ball.extra_type === "BYE") {
    return `Undone: Bye ${ball.extra_runs}, ${striker}`;
  }
  if (ball.extra_type === "LEGBYE") {
    return `Undone: Leg bye ${ball.extra_runs}, ${striker}`;
  }
  if (ball.batsmen_runs === 0) return `Undone: dot ball, ${striker}`;
  if (ball.batsmen_runs === 1) return `Undone: 1 run, ${striker}`;
  return `Undone: ${ball.batsmen_runs} runs, ${striker}`;
}

export function formatBallChipLabel(ball: Ball): { label: string; kind: "dot" | "run" | "four" | "six" | "extra" | "wicket" } {
  if (ball.is_wicket) return { label: "W", kind: "wicket" };
  if (ball.extra_type === "WIDE") {
    const extra = Math.max(0, ball.extra_runs - 1);
    return { label: extra > 0 ? `WD+${extra}` : "WD", kind: "extra" };
  }
  if (ball.extra_type === "NOBALL") {
    return { label: ball.batsmen_runs > 0 ? `NB+${ball.batsmen_runs}` : "NB", kind: "extra" };
  }
  if (ball.extra_type === "BYE") return { label: `B${ball.extra_runs}`, kind: "extra" };
  if (ball.extra_type === "LEGBYE") return { label: `LB${ball.extra_runs}`, kind: "extra" };
  if (ball.batsmen_runs === 4) return { label: "4", kind: "four" };
  if (ball.batsmen_runs === 6) return { label: "6", kind: "six" };
  if (ball.batsmen_runs === 0) return { label: "0", kind: "dot" };
  return { label: String(ball.batsmen_runs), kind: "run" };
}

export function getBallsForCurrentOver(sortedBalls: Ball[]): { overNo: number; balls: Ball[] } {
  if (sortedBalls.length === 0) return { overNo: 0, balls: [] };
  const totalLegal = sortedBalls.filter((b) => b.is_legal_delivery).length;
  const lastBall = sortedBalls[sortedBalls.length - 1];
  // If an over just ended on a legal ball, still show the just-completed over chips until next over starts,
  // or group by lastBall.over_no so all balls of the active/just-ended over stay visible!
  const targetOverNo = lastBall.over_no;
  const overBalls = sortedBalls.filter((b) => b.over_no === targetOverNo);
  return { overNo: totalLegal > 0 && lastBall.is_legal_delivery && totalLegal % 6 === 0 ? targetOverNo : Math.floor(totalLegal / 6), balls: overBalls };
}
