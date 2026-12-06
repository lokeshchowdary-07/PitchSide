import React, { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { Menu, Shield, ShieldCheck, Trophy, User as UserIcon, Users, LogOut, LogIn, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { LeatherBallEmblem } from "./CricketMotifs";

export const Navbar: React.FC = () => {
  const { user, isAdmin, playerProfile, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const linkCls = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition-all ${
      isActive
        ? "parrot-btn text-white shadow-sm"
        : "text-[#177019] hover:text-[#11311E] hover:bg-[#E7FDE2]"
    }`;

  return (
    <header className="sticky top-0 z-40 backdrop-blur-md bg-white/95 border-b-2 border-[#9CE889] shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-[4.25rem] flex items-center justify-between gap-4">
        <Link to="/" className="flex items-center gap-3 group">
          <LeatherBallEmblem size="sm" />
          <div>
            <span className="text-base font-black tracking-tight text-[#11311E] block leading-none">PITCHSIDE</span>
            <span className="text-[10px] font-bold uppercase tracking-widest text-[#0284C7]">Daylight Ground</span>
          </div>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden md:flex items-center gap-2">
          <NavLink to="/" end className={linkCls}>
            <Trophy className="w-4 h-4" />
            Match Hub
          </NavLink>
          <NavLink to="/teams" className={linkCls}>
            <Shield className="w-4 h-4" />
            Teams
          </NavLink>
          <NavLink to="/players" className={linkCls}>
            <Users className="w-4 h-4" />
            Players
          </NavLink>
          {user && (
            <NavLink to="/profile" className={linkCls}>
              <UserIcon className="w-4 h-4" />
              <span>{playerProfile?.player_name ?? user.name}</span>
              {isAdmin && (
                <span className="inline-flex items-center gap-0.5 text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-300 text-[#3E260E]">
                  <ShieldCheck className="w-3 h-3" />
                  Admin
                </span>
              )}
            </NavLink>
          )}
        </nav>

        <div className="hidden md:flex items-center gap-2">
          {user ? (
            <button
              onClick={() => {
                logout();
                navigate("/login");
              }}
              className="tactile-btn inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-100 border border-sky-300 text-xs sm:text-sm font-extrabold text-sky-900 hover:bg-sky-200"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          ) : (
            <Link
              to="/login"
              className="tactile-btn leather-ball inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold text-white"
            >
              <LogIn className="w-4 h-4" />
              Sign In
            </Link>
          )}
        </div>

        {/* Mobile Toggle */}
        <button
          onClick={() => setOpen((v) => !v)}
          className="md:hidden p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[#11311E]"
          aria-label="Toggle Menu"
        >
          {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {open && (
        <div className="md:hidden border-t border-emerald-200 bg-white px-4 py-3 space-y-2">
          <NavLink to="/" end className={linkCls} onClick={() => setOpen(false)}>
            <Trophy className="w-4 h-4" />
            Match Hub
          </NavLink>
          <NavLink to="/teams" className={linkCls} onClick={() => setOpen(false)}>
            <Shield className="w-4 h-4" />
            Teams
          </NavLink>
          <NavLink to="/players" className={linkCls} onClick={() => setOpen(false)}>
            <Users className="w-4 h-4" />
            Players
          </NavLink>
          {user ? (
            <>
              <NavLink to="/profile" className={linkCls} onClick={() => setOpen(false)}>
                <UserIcon className="w-4 h-4" />
                <span>{playerProfile?.player_name ?? user.name}</span>
                {isAdmin && (
                  <span className="inline-flex items-center gap-0.5 text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-300 text-[#3E260E]">
                    <ShieldCheck className="w-3 h-3" />
                    Admin
                  </span>
                )}
              </NavLink>
              <button
                onClick={() => {
                  logout();
                  setOpen(false);
                  navigate("/login");
                }}
                className="w-full flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold text-red-700 bg-red-50 border border-red-200"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </>
          ) : (
            <Link
              to="/login"
              onClick={() => setOpen(false)}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl leather-ball text-xs font-bold text-white"
            >
              <LogIn className="w-4 h-4" />
              Sign In / Register
            </Link>
          )}
        </div>
      )}
    </header>
  );
};
