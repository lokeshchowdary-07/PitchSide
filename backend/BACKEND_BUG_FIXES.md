# Pitchside Backend Bug Fixes & Architectural Updates

This document summarizes the bugs, errors, cricket logic inconsistencies, and architectural fixes applied to the Pitchside backend codebase.

---

## 1. Database & Schema Alignment (`prisma/schema.prisma`)
* **Added `MatchType` Enum (`FORMAL`, `PRACTICE`) & `match_type` Field:**
  * Added `match_type MatchType @default(FORMAL)` to the `Match` model.
  * Resolves runtime crash where `createMatch`, `createPracticeMatch`, and `statAggregation.utils.ts` were attempting to read and write a non-existent `match_type` field.
* **Added `is_temporary` to `Team`:**
  * Enabled temporary team creation for practice games (`buildTempTeam`) without throwing Prisma validation errors.
* **Added Soft-Delete Support (`is_archived` on `Team`):**
  * Added `is_archived Boolean @default(false)` to `Team`.
  * Prevented foreign key constraint failures (`P2003`) when deleting teams that have match history or recorded statistics.
* **Synchronized Database:**
  * Successfully pushed the schema update to PostgreSQL via `prisma db push` and regenerated `@prisma/client`.

---

## 2. Database Connection Pooling Optimization (`src/prisma.ts`)
* **Singleton Prisma Client:**
  * Created [src/prisma.ts](file:///c:/Users/pangu/OneDrive/Desktop/Pitchside/src/prisma.ts) exporting a single cached instance.
  * Removed 10 independent `new PrismaClient()` instantiations across controllers and middlewares, preventing PostgreSQL connection pool exhaustion under load.

---

## 3. Environment, Security & Server Configuration
* **Environment Configuration (`src/config/env.ts` & `src/app.ts`):**
  * Initialized `dotenv/config` at the application root so `.env` values are properly loaded into `process.env`.
  * Replaced hardcoded JWT secret with `process.env.JWT_SECRET || fallback`.
  * Updated `PORT` to bind dynamically to `process.env.PORT || 3000` for hosting compatibility (Railway / Render).
* **Cross-Origin Resource Sharing (CORS):**
  * Added `cors()` middleware to Express in [src/app.ts](file:///c:/Users/pangu/OneDrive/Desktop/Pitchside/src/app.ts). Frontend web requests from different domains (e.g. Vercel) are no longer blocked by the browser.
* **Socket.io Authentication & Spectator Support (`src/socket.ts`):**
  * Implemented an authentication middleware in `socket.ts` that safely validates JWT tokens when provided in `handshake.auth.token` without rejecting unauthenticated spectators who want to stream live scores.

---

## 4. Authentication & Input Validation
* **Auth Validation Schemas (`src/validators/auth.validator.ts`):**
  * Created `registerSchema` and `loginSchema` with Zod (validating email syntax, name trimming, and password length).
  * Wired validators to `/auth/register` and `/auth/login`.
* **Typo Fixes in Auth Controller (`src/controllers/auth.controller.ts`):**
  * Corrected `"Email aleady exists."` → `"Email already exists."`
  * Corrected `"User registeration is successful."` → `"User registration is successful."`
* **Match End Validation (`src/validators/match.validator.ts`):**
  * Added `endMatchSchema` to validate optional `potm_player_id` UUIDs.

---

## 5. Cricket Scoring Engine & Match Flow (`src/controllers/ball.controller.ts` & `src/validators/ball.validator.ts`)
* **Race Condition Elimination:**
  * Moved `legalBallsSoFar`, `over_no`, and `ball_no` derivations inside the `prisma.$transaction`. Multiple concurrent ball updates can no longer generate duplicate ball numbers or corrupted stats.
* **Target Chasing Auto-Completion (Innings 2):**
  * When batting in innings 2, the system now checks if the chasing team's score exceeds the 1st innings total (`total_runs > firstInnings.total_runs`). If surpassed, the innings is marked `COMPLETED` immediately.
* **Nuanced "All Out" Rules (Formal vs. Practice):**
  * **Formal Matches:** Enforces standard international cricket rules (11 players per team = 10 wickets for All Out).
  * **Practice Matches:** Adapts dynamically to on-the-spot roster sizes (`squadSize - 1` wickets for All Out).
* **Accurate Chasing Margin Calculation (`src/controllers/match.controller.ts`):**
  * **Formal Matches:** Margin = `10 - second.total_wickets` (e.g. "Won by 6 wickets").
  * **Practice Matches:** Margin = `Math.max(0, (squadSize - 1) - second.total_wickets)`.
* **Free Hit Carry-Over & Wicket Restrictions:**
  * Free hits now carry over if an illegal delivery (wide / no-ball) is bowled on the free hit.
  * Added validation rejecting Bowled, Caught, LBW, Stumped, and Hit-Wicket dismissals on Free Hit deliveries.
* **Caught & Bowled Stat Sync:**
  * When `fielder_id === bowler_id`, catches are synchronized immediately into the returned bowler stat payload.
* **Ball Delivery Validation:**
  * Prohibits `striker_id === non_striker_id` and batting players from being submitted as the bowler.

---

## 6. Match & Innings Lifecycle
* **Sequential Innings Enforcement (`src/controllers/innings.controller.ts`):**
  * Blocked starting Innings 2 while Innings 1 is still `IN_PROGRESS`.
* **Innings Completion on Match End (`src/controllers/match.controller.ts`):**
  * Calling `endMatch` now automatically marks all active `IN_PROGRESS` innings as `COMPLETED`.
* **Challenge Cancellation Safety (`src/controllers/match.controller.ts`):**
  * Checked that `match.challenger_team_id` is non-null before running captain lookups, preventing crashes on practice/direct matches.
* **Match Creation Route Security (`src/routes/match.routes.ts`):**
  * Connected `requireCaptainOfEitherTeamBody` on `POST /matches` so only a captain of team1 or team2 can issue challenges.

---

## 7. Team & Member Management (`src/controllers/team.controller.ts` & `src/controllers/teammember.controller.ts`)
* **Soft Delete:**
  * `DELETE /teams/:teamId` updates `is_archived: true` rather than executing a hard delete, keeping match records intact.
  * Active team listings and lookups automatically filter out archived teams.
* **Stat Initialization on Creation:**
  * Initialized `TeamStat` when a team is created, and `PlayerStat` when a player profile is created.
* **Name Synchronization:**
  * Updating `player_name` in player profile now synchronizes the `name` field on the linked `User` record.
* **Role Management & Security:**
  * Reset `requested_role` and `role_requested_at` when re-requesting to join a team.
  * Resticted appointing vice-captains to Captains only.

---

## 8. Scorecard & Live State Optimization (`src/controllers/scorecard.controller.ts`)
* **N+1 Query Elimination in `getScorecard`:**
  * Batting and bowling scorecards now query `playerMatchStat` once for the entire match and aggregate in memory.
* **Detailed Wicket Dismissals on Scorecard:**
  * Batting cards now display full dismissal details (`is_out`, `dismissal_type`, `bowler_name`, `fielder_name`).
* **Corrected Live State (`getLiveState`):**
  * Computed actual on-strike and off-strike players based on the last ball result, preventing dismissed batsmen from being displayed on strike.
