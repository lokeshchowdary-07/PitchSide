import type { PlayerStat } from "../types/api";

export function calcBattingAverage(stat?: PlayerStat | null): string {
  if (!stat || stat.innings <= 0) return "0.00";
  return (stat.runs / stat.innings).toFixed(2);
}

export function calcStrikeRate(stat?: PlayerStat | null): string {
  if (!stat || stat.balls_faced <= 0) return "0.00";
  return ((stat.runs / stat.balls_faced) * 100).toFixed(2);
}

export function calcEconomy(stat?: PlayerStat | null): string {
  if (!stat || stat.balls_bowled <= 0) return "0.00";
  return (stat.runs_conceded / (stat.balls_bowled / 6)).toFixed(2);
}

export function formatOversBowled(ballsBowled: number): string {
  return `${Math.floor(ballsBowled / 6)}.${ballsBowled % 6}`;
}
