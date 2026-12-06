export type PlayerRole = "BATSMAN" | "BOWLER" | "ALL_ROUNDER" | "WICKET_KEEPER";
export type BattingStyle = "RIGHT_HANDED" | "LEFT_HANDED";
export type BowlingStyle =
  | "RIGHT_ARM_FAST"
  | "RIGHT_ARM_MEDIUM"
  | "RIGHT_ARM_OFFBREAK"
  | "RIGHT_ARM_LEGBREAK"
  | "LEFT_ARM_FAST"
  | "LEFT_ARM_MEDIUM"
  | "LEFT_ARM_ORTHODOX"
  | "LEFT_ARM_CHINAMAN"
  | "NONE";

export type TeamRole = "CAPTAIN" | "VICE_CAPTAIN" | "MEMBER";
export type MembershipStatus = "PENDING" | "ACTIVE" | "REJECTED" | "LEFT" | "REMOVED";
export type MatchFormat = "T20" | "ODI" | "TEST" | "CUSTOM";
export type MatchType = "FORMAL" | "PRACTICE";
export type MatchStatus = "PENDING" | "SCHEDULED" | "LIVE" | "COMPLETED" | "REJECTED" | "CANCELLED";
export type TossDecision = "BAT" | "BOWL";
export type ResultType = "WON_BY_RUNS" | "WON_BY_WICKETS" | "TIE" | "NO_RESULT";
export type InningsStatus = "IN_PROGRESS" | "COMPLETED";
export type ExtraType = "WIDE" | "NOBALL" | "BYE" | "LEGBYE" | "PENALTY";
export type DismissalType = "BOWLED" | "CAUGHT" | "LBW" | "RUN_OUT" | "STUMPED" | "HIT_WICKET" | "RETIRED_OUT";

export interface User {
  user_id: string;
  name: string;
  email: string;
  phone?: string | null;
  profile_picture?: string | null;
  bio?: string | null;
  is_admin?: boolean;
}

export interface PlayerStat {
  player_id: string;
  matches: number;
  innings: number;
  runs: number;
  balls_faced: number;
  fours: number;
  sixes: number;
  highest_score: number;
  wickets: number;
  balls_bowled: number;
  runs_conceded: number;
  maidens: number;
  catches: number;
  stumpings: number;
  run_outs: number;
}

export interface PlayerRecentMatch {
  match_id: string;
  match_type: MatchType;
  match_format: MatchFormat;
  status: MatchStatus;
  scheduled_time: string;
  team_id: string;
  team_name: string;
  team1_name: string;
  team2_name: string;
  runs: number;
  balls_faced: number;
  fours: number;
  sixes: number;
  wickets: number;
  balls_bowled: number;
  runs_conceded: number;
  catches: number;
  stumpings: number;
  run_outs: number;
}

export interface PlayerTeamBadge {
  team_id: string;
  team_name: string;
  role_team: TeamRole;
}

export interface PlayerProfile {
  player_id: string;
  user_id?: string | null;
  is_guest?: boolean;
  player_name: string;
  player_role: PlayerRole;
  specialization?: string | null;
  batting_style?: BattingStyle | null;
  bowling_style: BowlingStyle;
  rating: number;
  user?: { bio?: string | null } | null;
  player_stat?: PlayerStat | null;
  teams?: PlayerTeamBadge[];
  recent_matches?: PlayerRecentMatch[];
}

export interface BattingLeaderboardEntry {
  player_id: string;
  player_name: string;
  is_guest: boolean;
  matches: number;
  runs: number;
  average: number;
  strike_rate: number;
}

export interface BowlingLeaderboardEntry {
  player_id: string;
  player_name: string;
  is_guest: boolean;
  matches: number;
  wickets: number;
  economy: number;
}

export interface LeaderboardResponse {
  batting: BattingLeaderboardEntry[];
  bowling: BowlingLeaderboardEntry[];
}

export interface TeamStat {
  team_id: string;
  matches: number;
  wins: number;
  losses: number;
  ties: number;
  no_results: number;
  runs_scored: number;
  balls_faced: number;
  wickets_lost: number;
  runs_conceded: number;
  balls_bowled: number;
  wickets_taken: number;
  catches: number;
  stumpings: number;
  run_outs: number;
}

export interface TeamMember {
  team_id: string;
  player_id: string;
  role_team: TeamRole;
  status: MembershipStatus;
  requested_role?: TeamRole | null;
  role_requested_at?: string | null;
  requested_at: string;
  joined_at?: string | null;
  left_at?: string | null;
  player_profile?: PlayerProfile;
}

export interface Team {
  team_id: string;
  team_name: string;
  logo?: string | null;
  description?: string | null;
  is_temporary?: boolean;
  is_archived?: boolean;
  created_at: string;
  team_members?: TeamMember[];
  team_stat?: TeamStat | null;
}

export interface Ball {
  ball_id: string;
  match_id: string;
  innings_id: string;
  over_no: number;
  ball_no: number;
  striker_id: string;
  non_striker_id: string;
  bowler_id: string;
  is_wicket: boolean;
  dismissal_type?: DismissalType | null;
  fielder_id?: string | null;
  dismissed_player_id?: string | null;
  is_legal_delivery: boolean;
  batsmen_runs: number;
  extra_type?: ExtraType | null;
  extra_runs: number;
  is_noball: boolean;
  is_wide: boolean;
  is_penalty: boolean;
  is_freehit: boolean;
  created_at: string;
}

export interface InningStat {
  innings_id: string;
  match_id: string;
  innings_number: number;
  status: InningsStatus;
  batting_team_id: string;
  bowling_team_id: string;
  total_runs: number;
  total_wickets: number;
  total_balls: number;
  total_extras: number;
  byes: number;
  leg_byes: number;
  wides: number;
  no_balls: number;
  penalty_runs: number;
  batting_team?: Team;
  bowling_team?: Team;
  balls?: Ball[];
}

export interface Match {
  match_id: string;
  team1_id: string;
  team2_id: string;
  challenger_team_id?: string | null;
  host_user_id?: string | null;
  match_type: MatchType;
  match_format: MatchFormat;
  overs: number;
  status: MatchStatus;
  toss_winner?: string | null;
  toss_decision?: TossDecision | null;
  winner?: string | null;
  result_type?: ResultType | null;
  result_margin?: number | null;
  scheduled_time: string;
  start_time?: string | null;
  end_time?: string | null;
  potm_player_id?: string | null;
  team1?: Team;
  team2?: Team;
  innings?: InningStat[];
}

export interface LiveBatterSummary {
  player_id: string;
  name: string;
  runs: number;
  balls_faced: number;
  fours: number;
  sixes: number;
  wickets: number;
  runs_conceded: number;
  balls_bowled: number;
}

export interface LiveStateResponse {
  match_status: MatchStatus;
  match_type?: MatchType;
  innings_id?: string;
  total_runs?: number;
  total_wickets?: number;
  overs?: string;
  extras?: number;
  current_striker?: LiveBatterSummary | null;
  current_non_striker?: LiveBatterSummary | null;
  bowler?: LiveBatterSummary | null;
  last_ball?: {
    over_no: number;
    ball_no: number;
    runs: number;
    extra_type?: ExtraType | null;
    is_wicket: boolean;
    dismissed_player_id?: string | null;
  };
  message?: string;
}

export interface ScorecardBattingEntry {
  player_id?: string | null;
  player_name: string;
  runs: number;
  balls_faced: number;
  fours: number;
  sixes: number;
  strike_rate: number;
  is_out: boolean;
  dismissal_type: string;
  bowler_name?: string | null;
  fielder_name?: string | null;
}

export interface ScorecardBowlingEntry {
  player_id?: string | null;
  player_name: string;
  overs: string;
  runs_conceded: number;
  wickets: number;
  economy: number;
}

export interface ScorecardInnings {
  innings_id: string;
  innings_number: number;
  status: InningsStatus;
  batting_team: string;
  bowling_team: string;
  total_runs: number;
  total_wickets: number;
  overs: string;
  extras: {
    total: number;
    byes: number;
    leg_byes: number;
    wides: number;
    no_balls: number;
    penalty: number;
  };
  batting: ScorecardBattingEntry[];
  bowling: ScorecardBowlingEntry[];
}

export interface ScorecardResponse {
  match_id: string;
  match_type: MatchType;
  status: MatchStatus;
  team1: string;
  team2: string;
  result_type?: ResultType | null;
  result_margin?: number | null;
  winner?: string | null;
  innings: ScorecardInnings[];
}

export interface BallScoredPayload {
  innings_id: string;
  total_runs: number;
  total_wickets: number;
  overs: string;
  last_ball: {
    over_no: number;
    ball_no: number;
    runs: number;
    extra_type?: ExtraType | null;
    is_wicket: boolean;
  };
  strikeShouldSwap: boolean;
  oversJustCompleted: boolean;
  inningsClosed: boolean;
  targetReached: boolean;
}

export interface BallUndonePayload {
  innings_id: string;
  undone_ball_id: string;
  total_runs: number;
  total_wickets: number;
  overs: string;
  innings_status: InningsStatus;
  reopened: boolean;
  is_freehit: boolean;
  last_ball: {
    over_no: number;
    ball_no: number;
    runs: number;
    extra_type?: ExtraType | null;
    is_wicket: boolean;
  } | null;
}
