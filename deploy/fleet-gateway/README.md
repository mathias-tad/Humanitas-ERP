# Fleet Gateway — Traccar GPS Tracking Server

The Fleet Gateway uses [Traccar](https://www.traccar.org/) to receive raw GPS data from
hardware trackers over TCP/UDP and forward parsed positions to the Humanitas ERP backend.

## Quick Start

```bash
# 1. Set the shared secret (must match the ERP backend .env)
export FLEET_GATEWAY_SECRET="your-secret-here"

# 2. Start Traccar
docker compose -f docker-compose.fleet-gateway.yml up -d

# 3. Verify
curl http://127.0.0.1:8082/api/server
```

## Architecture

```
GPS Hardware ──TCP/UDP──▶ Traccar ──HTTP JSON──▶ ERP Backend (fleet/gateway/traccar/*)
                          (decode)                (store, alert, trip, geofence)
```

Traccar decodes the proprietary binary protocols spoken by GPS hardware and forwards every
position and event as JSON to the ERP ingestion endpoints. The ERP backend is the canonical
data store; Traccar keeps only 7 days of history for debugging.

## Common Brand Ports

| Brand / Protocol | Default Port | Notes |
|---|---|---|
| Coban GPS103 | 5001 | TK103 clones |
| TK103 | 5002 | |
| Queclink GL200 | 5004 | |
| H02 | 5013 | Sinotrack, SinoTrack |
| GT06 / Concox | 5023 | JM-VL series, Wetrack |
| Teltonika | 5027 | FMB/FMC/FMM series |
| Meitrack | 5020 | |
| Ruptela | 5046 | |
| OsmAnd (app) | 5055 | Also handled directly by ERP at /fleet/osmand |
| TopFlyTech | 5047 | |

## Firewall Rules

Open the ports for the brands you use. Example for UFW (Linux):

```bash
# Teltonika
sudo ufw allow 5027/tcp
sudo ufw allow 5027/udp

# GT06 / Concox
sudo ufw allow 5023/tcp
sudo ufw allow 5023/udp

# Coban
sudo ufw allow 5001/tcp
sudo ufw allow 5001/udp

# H02
sudo ufw allow 5013/tcp
sudo ufw allow 5013/udp

# OsmAnd (Traccar's built-in OsmAnd listener)
sudo ufw allow 5055/tcp
```

For Windows Firewall (PowerShell):

```powershell
New-NetFirewallRule -DisplayName "Traccar Teltonika" -Direction Inbound -Protocol TCP -LocalPort 5027 -Action Allow
New-NetFirewallRule -DisplayName "Traccar Teltonika UDP" -Direction Inbound -Protocol UDP -LocalPort 5027 -Action Allow
```

## SMS Configuration

Some trackers need an SMS to configure the server address. Common examples:

### Teltonika FMB series
Configured via Teltonika Configurator software (USB), not SMS.

### Coban TK103 / GPS103
```
begin123456        # Initialize (default password: 123456)
adminip123456 YOUR_SERVER_IP 5001  # Set server
```

### Concox / GT06
```
SERVER,1,YOUR_SERVER_IP,5023,0#    # Set server (TCP)
TIMER,10#                           # Set reporting interval to 10 seconds
```

### Sinotrack ST-901 (H02)
```
804{password} {YOUR_SERVER_IP} {5013}  # Set IP and port
805{password} {10}                      # Set upload interval (seconds)
```

## OsmAnd App (Direct)

The ERP backend also accepts OsmAnd protocol directly at `/fleet/osmand`
(no Traccar needed for phone-based tracking):

1. Install OsmAnd app on Android/iOS
2. Settings > Plugins > Trip recording > Online tracking
3. Set URL: `https://your-erp-domain/fleet/osmand?id={deviceId}&lat={lat}&lon={lon}&timestamp={timestamp}&speed={speed}&bearing={bearing}&altitude={altitude}&batt={batt}`
4. Replace `{deviceId}` with the device IMEI registered in the ERP

## Environment Variables

| Variable | Description | Default |
|---|---|---|
| `FLEET_GATEWAY_SECRET` | Shared secret for Traccar-to-ERP authentication | (required) |

## Troubleshooting

- **Device not connecting**: Check firewall, verify port matches the device protocol
- **Positions not forwarding**: Check Traccar logs at `./logs/tracker-server.log`
- **ERP rejecting positions**: Verify `FLEET_GATEWAY_SECRET` matches between Traccar and ERP `.env`
- **Web UI not accessible**: It binds to 127.0.0.1 only; use SSH tunnel for remote access
