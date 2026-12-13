import { useState, useEffect } from "react";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Loader2, Save, Settings } from "lucide-react";
import { useFleetSettings, useUpdateFleetSetting } from "@/hooks/useFleet";

interface SettingValues {
  speed_threshold_kmh: string;
  idle_timeout_min: string;
  default_geofence_radius_m: string;
  simulation_mode: string;
  fuel_unit: string;
  maintenance_lead_days: string;
}

const DEFAULTS: SettingValues = {
  speed_threshold_kmh: "120",
  idle_timeout_min: "10",
  default_geofence_radius_m: "500",
  simulation_mode: "false",
  fuel_unit: "liters",
  maintenance_lead_days: "7",
};

export default function FleetSettingsPage() {
  const { hasPermission } = useAuth();
  const canEdit = hasPermission("edit_fleet_settings");
  const { data: settings, isLoading, isError } = useFleetSettings();
  const updateSetting = useUpdateFleetSetting();

  const [values, setValues] = useState<SettingValues>(DEFAULTS);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!settings) return;
    // Settings is a Record<string, unknown> object (key-value pairs)
    const s = settings as Record<string, unknown>;
    setValues({
      speed_threshold_kmh: String(s["speed_threshold_kmh"] ?? DEFAULTS.speed_threshold_kmh),
      idle_timeout_min: String(s["idle_timeout_min"] ?? DEFAULTS.idle_timeout_min),
      default_geofence_radius_m: String(s["default_geofence_radius_m"] ?? DEFAULTS.default_geofence_radius_m),
      simulation_mode: String(s["simulation_mode"] ?? DEFAULTS.simulation_mode),
      fuel_unit: String(s["fuel_unit"] ?? DEFAULTS.fuel_unit),
      maintenance_lead_days: String(s["maintenance_lead_days"] ?? DEFAULTS.maintenance_lead_days),
    });
    setDirty(false);
  }, [settings]);

  const set = (key: keyof SettingValues, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  const handleSave = async () => {
    const entries = Object.entries(values) as [keyof SettingValues, string][];
    try {
      for (const [key, value] of entries) {
        await updateSetting.mutateAsync({ key, value });
      }
      toast.success("Fleet settings saved");
      setDirty(false);
    } catch {
      toast.error("Failed to save settings");
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-sm text-muted-foreground">
        <p>Failed to load fleet settings.</p>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Settings className="h-5 w-5 text-muted-foreground" />
          <h1 className="text-lg font-semibold">Fleet Settings</h1>
        </div>
        {canEdit && (
          <Button
            size="sm"
            onClick={handleSave}
            disabled={!dirty || updateSetting.isPending}
          >
            {updateSetting.isPending ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="mr-1.5 h-3.5 w-3.5" />
            )}
            Save
          </Button>
        )}
      </div>

      <div className="rounded-lg border bg-card p-5 space-y-5">
        <div className="space-y-1.5">
          <Label htmlFor="speed_threshold" className="text-sm font-medium">
            Speed Threshold (km/h)
          </Label>
          <p className="text-xs text-muted-foreground">
            Vehicles exceeding this speed trigger a speeding alert.
          </p>
          <Input
            id="speed_threshold"
            type="number"
            min={0}
            value={values.speed_threshold_kmh}
            onChange={(e) => set("speed_threshold_kmh", e.target.value)}
            disabled={!canEdit}
            className="max-w-[200px]"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="idle_timeout" className="text-sm font-medium">
            Idle Timeout (minutes)
          </Label>
          <p className="text-xs text-muted-foreground">
            Time before an idle vehicle triggers an idle-too-long alert.
          </p>
          <Input
            id="idle_timeout"
            type="number"
            min={1}
            value={values.idle_timeout_min}
            onChange={(e) => set("idle_timeout_min", e.target.value)}
            disabled={!canEdit}
            className="max-w-[200px]"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="geofence_radius" className="text-sm font-medium">
            Default Geofence Radius (meters)
          </Label>
          <p className="text-xs text-muted-foreground">
            Default radius when creating a new circular geofence.
          </p>
          <Input
            id="geofence_radius"
            type="number"
            min={50}
            value={values.default_geofence_radius_m}
            onChange={(e) => set("default_geofence_radius_m", e.target.value)}
            disabled={!canEdit}
            className="max-w-[200px]"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="maintenance_lead" className="text-sm font-medium">
            Maintenance Lead Days
          </Label>
          <p className="text-xs text-muted-foreground">
            Days before a scheduled maintenance date to trigger an alert.
          </p>
          <Input
            id="maintenance_lead"
            type="number"
            min={1}
            value={values.maintenance_lead_days}
            onChange={(e) => set("maintenance_lead_days", e.target.value)}
            disabled={!canEdit}
            className="max-w-[200px]"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="fuel_unit" className="text-sm font-medium">
            Fuel Unit
          </Label>
          <Select
            value={values.fuel_unit}
            onValueChange={(v) => set("fuel_unit", v)}
            disabled={!canEdit}
          >
            <SelectTrigger id="fuel_unit" className="max-w-[200px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="liters">Liters</SelectItem>
              <SelectItem value="gallons">Gallons</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <Label className="text-sm font-medium">Simulation Mode</Label>
            <p className="text-xs text-muted-foreground">
              Generate simulated GPS positions for testing.
            </p>
          </div>
          <Switch
            checked={values.simulation_mode === "true"}
            onCheckedChange={(checked) =>
              set("simulation_mode", checked ? "true" : "false")
            }
            disabled={!canEdit}
          />
        </div>
      </div>
    </div>
  );
}
