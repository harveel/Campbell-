import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { firstAllowedHref, isStaffAccessKey, staffAccessKeys, type StaffAccessKey } from "@/lib/staff-sections";

const cookieName = "northstar_staff_session";
const sessionLifetimeSeconds = 60 * 60 * 8;
const adminRoleName = "Prototype administrator";
const scryptKeyLength = 64;

export type StaffSession = { userId: string; email: string; sessionVersion: number };

function sign(value: string) {
  return createHmac("sha256", env.PROTOTYPE_SESSION_SECRET).update(value).digest("base64url");
}

function secureStringEquals(submitted: string, expected: string) {
  const submittedBytes = Buffer.from(submitted);
  const expectedBytes = Buffer.from(expected);
  return submittedBytes.length === expectedBytes.length && timingSafeEqual(submittedBytes, expectedBytes);
}

export function hashStaffPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, scryptKeyLength).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

function verifyStaffPassword(password: string, storedHash: string) {
  const [algorithm, salt, expectedHex, extra] = storedHash.split(":");
  if (algorithm !== "scrypt" || !salt || !expectedHex || extra) return false;

  try {
    const actual = scryptSync(password, salt, scryptKeyLength);
    const expected = Buffer.from(expectedHex, "hex");
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

// The administrator is defined by PROTOTYPE_ADMIN_EMAIL / PROTOTYPE_ADMIN_PASSWORD. Create or repair
// the matching database record on sign-in, so a new or changed admin email works without re-seeding.
async function ensureAdminUser(email: string) {
  const user = await prisma.user.upsert({
    where: { email },
    create: { name: "Campbell Administrator", email },
    update: {},
    select: { id: true, email: true, status: true, sessionVersion: true },
  });
  const role = await prisma.role.upsert({ where: { name: adminRoleName }, create: { name: adminRoleName }, update: {} });
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: user.id, roleId: role.id } },
    create: { userId: user.id, roleId: role.id },
    update: {},
  });
  return user;
}

export async function authenticateStaff(email: string, password: string): Promise<StaffSession | null> {
  const normalizedEmail = email.trim().toLowerCase();

  if (normalizedEmail === env.PROTOTYPE_ADMIN_EMAIL.toLowerCase()) {
    if (!secureStringEquals(password, env.PROTOTYPE_ADMIN_PASSWORD)) return null;
    const admin = await ensureAdminUser(normalizedEmail);
    if (admin.status !== "ACTIVE") return null;
    return { userId: admin.id, email: admin.email, sessionVersion: admin.sessionVersion };
  }

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true, email: true, status: true, passwordHash: true, sessionVersion: true },
  });
  if (!user || user.status !== "ACTIVE" || !user.passwordHash || !verifyStaffPassword(password, user.passwordHash)) return null;

  return { userId: user.id, email: user.email, sessionVersion: user.sessionVersion };
}

export async function createPrototypeSession(session: StaffSession) {
  const expiresAt = Math.floor(Date.now() / 1000) + sessionLifetimeSeconds;
  const payload = Buffer.from(JSON.stringify({ ...session, expiresAt })).toString("base64url");
  const value = `${payload}.${sign(payload)}`;
  const cookieStore = await cookies();

  cookieStore.set(cookieName, value, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: sessionLifetimeSeconds,
  });
}

export async function getPrototypeSession(): Promise<StaffSession | null> {
  const value = (await cookies()).get(cookieName)?.value;
  if (!value) return null;

  const [payload, signature, extra] = value.split(".");
  if (!payload || !signature || extra) return null;

  const expected = Buffer.from(sign(payload));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;

  try {
    const parsed: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (
      typeof parsed !== "object" || parsed === null ||
      !("userId" in parsed) || typeof parsed.userId !== "string" ||
      !("email" in parsed) || typeof parsed.email !== "string" ||
      !("sessionVersion" in parsed) || typeof parsed.sessionVersion !== "number" || !Number.isInteger(parsed.sessionVersion) ||
      !("expiresAt" in parsed) || typeof parsed.expiresAt !== "number" ||
      parsed.expiresAt <= Math.floor(Date.now() / 1000)
    ) return null;

    const user = await prisma.user.findUnique({
      where: { id: parsed.userId },
      select: { id: true, email: true, status: true, sessionVersion: true },
    });
    if (!user || user.status !== "ACTIVE" || user.email !== parsed.email || user.sessionVersion !== parsed.sessionVersion) return null;
    return { userId: user.id, email: user.email, sessionVersion: user.sessionVersion };
  } catch {
    return null;
  }
}

export async function requirePrototypeSession() {
  const session = await getPrototypeSession();
  if (!session) redirect("/login");
  return session;
}

export async function requirePrototypeAdminSession() {
  const session = await requirePrototypeSession();
  if (!await isPrototypeAdministrator(session.userId)) redirect("/dashboard?error=forbidden");
  return session;
}

export async function requireStaffAccountCreationSession() {
  const session = await requirePrototypeSession();
  const access = await getStaffAccess(session.userId);
  if (!access.isAdmin && !access.sections.includes("staff-create")) redirect("/dashboard?error=forbidden");
  return session;
}

export async function isPrototypeAdministrator(userId: string) {
  const adminRole = await prisma.userRole.findFirst({
    where: { userId, role: { name: adminRoleName } },
    select: { role: { select: { name: true } } },
  });
  return adminRole?.role.name === adminRoleName;
}

export type StaffAccess = { isAdmin: boolean; sections: StaffAccessKey[] };

export async function getStaffAccess(userId: string): Promise<StaffAccess> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { sectionAccess: true, roles: { select: { role: { select: { name: true } } } } },
  });
  const isAdmin = Boolean(user?.roles.some(({ role }) => role.name === adminRoleName));
  const sections = isAdmin ? [...staffAccessKeys] : (user?.sectionAccess ?? []).filter(isStaffAccessKey);
  if (!isAdmin && sections.includes("staff-create") && !sections.includes("settings")) sections.push("settings");
  return { isAdmin, sections };
}

export function redirectToAllowedSection(access: StaffAccess): never {
  const href = firstAllowedHref(access.sections);
  if (!href) redirect("/login?error=access");
  redirect(`${href}?access=denied`);
}

export async function requireSectionAccess(section: StaffAccessKey) {
  const session = await requirePrototypeSession();
  const access = await getStaffAccess(session.userId);
  if (!access.sections.includes(section)) redirectToAllowedSection(access);
  return session;
}

export async function clearPrototypeSession() {
  (await cookies()).delete(cookieName);
}
