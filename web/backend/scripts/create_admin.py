
from getpass import getpass

from sqlalchemy import select

from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.user import User, UserRole


def main():
    email = input("Email admin : ").strip().lower()
    full_name = input("Nom complet : ").strip()
    password = getpass("Mot de passe (8 à 72 caractères) : ")

    if not 8 <= len(password) <= 72:
        print("Mot de passe invalide.")
        return

    with SessionLocal() as db:
        if db.scalar(select(User).where(User.email == email)):
            print("Cet email existe déjà.")
            return

        db.add(
            User(
                email=email,
                full_name=full_name,
                hashed_password=hash_password(password),
                role=UserRole.ADMIN,
            )
        )
        db.commit()

    print("Admin créé.")


if __name__ == "__main__":
    main()
