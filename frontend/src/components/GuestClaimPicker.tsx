import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Search, UserCheck, X } from "lucide-react";
import { api } from "../lib/api";
import type { PlayerProfile } from "../types/api";

interface GuestClaimPickerProps {
  selectedGuest: PlayerProfile | null;
  onSelect: (guest: PlayerProfile | null) => void;
  initialQuery?: string;
  initialGuestId?: string;
  title?: string;
  subtitle?: string;
}

export const GuestClaimPicker: React.FC<GuestClaimPickerProps> = ({
  selectedGuest,
  onSelect,
  initialQuery = "",
  initialGuestId,
  title = "Search Unclaimed Guest Profiles",
  subtitle = "Pick a guest profile from past practice matches to claim its career stats.",
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<PlayerProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!initialGuestId) return;
    let active = true;
    api
      .get<{ player: PlayerProfile }>(`/players/${initialGuestId}`)
      .then((res) => {
        if (!active) return;
        const p = res.data.player;
        if (p && (p.is_guest || !p.user_id)) {
          onSelectRef.current(p);
        }
      })
      .catch(() => {
        // Ignore if ID is missing or already claimed
      });
    return () => {
      active = false;
    };
  }, [initialGuestId]);

  useEffect(() => {
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.get<{ players: PlayerProfile[] }>("/players", {
          params: {
            type: "guest",
            limit: 15,
            ...(query.trim() ? { q: query.trim() } : {}),
          },
        });
        setResults(res.data.players);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query]);

  return (
    <div className="space-y-2.5">
      <div>
        <div className="text-xs font-extrabold text-[#1B6B32]">{title}</div>
        <p className="text-[11px] text-[#4B6B58] mt-0.5">{subtitle}</p>
      </div>

      {selectedGuest ? (
        <div className="p-3 rounded-xl bg-emerald-100/90 border border-emerald-300 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#1B6B32] shrink-0" />
              <span className="text-xs font-black text-[#11311E] truncate">{selectedGuest.player_name}</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full pitch-strip shrink-0">
                Guest
              </span>
            </div>
            <div className="text-[11px] text-[#1B6B32] font-semibold mt-0.5 tabular">
              {selectedGuest.player_role.replace("_", " ")} •{" "}
              {selectedGuest.player_stat?.matches ?? 0}M •{" "}
              {selectedGuest.player_stat?.runs ?? 0}R •{" "}
              {selectedGuest.player_stat?.wickets ?? 0}W
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSelect(null)}
            className="p-1.5 rounded-lg bg-white border border-emerald-200 text-red-700 hover:bg-red-50 shrink-0"
            title="Clear selection"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-emerald-200">
            <Search className="w-4 h-4 text-[#4B6B58] shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search guest player by name..."
              className="w-full text-xs text-[#11311E] placeholder:text-slate-400 focus:outline-none"
            />
          </div>

          <div className="max-h-52 overflow-y-auto space-y-1.5 pr-0.5">
            {loading ? (
              <div className="text-[11px] text-[#4B6B58] px-2 py-2">Searching unclaimed guest profiles...</div>
            ) : results.length === 0 ? (
              <div className="text-[11px] text-[#4B6B58] px-3 py-2.5 rounded-xl bg-emerald-50/60 border border-emerald-200">
                No unclaimed guest players matched{query.trim() ? ` "${query.trim()}"` : ""}.
              </div>
            ) : (
              results.map((g) => (
                <div
                  key={g.player_id}
                  className="p-2.5 rounded-xl bg-white border border-emerald-200 hover:border-[#2EA44F] flex items-center justify-between gap-2 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-extrabold text-[#11311E] truncate">{g.player_name}</span>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded pitch-strip">Guest</span>
                    </div>
                    <div className="text-[11px] text-[#4B6B58] tabular mt-0.5">
                      {g.player_role.replace("_", " ")} •{" "}
                      {g.player_stat?.matches ?? 0}M •{" "}
                      {g.player_stat?.runs ?? 0}R •{" "}
                      {g.player_stat?.wickets ?? 0}W
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Link
                      to={`/players/${g.player_id}`}
                      className="px-2 py-1 rounded-lg bg-sky-50 border border-sky-200 text-[10px] font-bold text-sky-800 hover:bg-sky-100"
                    >
                      Stats
                    </Link>
                    <button
                      type="button"
                      onClick={() => onSelect(g)}
                      className="tactile-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#2EA44F] text-[11px] font-bold text-white"
                    >
                      <UserCheck className="w-3 h-3" />
                      Claim
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
};
