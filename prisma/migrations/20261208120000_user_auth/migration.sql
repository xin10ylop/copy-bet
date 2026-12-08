-- Sign-in (Supabase Auth): link an account to the anonymous user.
ALTER TABLE "User" ADD COLUMN "authId" TEXT;
ALTER TABLE "User" ADD COLUMN "email" TEXT;
CREATE UNIQUE INDEX "User_authId_key" ON "User"("authId");
