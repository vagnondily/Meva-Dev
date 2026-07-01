from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str = "postgresql+asyncpg://meva_admin:MevaSecure2026!@postgres:5432/meva_db"
    redis_url: str = "redis://:RedisSecure2026!@redis:6379/1"
    upload_dir: str = "/app/uploads"
    dataset_dir: str = "/app/datasets"
    jwt_secret: str = "MevaJwtSecret2026SuperSecure!"
    max_rows_preview: int = 200
    max_upload_mb: int = 200

    class Config:
        env_file = ".env"


settings = Settings()
