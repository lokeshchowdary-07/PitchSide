-- Reconcile schema additions applied after 20260814102641_match_enums so a clean
-- database migrated with `prisma migrate deploy` matches `prisma/schema.prisma`.

-- CreateEnum
CREATE TYPE "ResultType" AS ENUM ('WON_BY_RUNS', 'WON_BY_WICKETS', 'TIE', 'NO_RESULT');

-- CreateEnum
CREATE TYPE "InningsStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED');

-- CreateEnum
CREATE TYPE "MatchType" AS ENUM ('FORMAL', 'PRACTICE');

-- AlterEnum
CREATE TYPE "MatchStatus_new" AS ENUM ('PENDING', 'SCHEDULED', 'LIVE', 'COMPLETED', 'REJECTED', 'CANCELLED');
ALTER TABLE "Match" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Match" ALTER COLUMN "status" TYPE "MatchStatus_new" USING ("status"::text::"MatchStatus_new");
ALTER TYPE "MatchStatus" RENAME TO "MatchStatus_old";
ALTER TYPE "MatchStatus_new" RENAME TO "MatchStatus";
DROP TYPE "MatchStatus_old";
ALTER TABLE "Match" ALTER COLUMN "status" SET DEFAULT 'PENDING';

-- DropEnum
DROP TYPE IF EXISTS "DominantHand";

-- AlterTable
ALTER TABLE "Team"
ADD COLUMN "is_temporary" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "is_archived" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Match"
ADD COLUMN "challenger_team_id" TEXT,
ADD COLUMN "host_user_id" TEXT,
ADD COLUMN "match_type" "MatchType" NOT NULL DEFAULT 'FORMAL',
ADD COLUMN "result_type" "ResultType",
ADD COLUMN "result_margin" INTEGER;

-- AlterTable
ALTER TABLE "Ball"
ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "InningStat"
ADD COLUMN "innings_number" INTEGER NOT NULL,
ADD COLUMN "status" "InningsStatus" NOT NULL DEFAULT 'IN_PROGRESS',
ADD COLUMN "scorecard_data" JSONB;

-- AddForeignKey
ALTER TABLE "Match" ADD CONSTRAINT "Match_challenger_team_id_fkey" FOREIGN KEY ("challenger_team_id") REFERENCES "Team"("team_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Match" ADD CONSTRAINT "Match_host_user_id_fkey" FOREIGN KEY ("host_user_id") REFERENCES "User"("user_id") ON DELETE SET NULL ON UPDATE CASCADE;
