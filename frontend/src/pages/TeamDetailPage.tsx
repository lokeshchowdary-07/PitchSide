import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Check, Copy, Crown, ShieldAlert, Trash2, UserMinus, UserPlus } from "lucide-react";
import { api, getApiError } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import type { Team, TeamMember, TeamRole } from "../types/api";
import { GroundLoader, SeamDivider } from "../components/CricketMotifs";
import { PageTransition } from "../components/PageTransition";

export const TeamDetailPage: React.FC = () => {
  const { teamId } = useParams<{ teamId: string }>();
  const navigate = useNavigate();
  const { user, isAdmin, playerProfile } = useAuth();

  const [team, setTeam] = useState<Team | null>(null);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [joinRequests, setJoinRequests] = useState<TeamMember[]>([]);
  const [roleRequests, setRoleRequests] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [requestedRole, setRequestedRole] = useState<TeamRole>("VICE_CAPTAIN");

  const myMembership = members.find((m) => m.player_id === playerProfile?.player_id);
  const isActualCaptain = myMembership?.role_team === "CAPTAIN";
  const isCaptain = isActualCaptain || isAdmin;
  const isVC = myMembership?.role_team === "VICE_CAPTAIN";
  const canManage = isCaptain || isVC;

  const loadTeam = useCallback(async () => {
    if (!teamId) return;
    setLoading(true);
    setError(null);
    try {
      const [teamRes, memRes] = await Promise.all([
        api.get<{ team: Team }>(`/teams/${teamId}`),
        api.get<{ members: TeamMember[] }>(`/teams/${teamId}/members`),
      ]);
      setTeam(teamRes.data.team);
      setMembers(memRes.data.members);
      setEditName(teamRes.data.team.team_name);
      setEditDesc(teamRes.data.team.description ?? "");

      const mine = memRes.data.members.find((m) => m.player_id === playerProfile?.player_id);
      if (isAdmin || (mine && (mine.role_team === "CAPTAIN" || mine.role_team === "VICE_CAPTAIN"))) {
        try {
          const reqRes = await api.get<{ requests: TeamMember[] }>(`/teams/${teamId}/requests`);
          setJoinRequests(reqRes.data.requests);
        } catch {
          setJoinRequests([]);
        }
      }
      if (isAdmin || mine?.role_team === "CAPTAIN") {
        try {
          const roleRes = await api.get<{ requests: TeamMember[] }>(`/teams/${teamId}/role-requests`);
          setRoleRequests(roleRes.data.requests);
        } catch {
          setRoleRequests([]);
        }
      }
    } catch (err) {
      setError(getApiError(err, "Failed to load team."));
    } finally {
      setLoading(false);
    }
  }, [teamId, playerProfile?.player_id, isAdmin]);

  useEffect(() => {
    void loadTeam();
  }, [loadTeam]);

  const act = async (fn: () => Promise<void>, successMsg?: string) => {
    setError(null);
    setNotice(null);
    try {
      await fn();
      if (successMsg) setNotice(successMsg);
      await loadTeam();
    } catch (err) {
      setError(getApiError(err, "Action failed."));
    }
  };

  const copyId = async () => {
    if (!team) return;
    await navigator.clipboard.writeText(team.team_id);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (loading) return <GroundLoader message="Loading squad..." />;
  if (!team) {
    return (
      <PageTransition>
        <div className="max-w-xl mx-auto px-4 py-12">
          <div className="ground-card rounded-2xl p-6 text-center space-y-3">
            <p className="text-sm text-red-700 font-semibold">{error ?? "Team not found."}</p>
            <Link to="/teams" className="text-xs font-bold text-[#0284C7] underline">
              Back to Teams
            </Link>
          </div>
        </div>
      </PageTransition>
    );
  }

  const stat = team.team_stat;

  return (
    <PageTransition>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="ground-card rounded-3xl p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl sm:text-3xl font-black text-[#11311E]">{team.team_name}</h1>
                {myMembership && (
                  <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-100 text-[#1B6B32] border border-emerald-300">
                    {myMembership.role_team}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#4B6B58]">{team.description || "No team description yet."}</p>
              <button
                onClick={copyId}
                className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#4B6B58] hover:text-[#0284C7]"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#2EA44F]" /> : <Copy className="w-3.5 h-3.5" />}
                Team ID: {team.team_id}
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {user && !myMembership && (
                <button
                  onClick={() => act(() => api.post(`/teams/${team.team_id}/members`).then(() => {}), "Join request sent.")}
                  className="tactile-btn leather-ball inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Request to Join
                </button>
              )}

              {myMembership && !isActualCaptain && (
                <button
                  onClick={() => act(() => api.delete(`/teams/${team.team_id}/members/me`).then(() => {}), "Left the team.")}
                  className="tactile-btn px-3.5 py-2 rounded-xl bg-red-600 text-xs font-bold text-white"
                >
                  Leave Team
                </button>
              )}

              {canManage && (
                <button
                  onClick={() => setEditing((v) => !v)}
                  className="tactile-btn px-3.5 py-2 rounded-xl bg-sky-50 border border-sky-200 text-xs font-bold text-sky-800"
                >
                  {editing ? "Cancel Edit" : "Edit Team"}
                </button>
              )}

              {isCaptain && (
                <button
                  onClick={() => {
                    if (!window.confirm(`Archive team "${team.team_name}"? Historical matches will be kept.`)) return;
                    void act(async () => {
                      await api.delete(`/teams/${team.team_id}`);
                      navigate("/teams");
                    });
                  }}
                  className="tactile-btn inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Archive Team
                </button>
              )}
            </div>
          </div>

          {editing && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void act(async () => {
                  await api.patch(`/teams/${team.team_id}`, {
                    team_name: editName.trim(),
                    description: editDesc.trim() || undefined,
                  });
                  setEditing(false);
                }, "Team details updated.");
              }}
              className="pt-4 border-t border-emerald-200 grid grid-cols-1 sm:grid-cols-2 gap-3"
            >
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="px-3 py-2 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E]"
              />
              <input
                type="text"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                placeholder="Description"
                className="px-3 py-2 rounded-xl bg-white border border-emerald-200 text-sm text-[#11311E]"
              />
              <div className="sm:col-span-2 flex justify-end">
                <button type="submit" className="tactile-btn leather-ball px-4 py-2 rounded-xl text-xs font-bold text-white">
                  Save Team
                </button>
              </div>
            </form>
          )}

          {stat && (
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 pt-2 tabular">
              <MiniStat label="Matches" value={stat.matches} />
              <MiniStat label="Wins" value={stat.wins} tone="green" />
              <MiniStat label="Losses" value={stat.losses} />
              <MiniStat label="Ties / NR" value={`${stat.ties} / ${stat.no_results}`} />
              <MiniStat label="Runs Scored" value={stat.runs_scored} tone="brown" />
              <MiniStat label="Wickets Taken" value={stat.wickets_taken} tone="red" />
            </div>
          )}
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">{error}</div>
        )}
        {notice && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-xs font-semibold text-[#1B6B32]">{notice}</div>
        )}

        {myMembership && !isActualCaptain && (
          <div className="ground-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-[#4B6B58]">
              Want a role change? Submit a request to the team captain.
            </div>
            <div className="flex items-center gap-2">
              <select
                value={requestedRole}
                onChange={(e) => setRequestedRole(e.target.value as TeamRole)}
                className="px-3 py-2 rounded-xl bg-white border border-emerald-200 text-xs text-[#11311E]"
              >
                <option value="VICE_CAPTAIN">VICE_CAPTAIN</option>
                <option value="MEMBER">MEMBER</option>
              </select>
              <button
                onClick={() =>
                  act(
                    () => api.post(`/teams/${team.team_id}/role-request`, { requested_role: requestedRole }).then(() => {}),
                    "Role change requested."
                  )
                }
                className="tactile-btn px-3.5 py-2 rounded-xl bg-[#0284C7] text-xs font-bold text-white"
              >
                Request Role
              </button>
            </div>
          </div>
        )}

        {canManage && (joinRequests.length > 0 || roleRequests.length > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {joinRequests.length > 0 && (
              <div className="ground-card rounded-2xl p-5 space-y-3">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#1B6B32]">Pending Join Requests</h2>
                {joinRequests.map((r) => (
                  <div key={r.player_id} className="flex items-center justify-between gap-2 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
                    <div>
                      <div className="text-sm font-bold text-[#11311E]">{r.player_profile?.player_name ?? r.player_id}</div>
                      <div className="text-[11px] text-[#4B6B58]">{r.player_profile?.player_role}</div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        onClick={() => act(() => api.patch(`/teams/${team.team_id}/members/${r.player_id}/approve`).then(() => {}), "Member approved.")}
                        className="tactile-btn px-2.5 py-1.5 rounded-lg bg-[#2EA44F] text-xs font-bold text-white"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => act(() => api.patch(`/teams/${team.team_id}/members/${r.player_id}/reject`).then(() => {}), "Request rejected.")}
                        className="tactile-btn px-2.5 py-1.5 rounded-lg bg-[#D92D34] text-xs font-bold text-white"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {isCaptain && roleRequests.length > 0 && (
              <div className="ground-card rounded-2xl p-5 space-y-3">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#0284C7]">Role Change Requests</h2>
                {roleRequests.map((r) => (
                  <div key={r.player_id} className="flex items-center justify-between gap-2 p-3 rounded-xl bg-sky-50 border border-sky-200">
                    <div>
                      <div className="text-sm font-bold text-[#11311E]">{r.player_profile?.player_name ?? r.player_id}</div>
                      <div className="text-[11px] text-[#0284C7] font-semibold">
                        {r.role_team} → {r.requested_role}
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        onClick={() => act(() => api.patch(`/teams/${team.team_id}/members/${r.player_id}/role-request/approve`).then(() => {}), "Role request approved.")}
                        className="tactile-btn px-2.5 py-1.5 rounded-lg bg-[#2EA44F] text-xs font-bold text-white"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => act(() => api.patch(`/teams/${team.team_id}/members/${r.player_id}/role-request/reject`).then(() => {}), "Role request rejected.")}
                        className="tactile-btn px-2.5 py-1.5 rounded-lg bg-[#D92D34] text-xs font-bold text-white"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <SeamDivider label={`Active Squad (${members.length})`} />

        <div className="space-y-2.5">
          {members.map((m) => {
            const isSelf = m.player_id === playerProfile?.player_id;
            return (
              <div
                key={m.player_id}
                className="ground-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <Link
                    to={`/players/${m.player_id}`}
                    className="text-sm font-bold text-[#11311E] hover:text-[#2EA44F] transition-colors"
                  >
                    {m.player_profile?.player_name ?? m.player_id}
                  </Link>
                  <div className="text-xs text-[#4B6B58]">
                    {m.player_profile?.player_role?.replace("_", " ")} •{" "}
                    {(m.player_profile?.batting_style ?? "RIGHT_HANDED").replace("_", " ")}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`text-[11px] font-extrabold px-2.5 py-1 rounded-lg ${
                      m.role_team === "CAPTAIN"
                        ? "pitch-strip"
                        : m.role_team === "VICE_CAPTAIN"
                        ? "bg-sky-100 text-sky-800 border border-sky-200"
                        : "bg-emerald-50 text-[#4B6B58] border border-emerald-200"
                    }`}
                  >
                    {m.role_team}
                  </span>

                  {isCaptain && !isSelf && (
                    <>
                      {m.role_team === "MEMBER" ? (
                        <button
                          onClick={() =>
                            act(
                              () => api.patch(`/teams/${team.team_id}/members/${m.player_id}/role`, { role_team: "VICE_CAPTAIN" }).then(() => {}),
                              "Promoted to Vice-Captain."
                            )
                          }
                          className="tactile-btn px-2.5 py-1.5 rounded-lg bg-sky-50 border border-sky-200 text-[11px] font-bold text-sky-800"
                        >
                          Make VC
                        </button>
                      ) : (
                        <button
                          onClick={() =>
                            act(
                              () => api.patch(`/teams/${team.team_id}/members/${m.player_id}/role`, { role_team: "MEMBER" }).then(() => {}),
                              "Changed role to Member."
                            )
                          }
                          className="tactile-btn px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-[#1B6B32]"
                        >
                          Demote
                        </button>
                      )}

                      <button
                        onClick={() =>
                          act(
                            () => api.patch(`/teams/${team.team_id}/transfer-captain/${m.player_id}`).then(() => {}),
                            "Captaincy transferred."
                          )
                        }
                        title="Transfer Captaincy"
                        className="tactile-btn pitch-strip inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold"
                      >
                        <Crown className="w-3 h-3" />
                        Make Captain
                      </button>
                    </>
                  )}

                  {canManage && !isSelf && (isAdmin || (m.role_team !== "CAPTAIN" && !(isVC && m.role_team === "VICE_CAPTAIN"))) && (
                    <button
                      onClick={() =>
                        act(
                          () => api.patch(`/teams/${team.team_id}/members/${m.player_id}/remove`).then(() => {}),
                          "Member removed."
                        )
                      }
                      className="tactile-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#D92D34] text-[11px] font-bold text-white"
                    >
                      <UserMinus className="w-3 h-3" />
                      Remove
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {!isCaptain && canManage && (
          <div className="flex items-center gap-2 text-[11px] text-[#4B6B58]">
            <ShieldAlert className="w-3.5 h-3.5 text-[#0284C7]" />
            Vice-Captains can approve join requests and remove regular members; Captaincy actions are restricted to the Captain.
          </div>
        )}
      </div>
    </PageTransition>
  );
};

const MiniStat: React.FC<{ label: string; value: string | number; tone?: "green" | "red" | "brown" }> = ({
  label,
  value,
  tone,
}) => {
  const cls =
    tone === "brown"
      ? "pitch-strip"
      : tone === "green"
      ? "bg-emerald-50 border border-emerald-300 text-[#1B6B32]"
      : tone === "red"
      ? "bg-red-50 border border-red-200 text-[#B71C1C]"
      : "bg-emerald-50/40 border border-emerald-200 text-[#11311E]";
  return (
    <div className={`p-2.5 rounded-xl ${cls}`}>
      <div className="text-[10px] font-bold uppercase tracking-wider opacity-75">{label}</div>
      <div className="text-lg font-black mt-0.5">{value}</div>
    </div>
  );
};
