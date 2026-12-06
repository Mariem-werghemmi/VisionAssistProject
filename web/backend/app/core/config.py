from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    DATABASE_URL: str
    SECRET_KEY: str

    MQTT_HOST: str = "localhost"
    MQTT_PORT: int = 1883

    model_config = SettingsConfigDict(env_file=".env")


settings = Settings()
