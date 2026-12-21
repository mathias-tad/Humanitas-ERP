import { useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  Briefcase,
  CreditCard,
  Download,
  Fingerprint,
  Hand,
  IdCard,
  Loader2,
  Mail,
  Paperclip,
  Pencil,
  Phone,
  ScanFace,
  Send,
  ShieldCheck,
  User as UserIcon,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/design-system/PageHeader";
import { UserModal } from "@/components/users/UserModal";
import { API_BASE_URL, getUploadUrl } from "@/config/api.config";
import { useAuth, getAuthHeaders } from "@/context/AuthContext";
import { useRoles } from "@/hooks/useUsers";
import { formatBoth } from "@/lib/dualCalendar";
import { useCalendarPreference } from "@/lib/calendarPreference";
import { cleanBiometricId, enrollmentMethods, terminalTemplatesLine, type BiometricStatus, type EnrollmentKey, type TerminalTemplates } from "@/lib/employeeBiometrics";
import { kindsLabel, type BiometricKind } from "@/lib/terminalBiometrics";
import { ShareTemplatesDialog } from "@/components/devices/ShareTemplatesDialog";
import { deviceSyncLabel } from "@/lib/deviceSyncQueue";
import { useDeviceSyncEvents } from "@/hooks/useDeviceSyncEvents";

/**
 * Employee detail (opened from Employees): everything about one employee, by category, with the
 * biometric section showing the Biometric ID and whether a fingerprint, palm, face or card is
 * registered on the terminals.
 */

type Employee = Record<string, any> & { id: string; full_name: string; email: string; is_active: boolean };

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { credentials: "include", headers: getAuthHeaders() });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.message || `Request failed (${res.status})`);
  }
  const data = await res.json();
  return (data?.data ?? data) as T;
}

async function patchEmployee(id: string, body: Record<string, unknown>) {
  const res = await fetch(`${API_BASE_URL}/users/${id}`, {
    method: "PATCH",
    credentials: "include",
    headers: { ...(getAuthHeaders() as Record<string, string>), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(Array.isArray(err?.message) ? err.message.join(", ") : err?.message || "Could not save the employee");
  }
  return res.json();
}

const METHOD_ICONS: Record<EnrollmentKey, typeof Fingerprint> = {
  fingerprint: Fingerprint,
  palm: Hand,
  face: ScanFace,
  card: CreditCard,
};

const label = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));
const words = (v: unknown) => (v ? String(v).replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "—");

function Field({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-0.5">
      <p className="text-xs font-medium text-muted-foreground">{title}</p>
      <div className="text-sm text-foreground break-words">{children}</div>
    </div>
  );
}

function Section({ title, icon: Icon, children }: { title: string; icon: typeof UserIcon; children: ReactNode }) {
  return (
    <Card>
      <CardHeader className="py-3 border-b">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <Icon className="h-4 w-4 text-primary" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="py-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">{children}</CardContent>
    </Card>
  );
}

export default function EmployeeDetailPage() {
  const { id = "" } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const calendar = useCalendarPreference();
  const { data: roles = [] } = useRoles();

  const canEdit = hasPermission("edit_users");
  const canSeePay = hasPermission("view_payroll") || hasPermission("edit_payroll");
  const canSeeDocuments = hasPermission("view_user_attachments");

  const [editing, setEditing] = useState(false);
  const [pinDraft, setPinDraft] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const canSendTemplates = hasPermission("sync_devices") || hasPermission("manage_devices");

  const employeeQuery = useQuery<Employee>({
    queryKey: ["employee", id],
    queryFn: () => getJson<Employee>(`${API_BASE_URL}/users/${id}`),
    enabled: !!id,
  });
  const biometricQuery = useQuery<BiometricStatus>({
    queryKey: ["employee-biometrics", id],
    queryFn: () => getJson<BiometricStatus>(`${API_BASE_URL}/biometric-devices/users/${id}/biometric-status`),
    enabled: !!id,
  });
  const documentsQuery = useQuery<any[]>({
    queryKey: ["user-attachments", id],
    queryFn: () => getJson<any[]>(`${API_BASE_URL}/users/${id}/attachments`),
    enabled: !!id && canSeeDocuments,
  });

  // Live: a terminal accepting or refusing this employee updates the Biometrics tab at once.
  useDeviceSyncEvents((ev) => {
    if (ev.userIds.includes(id)) queryClient.invalidateQueries({ queryKey: ["employee-biometrics", id] });
  }, !!id);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["employee", id] });
    queryClient.invalidateQueries({ queryKey: ["employee-biometrics", id] });
    queryClient.invalidateQueries({ queryKey: ["users"] });
  };

  const saveMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => patchEmployee(id, body),
    onSuccess: () => {
      refresh();
      toast.success("Employee saved");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const date = (v: unknown) => {
    const f = v ? formatBoth(String(v).slice(0, 10), calendar) : null;
    return f ? (
      <span title={f.secondary}>{f.primary}</span>
    ) : (
      "—"
    );
  };

  if (employeeQuery.isLoading) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-4rem)]">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }
  if (employeeQuery.isError || !employeeQuery.data) {
    return (
      <div className="p-6 max-w-3xl mx-auto space-y-4">
        <p className="text-sm text-muted-foreground">{(employeeQuery.error as Error)?.message || "Employee not found"}</p>
        <Button variant="outline" size="sm" onClick={() => navigate("/employees")}>
          <ArrowLeft className="h-4 w-4" />
          Back to Employees
        </Button>
      </div>
    );
  }

  const e = employeeQuery.data;
  const bio = biometricQuery.data;
  const biometricId = bio?.biometricPin ?? e.biometric_pin ?? null;
  const methods = enrollmentMethods(bio ?? {
    hasFingerprint: e.has_fingerprint,
    hasFace: e.has_face,
    hasPalm: e.has_palm,
    hasCard: Boolean(e.card_number),
    cardNumber: e.card_number,
  });
  const devices = bio?.deviceRegistrations ?? [];
  const initials = (e.full_name || "?").split(" ").map((n: string) => n[0]).join("").slice(0, 2).toUpperCase();
  const address = [e.address, e.city, e.state, e.country, e.postal_code].filter(Boolean).join(", ");

  const savePin = () => {
    const pin = cleanBiometricId(pinDraft ?? "");
    if (!pin) {
      toast.error("Biometric ID must be a number of 1 to 9 digits");
      return;
    }
    saveMutation.mutate({ biometric_pin: pin }, { onSuccess: () => setPinDraft(null) });
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5 animate-fadeIn">
      <PageHeader
        title={e.full_name}
        description={[e.position, e.department].filter(Boolean).join(" · ") || "Employee"}
        breadcrumbs={[{ label: "Employees", href: "/employees" }, { label: e.full_name }]}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => navigate("/employees")}>
              <ArrowLeft className="h-4 w-4" />
              Employees
            </Button>
            {canEdit && (
              <Button size="sm" onClick={() => setEditing(true)}>
                <Pencil className="h-4 w-4" />
                Edit
              </Button>
            )}
          </div>
        }
      />

      {/* Header card */}
      <Card>
        <CardContent className="py-5 flex flex-col sm:flex-row sm:items-center gap-5">
          {e.avatar_url ? (
            <img src={getUploadUrl(e.avatar_url)} alt={e.full_name} className="w-20 h-20 rounded-full object-cover border border-border" />
          ) : (
            <div className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center text-2xl font-bold text-primary">{initials}</div>
          )}
          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-foreground">{e.full_name}</h2>
              <Badge variant="outline">{e.role_name || "No role"}</Badge>
              <Badge className={e.is_active ? "bg-success-surface text-success-foreground border border-success/20" : "bg-surface-2 text-muted-foreground border border-border"}>
                {e.is_active ? "Active" : "Inactive"}
              </Badge>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
              <span className="flex items-center gap-1.5"><Mail className="h-3.5 w-3.5" />{e.email}</span>
              {e.phone && <span className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5" />{e.phone}</span>}
              <span className="flex items-center gap-1.5"><IdCard className="h-3.5 w-3.5" />Biometric ID {label(biometricId)}</span>
            </div>
          </div>
          <div className="flex gap-1.5" aria-label="Registered biometrics">
            {methods.map((m) => {
              const Icon = METHOD_ICONS[m.key];
              return (
                <span
                  key={m.key}
                  title={`${m.label}: ${m.detail}`}
                  className={`h-8 w-8 rounded-md flex items-center justify-center border ${m.enrolled ? "bg-success-surface text-success-foreground border-success/20" : "bg-surface-2 text-muted-foreground/50 border-border"}`}
                >
                  <Icon className="h-4 w-4" />
                </span>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="work" className="space-y-4">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="work">Work</TabsTrigger>
          <TabsTrigger value="personal">Personal</TabsTrigger>
          {canSeePay && <TabsTrigger value="pay">Pay & Bank</TabsTrigger>}
          <TabsTrigger value="biometrics">Biometrics</TabsTrigger>
          {canSeeDocuments && <TabsTrigger value="documents">Documents</TabsTrigger>}
          <TabsTrigger value="account">Account</TabsTrigger>
        </TabsList>

        <TabsContent value="work" className="space-y-4">
          <Section title="Work information" icon={Briefcase}>
            <Field title="Position">{label(e.position)}</Field>
            <Field title="Department">{label(e.department)}</Field>
            <Field title="Role">{label(e.role_name)}</Field>
            <Field title="Employment type">{words(e.employment_type)}</Field>
            <Field title="Hire date">{date(e.hire_date)}</Field>
            <Field title="Biometric ID">{label(biometricId)}</Field>
          </Section>
          <Section title="Contact" icon={Phone}>
            <Field title="Work email">{label(e.email)}</Field>
            <Field title="Phone">{label(e.phone)}</Field>
            <Field title="Address">{address || "—"}</Field>
          </Section>
        </TabsContent>

        <TabsContent value="personal" className="space-y-4">
          <Section title="Personal information" icon={UserIcon}>
            <Field title="Date of birth">{date(e.birth_date)}</Field>
            <Field title="Gender">{words(e.gender)}</Field>
            <Field title="Marital status">{words(e.marital_status)}</Field>
            <Field title="Nationality">{label(e.nationality)}</Field>
            <Field title="National ID">{label(e.national_id)}</Field>
          </Section>
          <Section title="Emergency contact" icon={Phone}>
            <Field title="Name">{label(e.emergency_contact_name)}</Field>
            <Field title="Phone">{label(e.emergency_contact_phone)}</Field>
            <Field title="Relationship">{words(e.emergency_contact_relationship)}</Field>
          </Section>
        </TabsContent>

        {canSeePay && (
          <TabsContent value="pay" className="space-y-4">
            <Section title="Pay & bank" icon={CreditCard}>
              <Field title="Basic salary">{e.basic_salary !== null && e.basic_salary !== undefined ? Number(e.basic_salary).toLocaleString(undefined, { minimumFractionDigits: 2 }) : "—"}</Field>
              <Field title="TIN">{label(e.tin)}</Field>
              <Field title="Bank account">{label(e.account_number)}</Field>
              <Field title="Desert allowance">{e.desert_allowance_percent ? `${e.desert_allowance_percent}%` : "—"}</Field>
              <Field title="Hardship allowance">{e.hardship_allowance_percent ? `${e.hardship_allowance_percent}%` : "—"}</Field>
              <Field title="Transport allowance">{e.transport_allowance_percent ? `${e.transport_allowance_percent}%` : "—"}</Field>
            </Section>
          </TabsContent>
        )}

        <TabsContent value="biometrics" className="space-y-4">
          <Card>
            <CardHeader className="py-3 border-b">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <IdCard className="h-4 w-4 text-primary" />
                Biometric ID
              </CardTitle>
            </CardHeader>
            <CardContent className="py-4 space-y-2">
              {pinDraft === null ? (
                <div className="flex items-center gap-3">
                  <span className="text-2xl font-semibold font-mono">{label(biometricId)}</span>
                  {canEdit && (
                    <Button variant="outline" size="sm" onClick={() => setPinDraft(biometricId ?? "")}>
                      <Pencil className="h-4 w-4" />
                      Change
                    </Button>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    value={pinDraft}
                    onChange={(ev) => setPinDraft(ev.target.value.replace(/[^0-9]/g, "").slice(0, 9))}
                    inputMode="numeric"
                    className="w-40 h-8 font-mono"
                    aria-label="Biometric ID"
                    autoFocus
                  />
                  <Button size="sm" onClick={savePin} disabled={saveMutation.isPending}>
                    {saveMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                    Save
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setPinDraft(null)}>
                    Cancel
                  </Button>
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                The number this employee has on every biometric terminal. Given automatically when the employee is created and never
                reused. Change it only to match a number the employee already has on a terminal; terminals get the new number on the
                next Sync Users.
              </p>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {methods.map((m) => {
              const Icon = METHOD_ICONS[m.key];
              return (
                <Card key={m.key}>
                  <CardContent className="py-4 flex items-center gap-3">
                    <div className={`p-2 rounded-lg ${m.enrolled ? "bg-emerald-500/10 text-success-foreground" : "bg-surface-2 text-muted-foreground"}`}>
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{m.label}</p>
                      <p className={`text-xs ${m.enrolled ? "text-success-foreground" : "text-muted-foreground"}`}>{m.detail}</p>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <Card>
            <CardHeader className="py-3 border-b">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  Terminals
                </CardTitle>
                {canSendTemplates && methods.some((m) => m.enrolled && m.key !== "card") && (
                  <Button variant="outline" size="sm" onClick={() => setShareOpen(true)}>
                    <Send className="h-4 w-4" />
                    Send fingerprints & face
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Enrolled once, the fingerprints, face and palm go to every terminal of the employee's branch by themselves.
              </p>
            </CardHeader>
            <CardContent className="py-3">
              {biometricQuery.isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : devices.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Not on any device yet. Use Sync Users on the Devices page (its Queue shows what the device accepted), or the employee's first punch on an authorized device links them.
                </p>
              ) : (
                <div className="divide-y">
                  {devices.map((d: Record<string, any>) => (
                    <div key={String(d.id ?? d.device_id)} className="py-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                      <div>
                        <p className="font-medium">{label(d.device_name)}</p>
                        <p className="text-xs text-muted-foreground font-mono">SN {label(d.serial_number)} · ID {label(d.enrollment_number ?? d.device_user_id)}</p>
                        {Array.isArray(d.takes) && (
                          <p className="text-xs text-muted-foreground">Takes {String(kindsLabel(d.takes as BiometricKind[])).toLowerCase()}</p>
                        )}
                      </div>
                      <div className="text-right">
                        {(() => {
                          const st = deviceSyncLabel(d.sync_status);
                          const tone = st.tone === "ok" ? "bg-success-surface text-success-foreground border-success/20" : st.tone === "bad" ? "bg-destructive-surface text-destructive border-destructive/20" : "bg-warning-surface text-warning-foreground border-warning/20";
                          return <Badge variant="outline" className={tone}>{st.label}</Badge>;
                        })()}
                        {d.sync_error && <p className="text-xs text-destructive mt-0.5">{String(d.sync_error)}</p>}
                        {(() => {
                          const tpl = d.templates as TerminalTemplates | undefined;
                          const line = terminalTemplatesLine(tpl);
                          if (!line) return null;
                          const cls = line.tone === "ok" ? "text-success-foreground" : line.tone === "bad" ? "text-destructive" : "text-muted-foreground";
                          return (
                            <>
                              <p className={`text-xs mt-0.5 ${cls}`}>{line.text}</p>
                              {(tpl?.reasons ?? []).map((r) => <p key={r} className="text-xs text-muted-foreground">{r}</p>)}
                            </>
                          );
                        })()}
                        {d.sync_status === "synced" && d.last_synced_at && (
                          <p className="text-xs text-muted-foreground mt-0.5">{new Date(d.last_synced_at).toLocaleString()}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
          {shareOpen && (
            <ShareTemplatesDialog
              open={shareOpen}
              onClose={() => setShareOpen(false)}
              userId={id}
              employeeName={e.full_name}
              employeeBranchId={e.branch_id ?? null}
              onDone={() => queryClient.invalidateQueries({ queryKey: ["employee-biometrics", id] })}
            />
          )}
        </TabsContent>

        {canSeeDocuments && (
          <TabsContent value="documents">
            <Card>
              <CardHeader className="py-3 border-b">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <Paperclip className="h-4 w-4 text-primary" />
                  Documents
                </CardTitle>
              </CardHeader>
              <CardContent className="py-3">
                {documentsQuery.isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (documentsQuery.data ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">No documents. Add them from Employees → Attachments.</p>
                ) : (
                  <div className="divide-y">
                    {(documentsQuery.data ?? []).map((a) => (
                      <div key={a.id} className="py-2 flex items-center justify-between gap-3 text-sm">
                        <div className="min-w-0">
                          <p className="font-medium truncate">{a.original_name}</p>
                          <p className="text-xs text-muted-foreground">
                            {words(a.category)} · {(Number(a.file_size || 0) / 1024).toFixed(1)} KB
                          </p>
                        </div>
                        <a
                          href={`${API_BASE_URL.replace("/api/v1", "")}${a.file_path}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-2 rounded hover:bg-surface-1"
                          title="Download"
                          aria-label={`Download ${a.original_name}`}
                        >
                          <Download className="h-4 w-4" />
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}

        <TabsContent value="account">
          <Section title="Account" icon={ShieldCheck}>
            <Field title="Login email">{label(e.email)}</Field>
            <Field title="Password set">{e.is_password_set ? "Yes" : "Not yet (set-up link sent)"}</Field>
            <Field title="Last login">{e.last_login ? new Date(e.last_login).toLocaleString() : "Never"}</Field>
            <Field title="Created">{date(e.created_at)}</Field>
            <Field title="Status">{e.is_active ? "Active" : "Inactive"}</Field>
          </Section>
        </TabsContent>
      </Tabs>

      {canEdit && (
        <UserModal
          isOpen={editing}
          onClose={() => setEditing(false)}
          onSave={async (data: any) => {
            const { id: _ignored, ...body } = data ?? {};
            void _ignored;
            await saveMutation.mutateAsync(body);
            setEditing(false);
          }}
          user={e as any}
          roles={roles}
        />
      )}
    </div>
  );
}
