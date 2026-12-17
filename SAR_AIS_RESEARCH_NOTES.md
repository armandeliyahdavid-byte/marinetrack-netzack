# SAR/AIS research notes

Official Copernicus Sentinel-1 source: https://dataspace.copernicus.eu/data-collections/copernicus-sentinel-missions/sentinel-1
Official Copernicus APIs: https://dataspace.copernicus.eu/analyse/apis
AISstream official documentation: https://aisstream.io/documentation
Open-source Sentinel-1 vessel detection tooling: https://github.com/allenai/vessel-detection-sentinels
Digital Earth Africa ship-detection example: https://docs.digitalearthafrica.org/en/latest/sandbox/notebooks/Real_world_examples/Ship_detection_with_radar.html

Key findings: Sentinel-1 SAR is open Copernicus data and can support all-weather ship detection. A free prototype can use public Sentinel-1 scenes, deterministic preprocessing, an open detector or classical sea-background thresholding, coast masking, and geospatial matching with AIS. It is not a continuous live feed: scene availability and revisit time create latency. AISstream is WebSocket-only at wss://stream.aisstream.io/v0/stream; its API key must remain server-side, the first complete subscription must be sent within three seconds, BoundingBoxes are required, and the stream should reconnect with exponential backoff. Direct browser connections are not permitted. Ghost-vessel status must be probabilistic and time-windowed because SAR and AIS timestamps, footprints, geolocation error, cloud-independent SAR acquisition timing, and detector false positives can differ.

Recommended free MVP: obtain Sentinel-1 scenes for the West Africa bounding box from Copernicus Data Space, preprocess VV/VH with calibration and speckle filtering, mask coastlines, run an open detector or a conservative sea-clutter threshold, convert detections to lat/lon with confidence, join to recent AIS positions by distance and time, and display only unmatched detections as SAR candidates with a clear uncertainty label. Do not claim confirmed dark vessels without corroboration.

Limits: a free tier may require account registration and rate limits; AI inference may need local CPU/GPU or a limited notebook runtime. A persistent free real-time service is not guaranteed.
