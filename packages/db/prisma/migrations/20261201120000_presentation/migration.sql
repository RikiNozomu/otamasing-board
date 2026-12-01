-- AlterTable
ALTER TABLE "Room" ADD COLUMN     "cursorFadeSec" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "frameEveryone" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "presentToken" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Room_presentToken_key" ON "Room"("presentToken");
