"""
Traduction des classes YOLO (anglais) en français + niveau de criticité.
Les 80 classes COCO sont couvertes ; ajoute ici les classes de ton dataset personnalisé.
"""

LABELS_FR = {
    "person": "personne", "bicycle": "vélo", "car": "voiture", "motorcycle": "moto",
    "airplane": "avion", "bus": "bus", "train": "train", "truck": "camion", "boat": "bateau",
    "traffic light": "feu de circulation", "fire hydrant": "bouche d'incendie",
    "stop sign": "panneau stop", "parking meter": "parcmètre", "bench": "banc",
    "bird": "oiseau", "cat": "chat", "dog": "chien", "horse": "cheval", "sheep": "mouton",
    "cow": "vache", "elephant": "éléphant", "bear": "ours", "zebra": "zèbre", "giraffe": "girafe",
    "backpack": "sac à dos", "umbrella": "parapluie", "handbag": "sac à main", "tie": "cravate",
    "suitcase": "valise", "frisbee": "frisbee", "skis": "skis", "snowboard": "snowboard",
    "sports ball": "ballon", "kite": "cerf-volant", "baseball bat": "batte",
    "baseball glove": "gant de baseball", "skateboard": "skateboard", "surfboard": "planche de surf",
    "tennis racket": "raquette", "bottle": "bouteille", "wine glass": "verre", "cup": "tasse",
    "fork": "fourchette", "knife": "couteau", "spoon": "cuillère", "bowl": "bol",
    "banana": "banane", "apple": "pomme", "sandwich": "sandwich", "orange": "orange",
    "broccoli": "brocoli", "carrot": "carotte", "hot dog": "hot-dog", "pizza": "pizza",
    "donut": "beignet", "cake": "gâteau", "chair": "chaise", "couch": "canapé",
    "potted plant": "plante", "bed": "lit", "dining table": "table", "toilet": "toilettes",
    "tv": "télévision", "laptop": "ordinateur portable", "mouse": "souris",
    "remote": "télécommande", "keyboard": "clavier", "cell phone": "téléphone",
    "microwave": "micro-ondes", "oven": "four", "toaster": "grille-pain", "sink": "évier",
    "refrigerator": "réfrigérateur", "book": "livre", "clock": "horloge", "vase": "vase",
    "scissors": "ciseaux", "teddy bear": "peluche", "hair drier": "sèche-cheveux",
    "toothbrush": "brosse à dents",
    # --- Classes personnalisées (dataset obstacles, étape 4) ---
    "door": "porte", "stairs": "escalier", "pole": "poteau", "sign": "panneau",
    "hanging sign": "panneau en hauteur", "branch": "branche", "wall": "mur",
    "crosswalk": "passage piéton", "hole": "trou",
}

# Objets qui représentent un danger physique pour un non-voyant (annoncés en priorité)
OBSTACLES_CRITIQUES = {
    "person", "bicycle", "car", "motorcycle", "bus", "truck", "train", "dog", "horse",
    "bench", "chair", "couch", "dining table", "potted plant", "fire hydrant",
    "parking meter", "stop sign", "traffic light", "suitcase", "bed", "refrigerator",
    "door", "stairs", "pole", "sign", "hanging sign", "branch", "wall", "hole",
}


def traduire(classe: str) -> str:
    """Retourne le nom français d'une classe (ou le nom anglais si inconnu)."""
    return LABELS_FR.get(classe, classe)


def est_critique(classe: str) -> bool:
    return classe in OBSTACLES_CRITIQUES
