# Fleet GPS gateway (Traccar)

Hardware trackers of every model Traccar supports (200+ protocols) send to this server; Traccar
decodes them and forwards each position and alarm as JSON to the ERP. The ERP stores the data,
derives trips, alerts and geofences, and decides which company owns each device.

```
Tracker --TCP/UDP--> Traccar (this compose, host network) --HTTP JSON--> tenant API 127.0.0.1:5002
                                                                          /api/v1/fleet/gateway/traccar/*
Phone (Humanitas app) --HTTPS--> /api/v1/fleet/tracker/osmand (no gateway needed)
```

## 1. Secret (once)

Add a long random value to the ERP `.env` on the server and restart the tenant API:

```bash
echo "FLEET_GATEWAY_SECRET=$(openssl rand -hex 32)" >> .env      # in the ERP folder
docker compose up -d tenant-api
```

Without it the ERP refuses every forwarded position (fail closed).

## 2. Start the gateway

```bash
cd deploy/fleet-gateway
cp ../../.env .env            # or: export FLEET_GATEWAY_SECRET=... (same value)
docker compose -f docker-compose.fleet-gateway.yml up -d
docker logs -f humanitas-traccar      # "Started server ... teltonika ... 5027" etc.
```

## 3. Firewall

Open the ports of the models you use (TCP, and UDP for models that send UDP), or the whole range:

```bash
sudo ufw allow 5004:5250/tcp && sudo ufw allow 5004:5250/udp
sudo ufw allow 9001:9011/tcp && sudo ufw allow 9001:9011/udp
sudo ufw allow 9050/tcp && sudo ufw allow 9050/udp
```

Ports 5001-5011, 6001-6020 and 5050 belong to other services on the server and stay closed;
the protocols whose default ports they are listen on 9001 (GPS103), 9002 (TK103), 9003 (GL100),
9010 (TRV), 9011 (Suntech) and 9050 (GoTop).

| Model | Protocol | Port |
|---|---|---|
| Teltonika FMB/FMC/FMM/FMT | teltonika | 5027 |
| Concox / Jimi GT06, JM-VL, Wetrack, X3 | gt06 | 5023 |
| SinoTrack / H02 (ST-901, ST-906) | h02 | 5013 |
| Coban GPS103, TK103B, GPS303 | gps103 | 9001 |
| TK103 / TK102 clones | tk103 | 9002 |
| Queclink GL/GV | gl200 | 5004 |
| Meitrack | meitrack | 5020 |
| Ruptela | ruptela | 5046 |
| Suntech | suntech | 9011 |
| Topflytech | topflytech | 5047 |
| JT808 / Huabao | huabao | 5015 |
| Galileosky | galileo | 5034 |
| Traccar Client / OsmAnd app | osmand | 5055 |
| Any other model | see https://www.traccar.org/devices/ | its default port |

## 4. Configure a tracker

By SMS or the vendor's configurator: server = the server's public IP (not a Cloudflare-proxied
name: trackers speak raw TCP), port = the table above, the data APN of the SIM's carrier (ask the carrier),
reporting interval 10-30 s while moving, data (GPRS) mode on.

## 5. In the ERP

Fleet -> GPS devices:
- the tracker appears in **Unclaimed** (IMEI masked) after its first message: **Claim** it by typing
  or scanning its IMEI, or
- **Add device** before it connects (IMEI, model, SIM), then
- **Authorize** and **Bind** it to a vehicle: positions, trips and alarms start at once.

## Check

```bash
# A position as Traccar forwards it (unknown IMEI -> listed in Unclaimed):
curl -s -X POST http://127.0.0.1:5002/api/v1/fleet/gateway/traccar/positions \
  -H "Content-Type: application/json" -H "X-Fleet-Gateway-Secret: $FLEET_GATEWAY_SECRET" \
  -d '{"position":{"protocol":"teltonika","latitude":9.03,"longitude":38.76,"speed":0,"course":0,"fixTime":"2026-12-14T08:00:00Z","valid":true,"attributes":{}},"device":{"uniqueId":"352093081234568"}}'
```

The optional Node decoders in `humanitas_backend/fleet-gateway` (Teltonika, GT06) are not needed
with Traccar; do not run both on the same ports.
