import crypto from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { verifyPassword } from "@/server/auth/password";
import { ConflictError } from "@/server/errors";
import { resolveEffectivePermissions } from "@/server/rbac/permissions";
import { companySignupSchema } from "@/lib/validators/auth";
import { registerCompany } from "@/server/services/companies";

const createdCompanyIds: string[] = [];

function signupInput() {
  const suffix = crypto.randomBytes(4).toString("hex");
  return companySignupSchema.parse({
    companyName: `Signup Test ${suffix}`,
    adminName: "Test Admin",
    email: `signup-${suffix}@test.local`,
    password: "StrongPassword123!",
    confirmPassword: "StrongPassword123!",
    country: "NP",
    city: "Kathmandu",
    address: "100 Test Road",
  });
}

describe("company signup", () => {
  afterAll(async () => {
    for (const companyId of createdCompanyIds) {
      await prisma.auditLog.deleteMany({ where: { companyId } });
      await prisma.shippingRate.deleteMany({ where: { companyId } });
      await prisma.serviceType.deleteMany({ where: { companyId } });
      await prisma.user.deleteMany({ where: { companyId } });
      await prisma.branch.deleteMany({ where: { companyId } });
      await prisma.companySettings.deleteMany({ where: { companyId } });
      await prisma.company.delete({ where: { id: companyId } });
    }
    await prisma.$disconnect();
  });

  it("creates a complete workspace and hashed Company Admin in one signup", async () => {
    const input = signupInput();
    const result = await registerCompany(input, { ip: "127.0.0.1" });
    createdCompanyIds.push(result.id);

    const company = await prisma.company.findUniqueOrThrow({
      where: { id: result.id },
      include: {
        settings: true,
        branches: true,
        users: true,
        serviceTypes: true,
        shippingRates: true,
      },
    });
    const admin = company.users[0];

    expect(company.slug).toBe(result.slug);
    expect(company.status).toBe("ACTIVE");
    expect(company.plan).toBe("STARTER");
    expect(company.settings).toMatchObject({
      currency: "NPR",
      timezone: "Asia/Kathmandu",
    });
    expect(company.branches).toHaveLength(1);
    expect(company.branches[0]).toMatchObject({
      name: "Kathmandu HQ",
      code: "HQ",
      isHub: true,
      managerId: admin.id,
    });
    expect(admin).toMatchObject({
      companyId: company.id,
      branchId: company.branches[0].id,
      role: "COMPANY_ADMIN",
      email: input.email,
      status: "ACTIVE",
    });
    expect(admin.passwordHash).not.toBe(input.password);
    expect(await verifyPassword(input.password, admin.passwordHash)).toBe(true);
    expect(
      resolveEffectivePermissions(admin.role).has("employee.manage")
    ).toBe(true);
    expect(company.serviceTypes).toHaveLength(4);
    expect(company.shippingRates).toHaveLength(4);
    expect(
      await prisma.auditLog.count({
        where: { companyId: company.id, action: "auth.signup" },
      })
    ).toBe(1);
  });

  it("rejects duplicate email addresses without creating a second workspace", async () => {
    const input = signupInput();
    const attempts = await Promise.allSettled([
      registerCompany(input, { ip: null }),
      registerCompany(input, { ip: null }),
    ]);
    const successes = attempts.flatMap((result) =>
      result.status === "fulfilled" ? [result.value] : []
    );
    const failures = attempts.filter((result) => result.status === "rejected");
    createdCompanyIds.push(...successes.map((result) => result.id));

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    if (failures[0]?.status === "rejected") {
      expect(failures[0].reason).toBeInstanceOf(ConflictError);
      expect(failures[0].reason.message).toContain("email is already registered");
    }
    expect(
      await prisma.company.count({
        where: { users: { some: { email: input.email } } },
      })
    ).toBe(1);
  });

  it("rejects mismatched password confirmation", () => {
    const input = signupInput();
    expect(() =>
      companySignupSchema.parse({
        ...input,
        confirmPassword: "DifferentPassword123!",
      })
    ).toThrow("Passwords do not match");
  });
});
