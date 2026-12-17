#!/usr/bin/env python3
"""Fuse SAR detections with a short AISstream observation window.

The AISSTREAM_API_KEY is read only from the server environment. Never put it in
source control, browser code, JSON returned to the client, or logs.

Input JSON format:
[
  {"id":"sar-001", "lat":5.25, "lng":-3.85,
   "timestamp":1730000000000, "confidence":0.88}
]
"""

import argparse
import json
import math
import os
import sys
import threading
import time
from pathlib import Path
from typing import Any

import websocket

AISSTREAM_URL = "wss://stream.aisstream.io/v0/stream"
EARTH_RADIUS_NM = 3440.065


def valid_coord(lat: Any, lon: Any) -> bool:
    try:
        lat_value, lon_value = float(lat), float(lon)
    except (TypeError, ValueError):
        return False
    return (
        math.isfinite(lat_value)
        and math.isfinite(lon_value)
        and lat_value != 0
        and lon_value != 0
        and -90 <= lat_value <= 90
        and -180 <= lon_value <= 180
    )


def haversine_nm(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    value = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * EARTH_RADIUS_NM * math.atan2(math.sqrt(value), math.sqrt(1 - value))


def bounding_box(lat: float, lon: float, radius_nm: float) -> list[list[float]]:
    lat_delta = radius_nm / 60
    cos_lat = max(0.1, math.cos(math.radians(lat)))
    lon_delta = radius_nm / (60 * cos_lat)
    return [[lat - lat_delta, lon - lon_delta], [lat + lat_delta, lon + lon_delta]]


def load_detections(path: Path) -> list[dict[str, Any]]:
    payload = json.loads(path.read_text())
    if not isinstance(payload, list):
        raise ValueError("SAR input must be a JSON array")
    detections = []
    for item in payload:
        if not isinstance(item, dict) or not valid_coord(item.get("lat"), item.get("lng")):
            continue
        detections.append({
            "id": str(item.get("id", f"sar-{len(detections) + 1}")),
            "lat": float(item["lat"]),
            "lng": float(item["lng"]),
            "timestamp": float(item.get("timestamp", time.time() * 1000)),
            "confidence": float(item.get("confidence", 0)),
        })
    return detections


def fuse(detections: list[dict[str, Any]], ais_positions: list[dict[str, Any]], radius_nm: float, max_minutes: float) -> list[dict[str, Any]]:
    results = []
    for detection in detections:
        matches = []
        for ais in ais_positions:
            if not valid_coord(ais.get("lat"), ais.get("lng")):
                continue
            distance = haversine_nm(detection["lat"], detection["lng"], float(ais["lat"]), float(ais["lng"]))
            delta = abs(detection["timestamp"] - ais["timestamp"]) / 60000
            if distance <= radius_nm and delta <= max_minutes:
                matches.append((distance, delta, ais))
        matches.sort(key=lambda item: item[0])
        if matches:
            distance, delta, ais = matches[0]
            results.append({**detection, "status": "matched", "mmsi": ais["mmsi"], "distance_nm": round(distance, 2), "time_delta_minutes": round(delta, 1)})
        else:
            results.append({**detection, "status": "ghost-candidate"})
    return results


def collect_ais(detections: list[dict[str, Any]], api_key: str, timeout_seconds: int) -> list[dict[str, Any]]:
    if not detections:
        return []
    center_lat = sum(item["lat"] for item in detections) / len(detections)
    center_lon = sum(item["lng"] for item in detections) / len(detections)
    ais_positions: list[dict[str, Any]] = []
    done = threading.Event()

    def on_open(ws: websocket.WebSocketApp) -> None:
        ws.send(json.dumps({
            "APIKey": api_key,
            "BoundingBoxes": [bounding_box(center_lat, center_lon, 10)],
            "FilterMessageTypes": ["PositionReport"],
        }))

    def on_message(ws: websocket.WebSocketApp, message: str | bytes) -> None:
        try:
            data = json.loads(message.decode() if isinstance(message, bytes) else message)
            if data.get("MessageType") != "PositionReport":
                return
            meta = data.get("MetaData", {})
            report = data.get("Message", {}).get("PositionReport", {})
            lat = meta.get("Latitude", report.get("Latitude"))
            lon = meta.get("Longitude", report.get("Longitude"))
            if valid_coord(lat, lon):
                ais_positions.append({
                    "mmsi": str(meta.get("MMSI", report.get("UserID", ""))),
                    "name": meta.get("ShipName"),
                    "lat": float(lat),
                    "lng": float(lon),
                    "timestamp": time.time() * 1000,
                    "speed_knots": report.get("Sog"),
                })
        except (TypeError, ValueError, json.JSONDecodeError):
            return

    def on_error(ws: websocket.WebSocketApp, error: Any) -> None:
        print(f"AISstream error: {error}", file=sys.stderr)

    def on_close(ws: websocket.WebSocketApp, code: Any, message: Any) -> None:
        done.set()

    socket = websocket.WebSocketApp(AISSTREAM_URL, on_open=on_open, on_message=on_message, on_error=on_error, on_close=on_close)
    thread = threading.Thread(target=lambda: socket.run_forever(ping_interval=20, ping_timeout=10), daemon=True)
    thread.start()
    done.wait(timeout_seconds)
    socket.close()
    return ais_positions


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("sar_json", type=Path)
    parser.add_argument("--radius-nm", type=float, default=2.0)
    parser.add_argument("--max-minutes", type=float, default=60.0)
    parser.add_argument("--timeout", type=int, default=15)
    parser.add_argument("--output", type=Path, default=Path("sar_ais_matches.json"))
    args = parser.parse_args()

    api_key = os.getenv("AISSTREAM_API_KEY", "")
    if not api_key or api_key.startswith("[") or api_key.startswith("VOTRE_"):
        raise SystemExit("AISSTREAM_API_KEY manquante ou placeholder; aucune clé n'est affichée ni embarquée.")

    detections = load_detections(args.sar_json)
    ais_positions = collect_ais(detections, api_key, args.timeout)
    matches = fuse(detections, ais_positions, args.radius_nm, args.max_minutes)
    args.output.write_text(json.dumps({"generated_at": time.time(), "matches": matches}, indent=2))
    print(f"{len(matches)} détection(s) SAR analysée(s), {len(ais_positions)} position(s) AIS reçue(s).")
    print(f"Résultat écrit dans {args.output}")


if __name__ == "__main__":
    main()
