"""Register real hardware before handing its pairing code to a caregiver."""
from getpass import getpass
import secrets

from sqlalchemy import select

from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.device import Device


def main():
    serial_number = input("Numéro de série des lunettes : ").strip()
    if not 2 <= len(serial_number) <= 50:
        print("Le numéro de série doit contenir entre 2 et 50 caractères.")
        return
    api_key = getpass("Clé matérielle (8 à 72 octets UTF-8, vide pour en générer une) : ")
    if not api_key:
        api_key = secrets.token_urlsafe(32)
    if len(api_key) < 8 or len(api_key.encode()) > 72:
        print("La clé doit contenir au moins 8 caractères et au plus 72 octets UTF-8.")
        return
    with SessionLocal() as db:
        if db.scalar(select(Device).where(Device.serial_number == serial_number)):
            print("Ce numéro de série existe déjà.")
            return
        pairing_code = secrets.token_hex(6).upper()
        db.add(Device(serial_number=serial_number, pairing_code=pairing_code, api_key_hash=hash_password(api_key)))
        db.commit()
    print("Lunettes enregistrées, sans connexion simulée.")
    print("Code de jumelage à remettre au proche :", pairing_code)
    print("Clé à configurer uniquement dans le matériel (conservez-la en lieu sûr) :", api_key)


if __name__ == "__main__":
    main()
