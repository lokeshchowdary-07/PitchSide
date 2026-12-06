import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Shield, Users, ArrowRight, Search } from "lucide-react";
import { api, getApiError } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import type { Team } from "../types/api";
import { GroundLoader, SeamDivider } from "../components/CricketMotifs";
import { PageTransition } from "../components/PageTransition";

export const TeamsPage: React.FC = () => {
  const { user, isAdmin, playerProfile } = useAuth();
  const [teams, setTeams] = useState<Team[]>([]);
  const [allTeams, setAllTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [teamName, setTeamName] = useState("");
  const [logo, setLogo] = useState("");
  const [description, setDescription] = useState("");
  const [creating, setCreating] = useState(false);

  const [lookupId, setLookupId] = useState("");
  const [lookupTeam, setLookupTeam] = useState<Team | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [joinSuccess, setJoinSuccess] = useState<string | null>(null);

  const fetchMyTeams = async () => {
    if (!user) {
      setTeams([]);
      setAllTeams([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [myRes, allRes] = await Promise.all([
        api.get<{ teams: Team[] }>("/teams/me"),
        isAdmin ? api.get<{ teams: Team[] }>("/teams").catch(() => ({ data: { teams: [] } })) : Promise.resolve(null),
      ]);
      setTeams(myRes.data.teams);
      if (allRes) {
        setAllTeams(allRes.data.teams);
      }
    } catch (err) {
      setError(getApiError(err, "Failed to load your teams."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchMyTeams();
  }, [user, isAdmin]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      await api.post("/teams", {
        team_name: teamName.trim(),
        logo: logo.trim() || undefined,
        description: description.trim() || undefined,
      });
      setTeamName("");
      setLogo("");
      setDescription("");
      setShowCreate(false);
      await fetchMyTeams();
    } catch (err) {
      setError(getApiError(err, "Could not create team."));
    } finally {
      setCreating(false);
    }
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    setJoinSuccess(null);
    setLookupTeam(null);
    if (!lookupId.trim()) return;
    try {
      const res = await api.get<{ team: Team }>(`/teams/${lookupId.trim()}`);
      setLookupTeam(res.data.team);
    } catch (err) {
      setLookupError(getApiError(err, "Team not found."));
    }
  };

  const handleRequestJoin = async (teamId: string) => {
    setJoining(true);
    setLookupError(null);
    setJoinSuccess(null);
    try {
      const res = await api.post<{ message: string }>(`/teams/${teamId}/members`);
      setJoinSuccess(res.data.message);
    } catch (err) {
      setLookupError(getApiError(err, "Failed to send join request."));
    } finally {
      setJoining(false);
    }
  };

  return (
    <PageTransition>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="ground-card rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-[#11311E]">Teams &amp; Squads</h1>
            <p className="text-xs text-[#4B6B58] mt-0.5">
              Build your club roster, manage captains &amp; vice-captains, or join an existing squad
            </p>
          </div>

          {user && (
            <button
              onClick={() => setShowCreate((v) => !v)}
              className="tactile-btn parrot-btn inline-flex items-center gap-2 px-5 py-3 rounded-2xl text-xs sm:text-sm font-extrabold text-white"
            >
              <Plus className="w-4 h-4" />
              {showCreate ? "Close Form" : "Create New Team"}
            </button>
          )}
        </div>

        {!user && (
          <div className="ground-card rounded-2xl p-6 text-center space-y-3">
            <p className="text-sm text-[#4B6B58]">Sign in to view your teams, create a club, or send join requests.</p>
            <Link to="/login" className="tactile-btn leather-ball inline-block px-5 py-2.5 rounded-xl text-xs font-bold text-white">
              Sign In
            </Link>
          </div>
        )}

        {user && !playerProfile && !loading && (
          <div className="ground-card rounded-2xl p-5 border-sky-300 bg-sky-50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-sky-900">Player Profile Required</h3>
              <p className="text-xs text-sky-700 mt-0.5">Create your player card before forming or joining a team.</p>
            </div>
            <Link to="/onboarding" className="tactile-btn px-4 py-2 rounded-xl bg-[#0284C7] text-white text-xs font-extrabold">
              Create Player Profile
            </Link>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">{error}</div>
        )}

        {showCreate && (
          <form onSubmit={handleCreate} className="ground-card rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#1B6B32]">Create Team</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-[#1B6B32] mb-1">Team Name</label>
                <input
                  type="text"
                  required
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="e.g. Emerald XI"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E] focus:outline-none focus:border-[#2EA44F]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#1B6B32] mb-1">Logo URL (Optional)</label>
                <input
                  type="url"
                  value={logo}
                  onChange={(e) => setLogo(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E] focus:outline-none focus:border-[#2EA44F]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-[#1B6B32] mb-1">Description (Optional)</label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Weekend turf league contenders..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E] focus:outline-none focus:border-[#2EA44F]"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={creating}
                className="tactile-btn leather-ball px-5 py-2.5 rounded-xl text-xs font-bold text-white"
              >
                {creating ? "Creating..." : "Create Team as Captain"}
              </button>
            </div>
          </form>
        )}

        <div className="ground-card rounded-2xl p-5 space-y-4">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#0284C7]">Find or Join a Team by ID</h2>
          <form onSubmit={handleLookup} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={lookupId}
              onChange={(e) => setLookupId(e.target.value)}
              placeholder="Paste Team UUID to view roster or request to join..."
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-white border border-emerald-200 text-sm font-mono text-[#11311E] placeholder:text-slate-400 focus:outline-none focus:border-[#0284C7]"
            />
            <button
              type="submit"
              className="tactile-btn inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0284C7] text-xs font-bold text-white"
            >
              <Search className="w-3.5 h-3.5" />
              Lookup Team
            </button>
          </form>

          {lookupError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">{lookupError}</div>
          )}
          {joinSuccess && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-xs font-semibold text-[#1B6B32]">{joinSuccess}</div>
          )}

          {lookupTeam && (
            <div className="pitch-strip rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-black">{lookupTeam.team_name}</h3>
                <p className="text-xs opacity-80 mt-0.5">
                  {lookupTeam.team_members?.length ?? 0} Active Members
                  {lookupTeam.description ? ` • ${lookupTeam.description}` : ""}
                </p>
              </div>
              <div className="flex gap-2">
                <Link
                  to={`/teams/${lookupTeam.team_id}`}
                  className="tactile-btn px-3.5 py-2 rounded-xl bg-white border border-emerald-200 text-xs font-bold text-[#11311E]"
                >
                  View Team
                </Link>
                {user && (
                  <button
                    onClick={() => handleRequestJoin(lookupTeam.team_id)}
                    disabled={joining}
                    className="tactile-btn px-3.5 py-2 rounded-xl bg-[#2EA44F] text-white text-xs font-extrabold"
                  >
                    {joining ? "Sending..." : "Request to Join"}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <SeamDivider label="Your Active Teams" />

        {loading ? (
          <GroundLoader message="Loading squads..." />
        ) : user && teams.length === 0 ? (
          <div className="ground-card rounded-2xl p-8 text-center text-sm text-[#4B6B58]">
            You are not an active member of any team yet. Create one above or join using a Team ID.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {teams.map((t) => (
              <Link
                key={t.team_id}
                to={`/teams/${t.team_id}`}
                className="ground-card rounded-2xl p-5 hover:border-[#2EA44F] transition-all flex flex-col justify-between gap-4 group"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="w-10 h-10 rounded-xl bg-emerald-100 border border-emerald-200 flex items-center justify-center text-[#1B6B32]">
                      <Shield className="w-5 h-5" />
                    </div>
                    {t.is_temporary && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200">
                        PRACTICE SQUAD
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg font-extrabold text-[#11311E] group-hover:text-[#2EA44F] transition-colors">
                    {t.team_name}
                  </h3>
                  <p className="text-xs text-[#4B6B58] line-clamp-2">
                    {t.description || "Ready for match challenges and live scoring."}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-emerald-100 text-xs font-bold text-[#1B6B32]">
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    Manage Roster
                  </span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </div>
              </Link>
            ))}
          </div>
        )}

        {isAdmin && allTeams.length > 0 && (
          <>
            <SeamDivider label={`All Registered Teams — Admin (${allTeams.length})`} />
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {allTeams.map((t) => (
                <Link
                  key={t.team_id}
                  to={`/teams/${t.team_id}`}
                  className="ground-card rounded-2xl p-5 hover:border-[#C27D16] transition-all flex flex-col justify-between gap-4 group"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="w-10 h-10 rounded-xl bg-amber-100 border border-amber-200 flex items-center justify-center text-[#8D6234]">
                        <Shield className="w-5 h-5" />
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-[#8D6234] border border-amber-200">
                        ADMIN ACCESS
                      </span>
                    </div>
                    <h3 className="text-lg font-extrabold text-[#11311E] group-hover:text-[#2EA44F] transition-colors">
                      {t.team_name}
                    </h3>
                    <p className="text-xs text-[#4B6B58] line-clamp-2">
                      {t.description || "Ready for match challenges and live scoring."}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-emerald-100 text-xs font-bold text-[#1B6B32]">
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5" />
                      {t.team_members?.length ?? 0} Members • Manage
                    </span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </div>
                </Link>
              ))}
            </div>
          </>
        )}
      </div>
    </PageTransition>
  );
};
