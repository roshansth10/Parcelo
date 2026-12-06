"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Edit,
  KeyRound,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import type { Role } from "@prisma/client";
import type { listEmployees } from "@/server/services/employees";
import {
  createEmployeeAction,
  resetEmployeePasswordAction,
  updateEmployeeAction,
  updateEmployeePermissionsAction,
} from "@/server/actions/employees";
import {
  PERMISSION_LABELS,
  ROLE_LABELS,
  ROLE_PERMISSIONS,
  TENANT_ASSIGNABLE_PERMISSIONS,
} from "@/server/rbac/permissions";
import { PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { DateText } from "@/components/app/money-date";
import { EmptyState } from "@/components/app/empty-state";
import { FormField } from "@/components/app/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type EmployeeRow = Awaited<ReturnType<typeof listEmployees>>[number];

const TENANT_ROLES = [
  "COMPANY_ADMIN",
  "BRANCH_MANAGER",
  "BOOKING_STAFF",
  "DISPATCH_STAFF",
  "DELIVERY_AGENT",
  "ACCOUNTANT",
] as const;

export function EmployeesClient({
  employees,
  branches,
  currentUserId,
  canManage,
  timezone,
  dateFormat,
}: {
  employees: EmployeeRow[];
  branches: Array<{ id: string; name: string; code: string }>;
  currentUserId: string;
  canManage: boolean;
  timezone: string;
  dateFormat: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [q, setQ] = React.useState(searchParams.get("q") ?? "");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editTarget, setEditTarget] = React.useState<EmployeeRow | null>(null);
  const [pwTarget, setPwTarget] = React.useState<EmployeeRow | null>(null);
  const [permTarget, setPermTarget] = React.useState<EmployeeRow | null>(null);
  const [saving, setSaving] = React.useState(false);

  // Create/edit form fields
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [jobTitle, setJobTitle] = React.useState("");
  const [role, setRole] = React.useState<(typeof TENANT_ROLES)[number]>("BOOKING_STAFF");
  const [branchId, setBranchId] = React.useState("");
  const [status, setStatus] = React.useState<"ACTIVE" | "INACTIVE">("ACTIVE");
  const [tempPassword, setTempPassword] = React.useState("");

  // Permission override sets
  const [extraPerms, setExtraPerms] = React.useState<Set<string>>(new Set());
  const [revokedPerms, setRevokedPerms] = React.useState<Set<string>>(
    new Set()
  );

  const pushFilter = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (!v || v === "ALL") next.delete(k);
      else next.set(k, v);
    }
    router.push(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const openCreate = () => {
    setName("");
    setEmail("");
    setPhone("");
    setJobTitle("");
    setRole("BOOKING_STAFF");
    setBranchId(branches[0]?.id ?? "");
    setTempPassword("");
    setCreateOpen(true);
  };

  const openEdit = (u: EmployeeRow) => {
    setEditTarget(u);
    setName(u.name);
    setPhone(u.phone ?? "");
    setJobTitle(u.jobTitle ?? "");
    setRole(u.role as (typeof TENANT_ROLES)[number]);
    setBranchId(u.branchId ?? "");
    setStatus(u.status);
  };

  const openPermissions = (u: EmployeeRow) => {
    setPermTarget(u);
    setExtraPerms(new Set(u.extraPermissions));
    setRevokedPerms(new Set(u.revokedPermissions));
  };

  const handleCreate = async () => {
    setSaving(true);
    const res = await createEmployeeAction({
      name,
      email,
      phone,
      jobTitle,
      role,
      branchId: branchId || null,
      password: tempPassword,
      mustChangePassword: true,
    });
    setSaving(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Employee created");
    setCreateOpen(false);
    router.refresh();
  };

  const handleUpdate = async () => {
    if (!editTarget) return;
    setSaving(true);
    const res = await updateEmployeeAction({
      id: editTarget.id,
      name,
      phone,
      jobTitle,
      role,
      branchId: branchId || null,
      status,
    });
    setSaving(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Employee updated");
    setEditTarget(null);
    router.refresh();
  };

  const handleResetPw = async () => {
    if (!pwTarget) return;
    setSaving(true);
    const res = await resetEmployeePasswordAction({
      id: pwTarget.id,
      newPassword: tempPassword,
      mustChangePassword: true,
    });
    setSaving(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Password reset and active sessions revoked");
    setPwTarget(null);
    setTempPassword("");
  };

  const handleSavePerms = async () => {
    if (!permTarget) return;
    setSaving(true);
    const res = await updateEmployeePermissionsAction({
      id: permTarget.id,
      extraPermissions: Array.from(extraPerms),
      revokedPermissions: Array.from(revokedPerms),
    });
    setSaving(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Permission overrides updated");
    setPermTarget(null);
    router.refresh();
  };

  const togglePermForUser = (perm: string, roleHasByDefault: boolean) => {
    const nextExtra = new Set(extraPerms);
    const nextRevoked = new Set(revokedPerms);

    if (roleHasByDefault) {
      if (nextRevoked.has(perm)) nextRevoked.delete(perm);
      else nextRevoked.add(perm);
      nextExtra.delete(perm);
    } else {
      if (nextExtra.has(perm)) nextExtra.delete(perm);
      else nextExtra.add(perm);
      nextRevoked.delete(perm);
    }
    setExtraPerms(nextExtra);
    setRevokedPerms(nextRevoked);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Employees & Permissions"
        description="Manage staff accounts, branch assignments, delivery agents, and granular permission overrides."
        actions={
          canManage ? (
            <Button size="sm" onClick={openCreate}>
              <Plus className="mr-1.5 size-4" />
              Add Employee
            </Button>
          ) : null
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            pushFilter({ q: q || null });
          }}
          className="relative w-full sm:w-72"
        >
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name, email, phone..."
            className="h-9 pl-8 text-xs"
          />
        </form>

        <Select
          value={searchParams.get("role") ?? "ALL"}
          onValueChange={(v) => pushFilter({ role: v })}
        >
          <SelectTrigger className="h-9 w-44 text-xs">
            <SelectValue placeholder="Role" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Roles</SelectItem>
            {TENANT_ROLES.map((r) => (
              <SelectItem key={r} value={r}>
                {ROLE_LABELS[r]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={searchParams.get("branchId") ?? "ALL"}
          onValueChange={(v) => pushFilter({ branchId: v })}
        >
          <SelectTrigger className="h-9 w-40 text-xs">
            <SelectValue placeholder="Branch" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Branches</SelectItem>
            {branches.map((b) => (
              <SelectItem key={b.id} value={b.id}>
                {b.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {employees.length === 0 ? (
        <EmptyState
          icon={UserCheck}
          title="No employees found"
          description="Adjust your filters or add a team member."
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-2.5 md:hidden">
            {employees.map((u) => (
              <div
                key={u.id}
                className="space-y-2 rounded-lg border border-border bg-card p-3.5 shadow-xs"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-semibold">{u.name}</p>
                    <p className="font-mono text-xs text-muted-foreground">
                      {u.email}
                    </p>
                  </div>
                  <StatusBadge status={u.status} />
                </div>
                <p className="text-xs text-muted-foreground">
                  {ROLE_LABELS[u.role]} · {u.branchName ?? "All Branches"}
                </p>
                {canManage ? (
                  <div className="flex flex-wrap justify-end gap-1.5 pt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => openEdit(u)}
                    >
                      Edit
                    </Button>
                    {u.id !== currentUserId ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => openPermissions(u)}
                      >
                        Permissions
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ))}
          </div>

          <div className="hidden overflow-x-auto rounded-lg border border-border bg-card shadow-xs md:block">
            <Table className="text-[13px]">
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead className="pl-4">Employee</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Branch</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Last Login</TableHead>
                  {canManage ? (
                    <TableHead className="pr-4 text-right">Actions</TableHead>
                  ) : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {employees.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell className="pl-4">
                      <p className="font-medium">{u.name}</p>
                      <p className="font-mono text-xs text-muted-foreground">
                        {u.email}
                      </p>
                    </TableCell>
                    <TableCell>
                      <span className="font-medium">{ROLE_LABELS[u.role]}</span>
                      {u.extraPermissions.length > 0 ||
                      u.revokedPermissions.length > 0 ? (
                        <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          Custom
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-xs">
                      {u.branchName ?? "All Branches"}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={u.status} />
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      <DateText
                        value={u.lastLoginAt}
                        timezone={timezone}
                        dateFormat={dateFormat}
                        withTime
                      />
                    </TableCell>
                    {canManage ? (
                      <TableCell className="pr-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => openEdit(u)}
                          >
                            <Edit className="mr-1 size-3.5" />
                            Edit
                          </Button>
                          {u.id !== currentUserId ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              onClick={() => openPermissions(u)}
                            >
                              <ShieldCheck className="mr-1 size-3.5" />
                              Perms
                            </Button>
                          ) : null}
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => {
                              setPwTarget(u);
                              setTempPassword("");
                            }}
                          >
                            <KeyRound className="mr-1 size-3.5" />
                            Reset PW
                          </Button>
                        </div>
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      {/* Create Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Employee Account</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 py-2 sm:grid-cols-2">
            <FormField label="Full Name" required>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </FormField>
            <FormField label="Email" required>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </FormField>
            <FormField label="Role" required>
              <Select
                value={role}
                onValueChange={(v) => setRole(v as (typeof TENANT_ROLES)[number])}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TENANT_ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Assigned Branch">
              <Select
                value={branchId || "NONE"}
                onValueChange={(v) => setBranchId(v === "NONE" ? "" : v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="All branches" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">Unassigned / Global</SelectItem>
                  {branches.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Phone">
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </FormField>
            <FormField label="Job Title">
              <Input
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
              />
            </FormField>
            <FormField
              label="Temporary Password (min 8 chars)"
              required
              className="sm:col-span-2"
            >
              <Input
                type="password"
                value={tempPassword}
                onChange={(e) => setTempPassword(e.target.value)}
              />
            </FormField>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleCreate}
              disabled={
                saving ||
                !name.trim() ||
                !email.trim() ||
                tempPassword.length < 8
              }
            >
              {saving ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : null}
              Create Employee
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog
        open={Boolean(editTarget)}
        onOpenChange={(o) => !o && setEditTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit {editTarget?.name}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 py-2 sm:grid-cols-2">
            <FormField label="Full Name" required>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </FormField>
            <FormField label="Phone">
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </FormField>
            <FormField label="Role" required>
              <Select
                value={role}
                disabled={editTarget?.id === currentUserId}
                onValueChange={(v) => setRole(v as (typeof TENANT_ROLES)[number])}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TENANT_ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Branch">
              <Select
                value={branchId || "NONE"}
                onValueChange={(v) => setBranchId(v === "NONE" ? "" : v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">Unassigned / Global</SelectItem>
                  {branches.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Status" className="sm:col-span-2">
              <Select
                value={status}
                disabled={editTarget?.id === currentUserId}
                onValueChange={(v) => setStatus(v as "ACTIVE" | "INACTIVE")}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ACTIVE">Active</SelectItem>
                  <SelectItem value="INACTIVE">
                    Inactive (Revokes all sessions)
                  </SelectItem>
                </SelectContent>
              </Select>
            </FormField>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button onClick={handleUpdate} disabled={saving}>
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reset Password Dialog */}
      <Dialog
        open={Boolean(pwTarget)}
        onOpenChange={(o) => !o && setPwTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset Password — {pwTarget?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <FormField label="New Temporary Password" required>
              <Input
                type="password"
                value={tempPassword}
                onChange={(e) => setTempPassword(e.target.value)}
              />
            </FormField>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPwTarget(null)}>
              Cancel
            </Button>
            <Button
              onClick={handleResetPw}
              disabled={saving || tempPassword.length < 8}
            >
              Reset Password
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Permission Overrides Dialog */}
      <Dialog
        open={Boolean(permTarget)}
        onOpenChange={(o) => !o && setPermTarget(null)}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Permission Overrides — {permTarget?.name}
            </DialogTitle>
          </DialogHeader>
          {permTarget ? (
            <div className="max-h-96 space-y-1.5 overflow-y-auto py-2 pr-1">
              {TENANT_ASSIGNABLE_PERMISSIONS.map((perm) => {
                const roleDefault = (
                  ROLE_PERMISSIONS[permTarget.role as Role] ?? []
                ).includes(perm);
                const enabled = roleDefault
                  ? !revokedPerms.has(perm)
                  : extraPerms.has(perm);
                return (
                  <label
                    key={perm}
                    className="flex cursor-pointer items-center justify-between rounded border border-border px-3 py-2 text-xs hover:bg-muted/40"
                  >
                    <div>
                      <p className="font-medium text-foreground">
                        {PERMISSION_LABELS[perm]}
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {perm}{" "}
                        {roleDefault ? "(Role default)" : "(Not in base role)"}
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={() => togglePermForUser(perm, roleDefault)}
                      className="size-4 accent-primary"
                    />
                  </label>
                );
              })}
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPermTarget(null)}>
              Cancel
            </Button>
            <Button onClick={handleSavePerms} disabled={saving}>
              Save Permissions
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
