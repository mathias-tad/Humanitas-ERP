import { useState, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadMore } from "@/components/platform/InfiniteList";
import { PageHeader } from "@/components/design-system/PageHeader";
import { BarcodeScanDialog } from "@/components/platform/BarcodeScanDialog";
import { AddGpsDeviceDialog } from "./AddGpsDeviceDialog";
import {
  useGpsDevices,
  useUnclaimedDevices,
  useClaimDevice,
  useAuthorizeDevice,
  useRevokeDevice,
  useBindDevice,
  useUnbindDevice,
  useDeleteDevice,
  useFleetSocket,
  fleetKeys,
  type DeviceStage,
  type GpsDevice,
  type UnclaimedDevice,
} from "@/hooks/useFleet";
import { toast } from "sonner";
import {
  Radio,
  Camera,
  Wifi,
  WifiOff,
  ShieldCheck,
  ShieldAlert,
  Link2,
  Unlink,
  Loader2,
  Server,
  Trash2,
  Plus,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";

type DeviceTab = "unclaimed" | "pending" | "authorized" | "unbound";

function validateDeviceId(imei: string): boolean {
  // Accept 15-digit IMEI or PHONE-... ids
  if (/^PHONE-/.test(imei)) return true;
  return /^\d{15}$/.test(imei);
}

export default function GpsDevicesPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<DeviceTab>("unclaimed");
  const [claimOpen, setClaimOpen] = useState(false);
  const [claimImei, setClaimImei] = useState("");
  const [scanOpen, setScanOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [bindOpen, setBindOpen] = useState(false);
  const [bindDeviceId, setBindDeviceId] = useState<string | null>(null);
  const [bindVehicleId, setBindVehicleId] = useState("");

  // Unclaimed devices (not paged, masked IMEIs)
  const unclaimed = useUnclaimedDevices();

  // Managed devices (paged by stage)
  const stageMap: Record<DeviceTab, DeviceStage | undefined> = {
    unclaimed: undefined,
    pending: 'pending',
    authorized: 'authorized',
    unbound: 'unbound',
  };
  const managedStage = stageMap[activeTab];
  const managed = useGpsDevices(managedStage ?? 'pending');

  const claimMut = useClaimDevice();
  const authorizeMut = useAuthorizeDevice();
  const revokeMut = useRevokeDevice();
  const bindMut = useBindDevice();
  const unbindMut = useUnbindDevice();
  const deleteMut = useDeleteDevice();

  // WebSocket: subscribe to unclaimed room when on the unclaimed tab
  const fleetSocket = useFleetSocket({
    onDeviceDetected: () => {
      queryClient.invalidateQueries({ queryKey: fleetKeys.unclaimed() });
    },
    onDeviceClaimed: () => {
      queryClient.invalidateQueries({ queryKey: fleetKeys.unclaimed() });
      queryClient.invalidateQueries({ queryKey: ['fleet', 'devices'] });
    },
    onDeviceStatus: () => {
      queryClient.invalidateQueries({ queryKey: ['fleet', 'devices'] });
    },
    onDeviceAuthorized: () => {
      queryClient.invalidateQueries({ queryKey: ['fleet', 'devices'] });
    },
    onDeviceRevoked: () => {
      queryClient.invalidateQueries({ queryKey: ['fleet', 'devices'] });
    },
    onDeviceBound: () => {
      queryClient.invalidateQueries({ queryKey: ['fleet', 'devices'] });
    },
  });

  useEffect(() => {
    if (activeTab === 'unclaimed') {
      fleetSocket.emit('subscribe_unclaimed');
    }
    return () => {
      fleetSocket.emit('unsubscribe_unclaimed');
    };
  }, [activeTab, fleetSocket]);

  const handleClaim = () => {
    const cleaned = claimImei.trim();
    if (!validateDeviceId(cleaned)) {
      toast.error("Enter the full 15-digit IMEI or the device ID the phone app shows.");
      return;
    }
    claimMut.mutate(
      cleaned,
      {
        onSuccess: () => {
          toast.success("Device claimed successfully");
          setClaimOpen(false);
          setClaimImei("");
        },
        onError: () => toast.error("Failed to claim device"),
      }
    );
  };

  const handleAuthorize = (id: string) => {
    authorizeMut.mutate(id, {
      onSuccess: () => toast.success("Device authorized"),
      onError: () => toast.error("Failed to authorize device"),
    });
  };

  const handleRevoke = (id: string) => {
    revokeMut.mutate(id, {
      onSuccess: () => toast.success("Device authorization revoked"),
      onError: () => toast.error("Failed to revoke device"),
    });
  };

  const handleBind = () => {
    if (!bindDeviceId || !bindVehicleId.trim()) {
      toast.error("Please select a vehicle");
      return;
    }
    bindMut.mutate(
      { deviceId: bindDeviceId, vehicleId: bindVehicleId },
      {
        onSuccess: () => {
          toast.success("Device bound to vehicle");
          setBindOpen(false);
          setBindDeviceId(null);
          setBindVehicleId("");
        },
        onError: () => toast.error("Failed to bind device"),
      }
    );
  };

  const handleUnbind = (deviceId: string) => {
    unbindMut.mutate(deviceId, {
      onSuccess: () => toast.success("Device unbound from vehicle"),
      onError: () => toast.error("Failed to unbind device"),
    });
  };

  const handleDelete = (deviceId: string) => {
    deleteMut.mutate(deviceId, {
      onSuccess: () => toast.success("Device deleted"),
      onError: () => toast.error("Failed to delete device"),
    });
  };

  const handleScanDetected = (code: string) => {
    setClaimImei(code.trim());
    setScanOpen(false);
  };

  return (
    <div className="p-4 md:p-6 space-y-4">
      <PageHeader
        title="GPS Devices"
        description="Manage GPS tracking devices for your fleet"
        actions={
          hasPermission("create_gps_devices") ? (
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setAddOpen(true)} title="Add a GPS device by hand before it connects">
                <Plus className="mr-1.5 h-4 w-4" /> Add Device
              </Button>
              <Button size="sm" onClick={() => { setClaimImei(""); setClaimOpen(true); }} title="Claim a new GPS device by IMEI">
                <Radio className="mr-1.5 h-4 w-4" /> Claim Device
              </Button>
            </div>
          ) : undefined
        }
      />

      {/* Server info card */}
      <Card className="border-dashed">
        <CardHeader className="pb-2 pt-3 px-4">
          <CardTitle className="text-sm flex items-center gap-2">
            <Server className="h-4 w-4 text-muted-foreground" />
            GPS Gateway
          </CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-3">
          <p className="text-xs text-muted-foreground">
            Trackers of every model (Teltonika, Concox/GT06, Coban, SinoTrack, Queclink, Meitrack, Ruptela, JT808 and 200+ more) send to this server's public IP on the port of their model; Add Device shows the port. A tracker that connects before it is added appears in Unclaimed.
          </p>
        </CardContent>
      </Card>

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as DeviceTab)}>
        <TabsList>
          <TabsTrigger value="unclaimed" className="text-sm">Unclaimed</TabsTrigger>
          <TabsTrigger value="pending" className="text-sm">Pending</TabsTrigger>
          <TabsTrigger value="authorized" className="text-sm">Authorized</TabsTrigger>
          <TabsTrigger value="unbound" className="text-sm">Unbound</TabsTrigger>
        </TabsList>

        {/* Unclaimed tab: not paged, masked IMEIs */}
        <TabsContent value="unclaimed" className="mt-3">
          <UnclaimedTable
            data={unclaimed.data ?? []}
            isLoading={unclaimed.isLoading}
            isError={unclaimed.isError}
            onClaim={() => { setClaimImei(""); setClaimOpen(true); }}
            canClaim={hasPermission("create_gps_devices")}
          />
        </TabsContent>

        {/* Managed device tabs: paged */}
        <TabsContent value="pending" className="mt-3">
          <ManagedDeviceTable
            stage="pending"
            managed={managed}
            onAuthorize={handleAuthorize}
            onRevoke={handleRevoke}
            onBind={(id) => { setBindDeviceId(id); setBindOpen(true); }}
            onUnbind={handleUnbind}
            onDelete={handleDelete}
            hasPermission={hasPermission}
          />
        </TabsContent>

        <TabsContent value="authorized" className="mt-3">
          <ManagedDeviceTable
            stage="authorized"
            managed={managed}
            onAuthorize={handleAuthorize}
            onRevoke={handleRevoke}
            onBind={(id) => { setBindDeviceId(id); setBindOpen(true); }}
            onUnbind={handleUnbind}
            onDelete={handleDelete}
            hasPermission={hasPermission}
          />
        </TabsContent>

        <TabsContent value="unbound" className="mt-3">
          <ManagedDeviceTable
            stage="unbound"
            managed={managed}
            onAuthorize={handleAuthorize}
            onRevoke={handleRevoke}
            onBind={(id) => { setBindDeviceId(id); setBindOpen(true); }}
            onUnbind={handleUnbind}
            onDelete={handleDelete}
            hasPermission={hasPermission}
          />
        </TabsContent>
      </Tabs>

      {/* Claim dialog */}
      <Dialog open={claimOpen} onOpenChange={setClaimOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Claim GPS Device</DialogTitle>
            <DialogDescription>Enter or scan the 15-digit IMEI (or the device ID the phone app shows) to claim a device.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="imei-input" className="text-sm">IMEI / Device ID</Label>
              <div className="flex gap-2 mt-1">
                <Input
                  id="imei-input"
                  value={claimImei}
                  onChange={(e) => setClaimImei(e.target.value)}
                  placeholder="Enter 15-digit IMEI or PHONE-..."
                  className="text-sm"
                  data-barcode-input
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setScanOpen(true)}
                  aria-label="Scan IMEI barcode"
                >
                  <Camera className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setClaimOpen(false)}>Cancel</Button>
            <Button
              size="sm"
              onClick={handleClaim}
              disabled={claimMut.isPending || !claimImei.trim()}
            >
              {claimMut.isPending && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
              Claim
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AddGpsDeviceDialog open={addOpen} onOpenChange={setAddOpen} canAuthorize={hasPermission("authorize_gps_devices")} />

      {/* Barcode scan dialog */}
      <BarcodeScanDialog
        open={scanOpen}
        onOpenChange={setScanOpen}
        onDetected={handleScanDetected}
        title="Scan IMEI Barcode"
        description="Point the camera at the IMEI barcode on the GPS device."
      />

      {/* Bind dialog */}
      <Dialog open={bindOpen} onOpenChange={setBindOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Bind to Vehicle</DialogTitle>
            <DialogDescription>Enter the vehicle ID to bind this device.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="vehicle-id-input" className="text-sm">Vehicle ID</Label>
              <Input
                id="vehicle-id-input"
                value={bindVehicleId}
                onChange={(e) => setBindVehicleId(e.target.value)}
                placeholder="Enter vehicle ID"
                className="text-sm mt-1"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setBindOpen(false)}>Cancel</Button>
            <Button
              size="sm"
              onClick={handleBind}
              disabled={bindMut.isPending || !bindVehicleId.trim()}
            >
              {bindMut.isPending && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
              Bind
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── Unclaimed device table ───────────────────────────────────────────────

function UnclaimedTable({ data, isLoading, isError, onClaim, canClaim }: {
  data: UnclaimedDevice[];
  isLoading: boolean;
  isError: boolean;
  onClaim: () => void;
  canClaim: boolean;
}) {
  if (isLoading) {
    return <div className="flex items-center justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }
  if (isError) {
    return <p className="text-sm text-destructive py-8 text-center">Failed to load unclaimed devices.</p>;
  }
  if (!data.length) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        <Radio className="h-8 w-8 mx-auto mb-2 opacity-40" />
        <p className="text-sm">No unclaimed devices detected yet</p>
        <p className="text-xs mt-1">Devices will appear here when they first connect to the gateway</p>
      </div>
    );
  }

  return (
    <>
      <Table>
        <TableHeader className="erp-table-header">
          <TableRow>
            <TableHead className="text-xs">IMEI (masked)</TableHead>
            <TableHead className="text-xs">Protocol</TableHead>
            <TableHead className="text-xs">First Seen</TableHead>
            <TableHead className="text-xs">Last Seen</TableHead>
            <TableHead className="text-xs">Status</TableHead>
            <TableHead className="text-xs">Messages</TableHead>
            {canClaim && <TableHead className="text-xs w-[100px]">Actions</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.map((d, i) => (
            <TableRow key={`${d.imei_masked}-${i}`} className="erp-table-row">
              <TableCell className="text-sm font-mono">{d.imei_masked}</TableCell>
              <TableCell className="text-sm">{d.protocol}</TableCell>
              <TableCell className="text-sm text-muted-foreground">
                {formatDistanceToNow(new Date(d.first_seen), { addSuffix: true })}
              </TableCell>
              <TableCell className="text-sm text-muted-foreground">
                {formatDistanceToNow(new Date(d.last_seen), { addSuffix: true })}
              </TableCell>
              <TableCell>
                {d.online ? (
                  <span className="inline-flex items-center gap-1 text-xs text-success-foreground">
                    <Wifi className="h-3 w-3" /> Online
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <WifiOff className="h-3 w-3" /> Offline
                  </span>
                )}
              </TableCell>
              <TableCell className="text-sm">{d.messages}</TableCell>
              {canClaim && (
                <TableCell>
                  <Button size="sm" variant="outline" onClick={onClaim} title="Claim a device by entering its full IMEI">
                    Claim
                  </Button>
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div className="flex items-center justify-center py-3 text-xs text-muted-foreground">
        Showing {data.length} unclaimed device{data.length !== 1 ? "s" : ""}
      </div>
    </>
  );
}

// ── Managed device table (paged) ─────────────────────────────────────────

interface ManagedDeviceTableProps {
  stage: DeviceStage;
  managed: ReturnType<typeof useGpsDevices>;
  onAuthorize: (id: string) => void;
  onRevoke: (id: string) => void;
  onBind: (id: string) => void;
  onUnbind: (id: string) => void;
  onDelete: (id: string) => void;
  hasPermission: (p: string) => boolean;
}

function ManagedDeviceTable({ stage, managed, onAuthorize, onRevoke, onBind, onUnbind, onDelete, hasPermission: hasPerm }: ManagedDeviceTableProps) {
  const { rows, total, isLoading, isError, hasNextPage, isFetchingNextPage, fetchNextPage } = managed;

  if (isLoading) {
    return <div className="flex items-center justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }
  if (isError) {
    return <p className="text-sm text-destructive py-8 text-center">Failed to load devices.</p>;
  }
  if (!rows.length) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        <Radio className="h-8 w-8 mx-auto mb-2 opacity-40" />
        <p className="text-sm">No {stage} devices</p>
      </div>
    );
  }

  return (
    <>
      <Table>
        <TableHeader className="erp-table-header">
          <TableRow>
            <TableHead className="text-xs">IMEI</TableHead>
            <TableHead className="text-xs">Protocol</TableHead>
            <TableHead className="text-xs">Model</TableHead>
            {stage === 'authorized' && <TableHead className="text-xs">Vehicle</TableHead>}
            <TableHead className="text-xs">Status</TableHead>
            <TableHead className="text-xs">Last Message</TableHead>
            <TableHead className="text-xs w-[150px]">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((d: GpsDevice) => (
            <TableRow key={d.id} className="erp-table-row">
              <TableCell className="text-sm font-mono">{d.imei}</TableCell>
              <TableCell className="text-sm">{d.protocol || "—"}</TableCell>
              <TableCell className="text-sm">{d.model || "—"}</TableCell>
              {stage === 'authorized' && (
                <TableCell className="text-sm">
                  {d.vehicle_plate ? (
                    <Badge variant="outline" className="text-xs">{d.vehicle_plate}</Badge>
                  ) : (
                    <span className="text-muted-foreground">Unbound</span>
                  )}
                </TableCell>
              )}
              <TableCell>
                {d.online ? (
                  <span className="inline-flex items-center gap-1 text-xs text-success-foreground">
                    <Wifi className="h-3 w-3" /> Online
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <WifiOff className="h-3 w-3" /> Offline
                  </span>
                )}
              </TableCell>
              <TableCell className="text-xs text-muted-foreground">
                {d.last_message_at
                  ? formatDistanceToNow(new Date(d.last_message_at), { addSuffix: true })
                  : "Never"}
              </TableCell>
              <TableCell>
                <div className="flex gap-1">
                  {stage === 'pending' && hasPerm("authorize_gps_devices") && (
                    <Button size="sm" onClick={() => onAuthorize(d.id)} title="Authorize this device">
                      <ShieldCheck className="mr-1 h-3 w-3" /> Authorize
                    </Button>
                  )}
                  {stage === 'authorized' && !d.vehicle_id && hasPerm("edit_gps_devices") && (
                    <Button size="sm" variant="outline" onClick={() => onBind(d.id)} title="Bind device to a vehicle">
                      <Link2 className="mr-1 h-3 w-3" /> Bind
                    </Button>
                  )}
                  {stage === 'authorized' && d.vehicle_id && hasPerm("edit_gps_devices") && (
                    <Button size="sm" variant="ghost" onClick={() => onUnbind(d.id)} title="Unbind device from vehicle">
                      <Unlink className="h-3 w-3" />
                    </Button>
                  )}
                  {stage === 'authorized' && hasPerm("authorize_gps_devices") && (
                    <Button size="sm" variant="ghost" onClick={() => onRevoke(d.id)} title="Revoke device authorization">
                      <ShieldAlert className="h-3 w-3" />
                    </Button>
                  )}
                  {(stage === 'unbound') && hasPerm("edit_gps_devices") && (
                    <Button size="sm" variant="outline" onClick={() => onBind(d.id)} title="Bind device to a vehicle">
                      <Link2 className="mr-1 h-3 w-3" /> Bind
                    </Button>
                  )}
                  {hasPerm("delete_gps_devices") && (
                    <Button size="sm" variant="ghost" onClick={() => onDelete(d.id)} title="Delete this device">
                      <Trash2 className="h-3 w-3 text-destructive" />
                    </Button>
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <LoadMore
        hasNextPage={!!hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        fetchNextPage={fetchNextPage}
        loaded={rows.length}
        total={total}
        noun="devices"
      />
    </>
  );
}
