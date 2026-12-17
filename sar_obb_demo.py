import os
import urllib.request
from pathlib import Path

import cv2
import matplotlib.pyplot as plt
from ultralytics import YOLO

DATA_DIR = Path("./sar_data")
IMAGE_PATH = DATA_DIR / "sar_ship_sample.jpg"


def download_sample_sar_image() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if not IMAGE_PATH.exists():
        print("Téléchargement de l'image de démonstration...")
        urllib.request.urlretrieve("https://ultralytics.com/images/boats.jpg", IMAGE_PATH)
    print(f"Image prête : {IMAGE_PATH}")


def load_detection_model() -> YOLO:
    print("Chargement du modèle YOLO OBB...")
    return YOLO("yolov8n-obb.pt")


def run_pipeline() -> None:
    download_sample_sar_image()
    model = load_detection_model()
    print("Inférence en cours...")
    results = model.predict(
        source=str(IMAGE_PATH),
        conf=0.25,
        save=True,
        project=str(DATA_DIR),
        name="output",
        exist_ok=True,
    )

    for result in results:
        boxes = result.obb
        count = 0 if boxes is None else len(boxes)
        print(f"\n--- {count} objet(s) détecté(s) ---")
        if boxes is not None:
            names = result.names
            for i, box in enumerate(boxes):
                xywhr = box.xywhr[0].tolist()
                confidence = float(box.conf[0])
                class_id = int(box.cls[0])
                print(
                    f"Objet #{i + 1}: classe={names.get(class_id, class_id)}, "
                    f"centre={xywhr[:2]}, taille={xywhr[2:4]}, "
                    f"angle={xywhr[4]:.2f} rad, confiance={confidence:.2f}"
                )

    annotated = results[0].plot()
    annotated_rgb = cv2.cvtColor(annotated, cv2.COLOR_BGR2RGB)
    output_path = DATA_DIR / "output" / "sar_obb_annotated.jpg"
    output_path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(output_path), cv2.cvtColor(annotated_rgb, cv2.COLOR_RGB2BGR))
    print(f"Rendu annoté écrit dans : {output_path}")

    plt.figure(figsize=(10, 8))
    plt.imshow(annotated_rgb)
    plt.title("Détection OBB — image de démonstration, non-SAR")
    plt.axis("off")
    plt.show()


if __name__ == "__main__":
    run_pipeline()
