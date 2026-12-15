import { useState } from "react";
import { Camera, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { BarcodeScanDialog } from "@/components/platform/BarcodeScanDialog";
import { useAuthorizeDevice, useCreateGpsDevice } from "@/hooks/useFleet";
import { SIM_CARRIERS, TRACKER_MODELS, trackerModel, trackerTarget } from "./trackerModels";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The user may authorize devices: offer to authorize the new device at once. */
  canAuthorize: boolean;
}

/** IMEI from a scan or a typed value: "IMEI: 3520...", spaces and dashes are removed; a phone id is kept. */
function cleanDeviceId(raw: string): string {
  const s = raw.trim();
  if (/^PHONE-/i.test(s)) return s;
  const digits = s.replace(/^imei[:\s]*/i, "").replace(/[\s-]/g, "");
  const imei = digits.match(/\d{15}/);
  return imei ? imei[0] : s;
}

/**
 * Add a GPS device by hand (before it has ever connected): its IMEI is registered to this
 * company at once, so its first message is taken without going through Unclaimed.
 */
export function AddGpsDeviceDialog({ open, onOpenChange, canAuthorize }: Props) {
  const [imei, setImei] = useState("");
  const [name, setName] = useState("");
  const [modelKey, setModelKey] = useState("teltonika");
  const [simNumber, setSimNumber] = useState("");
  const [simCarrier, setSimCarrier] = useState(SIM_CARRIERS[0]);
  const [notes, setNotes] = useState("");
  const [authorizeNow, setAuthorizeNow] = useState(canAuthorize);
  const [scanOpen, setScanOpen] = useState(false);
  const create = useCreateGpsDevice();
  const authorize = useAuthorizeDevice();
  const model = trackerModel(modelKey);
  const host = typeof window !== "undefined" ? window.location.hostname : "your server";
  const busy = create.isPending || authorize.isPending;

  const reset = () => {
    setImei(""); setName(""); setModelKey("teltonika"); setSimNumber(""); setSimCarrier(SIM_CARRIERS[0]); setNotes("");
    setAuthorizeNow(canAuthorize);
  };

  const save = async () => {
    const id = cleanDeviceId(imei);
    if (!id) return;
    try {
      const device = await create.mutateAsync({
        imei: id,
        name: name.trim() || null,
        model: model.key === "other" ? null : model.label,
        protocol: model.protocol,
        sim_number: simNumber.trim() || null,
        sim_carrier: simNumber.trim() ? simCarrier : null,
        notes: notes.trim() || null,
      });
      if (authorizeNow && canAuthorize && device?.id) await authorize.mutateAsync(device.id);
      toast.success(authorizeNow && canAuthorize ? "Device added and authorized: bind it to a vehicle" : "Device added: authorize it, then bind it to a vehicle");
      reset();
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not add the device");
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => { if (!o) reset(); onOpenChange(o); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add GPS device</DialogTitle>
            <DialogDescription>Register a tracker by its IMEI before it connects. One company per device.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="add-imei" className="text-sm">IMEI / Device ID *</Label>
              <div className="mt-1 flex gap-2">
                <Input
                  id="add-imei"
                  value={imei}
                  onChange={(e) => setImei(e.target.value)}
                  placeholder="15-digit IMEI, or PHONE-... from the app"
                  className="text-sm"
                  data-barcode-input
                />
                <Button size="sm" variant="outline" onClick={() => setScanOpen(true)} title="Scan the IMEI barcode or the phone's QR code" aria-label="Scan the IMEI barcode or the phone's QR code">
                  <Camera className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="add-name" className="text-sm">Name</Label>
                <Input id="add-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Truck 12 tracker" className="mt-1 text-sm" />
              </div>
              <div>
                <Label className="text-sm">Tracker model</Label>
                <Select value={modelKey} onValueChange={setModelKey}>
                  <SelectTrigger className="mt-1 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {TRACKER_MODELS.map((m) => (
                      <SelectItem key={m.key} value={m.key}>{m.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="add-sim" className="text-sm">SIM number</Label>
                <Input id="add-sim" value={simNumber} onChange={(e) => setSimNumber(e.target.value)} placeholder="+2519..." className="mt-1 text-sm" />
              </div>
              <div>
                <Label className="text-sm">SIM carrier</Label>
                <Select value={simCarrier} onValueChange={setSimCarrier}>
                  <SelectTrigger className="mt-1 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {SIM_CARRIERS.map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="rounded-md border border-dashed bg-muted/40 px-3 py-2 text-xs">
              <span className="font-medium">Configure the tracker to send to: </span>
              <span className="font-mono">{trackerTarget(model, host)}</span>
              {model.port !== null && <span className="text-muted-foreground"> (TCP; data APN of the SIM carrier)</span>}
            </div>
            <div>
              <Label htmlFor="add-notes" className="text-sm">Notes</Label>
              <Textarea id="add-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="mt-1 text-sm" />
            </div>
            {canAuthorize && (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={authorizeNow} onCheckedChange={(v) => setAuthorizeNow(v === true)} />
                Authorize now (positions are stored as soon as it is bound to a vehicle)
              </label>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button size="sm" onClick={save} disabled={busy || !imei.trim()}>
              {busy && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
              Add device
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <BarcodeScanDialog
        open={scanOpen}
        onOpenChange={setScanOpen}
        onDetected={(code) => { setImei(cleanDeviceId(code)); setScanOpen(false); }}
        title="Scan the device"
        description="Point the camera at the IMEI barcode on the tracker, or at the QR code the phone app shows."
      />
    </>
  );
}
